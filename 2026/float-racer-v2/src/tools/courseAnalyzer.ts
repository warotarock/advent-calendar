import * as THREE from 'three';
import { COURSES } from '../track/courses';
import { TrackSpline } from '../track/TrackSpline';
import { BASE_PERFORMANCE_MACHINES, MACHINES, computeCpuSkill } from '../entities/machines';
import { MachineEntity, MachineControlInput } from '../entities/MachineEntity';
import { CpuController } from '../entities/CpuController';
import { MachinePhysics, KMH_TO_MPS } from '../physics/MachinePhysics';
import { CollisionSystem } from '../physics/CollisionSystem';
import { MachineModel } from '../entities/MachineModel';
import { CourseSpec, MachineSpec } from '../game/types';
import {
  generateCityBuildings,
  auditCityBuildings,
  BuildingClearanceViolation,
} from '../world/CityLayout';

export interface AirborneEventReport {
  launchDistance: number;
  controlPointIndex: number;
  launchSpeedKmh: number;
  airTimeSec: number;
  peakHeightMeters: number;
  maxLateralRatio: number;
  landedOnTrack: boolean;
  courseOut: boolean;
  isMicroHop: boolean;
}

export interface ZoneEvaluationReport {
  controlPointIndex: number;
  startDistance: number;
  endDistance: number;
  maxCrestCurvature: number;
  noSteerLaunches: number;
  microHops: number;
  noSteerCourseOuts: number;
  recoverySuccesses: number;
  recoveryCourseOuts: number;
  verdict: 'OK' | 'WARN_MICRO_HOP' | 'WARN_DRIFT_RECOVERABLE' | 'FAIL_COURSE_OUT_RISK';
}

export interface ProfileTimeResult {
  profile: string;
  timeSec: number;
  wallHits: number;
  wallScrapeSec: number;
  padsHit: number;
  boostsUsed: number;
  avgSpeedKmh: number;
}

export interface RaceBalanceEntry {
  machineCode: string;
  noSteerRank: number;
  skilledRank: number;
  skilledTimeSec: number;
  topCpuTimeSec: number;
}

export interface CourseAnalysisReport {
  courseId: string;
  courseName: string;
  totalLengthMeters: number;
  halfWidthMeters: number;
  buildingCount: number;
  buildingViolations: BuildingClearanceViolation[];
  zones: ZoneEvaluationReport[];
  totalMicroHops: number;
  totalRecoveryCourseOuts: number;
  profileComparison: ProfileTimeResult[];
  insideVsOutsideGainSec: number;
  noSteerVsSkilledDiffSec: number;
  raceBalance40: RaceBalanceEntry[];
  overallStatus: 'PASS' | 'NEEDS_TUNING';
}

const FIXED_DT = 1 / 60;

function createHeadlessMachine(spec: MachineSpec, id = 0, isPlayer = true): MachineEntity {
  const dummyModel = {
    root: new THREE.Group(),
    visualBody: new THREE.Group(),
    updateVisuals: () => {},
  } as unknown as MachineModel;

  return new MachineEntity({
    id,
    name: isPlayer ? 'PLAYER' : `CPU-${id}`,
    isPlayer,
    spec,
    primaryColor: spec.primaryColor,
    accentColor: spec.accentColor,
    model: dummyModel,
  });
}

function getControlPointIndex(distance: number, spline: TrackSpline): number {
  const u = spline.wrapDistance(distance) / spline.totalLength;
  return Math.floor(u * spline.course.controlPoints.length) % spline.course.controlPoints.length;
}

type DriverProfile = 'NO_STEER' | 'OUTSIDE_LINE' | 'INSIDE_APEX' | 'SKILLED_PLAYER';

function computeDriverInput(
  profile: DriverProfile,
  machine: MachineEntity,
  spline: TrackSpline
): MachineControlInput {
  if (profile === 'NO_STEER') {
    return { steer: 0, pitch: 0, tackleTrigger: 0, boostTrigger: false };
  }

  const frame = spline.evaluateAtDistance(machine.distance);
  const lookFrame = spline.evaluateAtDistance(machine.distance + 65);
  const maxSafeLane = spline.halfWidth - 4.2;

  if (machine.isAirborne) {
    const closest = spline.findClosestDistance(machine.worldPos, machine.distance, 260);
    const curF = spline.evaluateAtDistance(closest.distance);
    const aheadF = spline.evaluateAtDistance(closest.distance + 45);
    const rel = machine.worldPos.clone().sub(curF.position);
    const lat = rel.dot(curF.right);
    const latVel = machine.worldVel.dot(curF.right);
    const shift = aheadF.position.clone().sub(curF.position).dot(curF.right);
    const desiredLatVel = THREE.MathUtils.clamp(-lat * 1.4 + shift * 0.55, -80, 80);
    const steer = THREE.MathUtils.clamp((desiredLatVel - latVel) * 0.065, -1, 1);
    // Gentle level pitch for smooth landing without steep penalty
    const pitch = closest.height > 10 ? -0.35 : 0.1;
    return { steer, pitch, tackleTrigger: 0, boostTrigger: false };
  }

  let targetLane = 0;
  let boostTrigger = false;

  // Inside of a turn has sign(lateralCurvature); outside has -sign(lateralCurvature)
  const curv = Math.abs(lookFrame.lateralCurvature) > 0.00025 ? lookFrame.lateralCurvature : frame.lateralCurvature;
  const turnDir = curv > 0.00025 ? 1 : curv < -0.00025 ? -1 : 0;

  if (profile === 'OUTSIDE_LINE') {
    targetLane = turnDir !== 0 ? -turnDir * (maxSafeLane * 0.85) : 0;
  } else if (profile === 'INSIDE_APEX') {
    targetLane = turnDir !== 0 ? turnDir * (maxSafeLane * 0.88) : 0;
  } else if (profile === 'SKILLED_PLAYER') {
    // Prefer inside apex, and detour smoothly to hit upcoming boost pads
    targetLane = turnDir !== 0 ? turnDir * (maxSafeLane * 0.88) : 0;
    const totalLen = spline.totalLength;
    for (const pad of spline.course.boostPads) {
      const padDist = pad.distanceRatio * totalLen;
      let ahead = padDist - machine.distance;
      if (ahead < 0) ahead += totalLen;
      if (ahead > 0 && ahead < 130) {
        targetLane = pad.lateral;
        break;
      }
    }

    // Use manual boost charges strategically on straighter sections (3 charges/lap)
    if (
      machine.boostCharges > 0 &&
      machine.manualBoostTimer <= 0 &&
      machine.padBoostTimer <= 0 &&
      Math.abs(frame.lateralCurvature) < 0.0018 &&
      machine.speedMps > 120
    ) {
      boostTrigger = true;
    }
  }

  const centrifugalFF =
    (frame.lateralCurvature * machine.speedMps * machine.speedMps * 0.44) /
    Math.max(20, 74 * machine.spec.handling);
  const err = targetLane - machine.lateral;
  const steer = THREE.MathUtils.clamp(err * 0.18 - machine.lateralSpeed * 0.032 + centrifugalFF, -1, 1);

  return { steer, pitch: 0, tackleTrigger: 0, boostTrigger };
}

/**
 * Simulates a single lap at top speed to inspect airborne launches, micro-hops, and recovery.
 */
function simulateAirborneAuditLap(
  spline: TrackSpline,
  spec: MachineSpec,
  mode: 'no-steer' | 'active-recovery',
  initialLateralRatio: number
): AirborneEventReport[] {
  const physics = new MachinePhysics();
  const machine = createHeadlessMachine(spec);
  const events: AirborneEventReport[] = [];

  machine.distance = 0;
  machine.lateral = initialLateralRatio * (spline.halfWidth - 2.5);
  machine.speedMps = spec.maxSpeedKmh * KMH_TO_MPS;
  machine.lap = 1;
  machine.totalProgress = 0;

  let elapsedSec = 0;
  let activeEvent: AirborneEventReport | null = null;
  let prevAirborne = false;

  const targetProgress = spline.totalLength * 1.05;
  const maxSteps = Math.ceil((targetProgress / Math.max(40, machine.speedMps * 0.55)) / FIXED_DT) + 1200;

  for (let step = 0; step < maxSteps; step++) {
    elapsedSec += FIXED_DT;
    const input: MachineControlInput =
      mode === 'active-recovery'
        ? computeDriverInput('INSIDE_APEX', machine, spline)
        : { steer: 0, pitch: 0, tackleTrigger: 0, boostTrigger: false };

    physics.step(machine, input, spline, FIXED_DT, true, elapsedSec, 5);

    if (machine.launchedAirborne && !activeEvent) {
      activeEvent = {
        launchDistance: machine.distance,
        controlPointIndex: getControlPointIndex(machine.distance, spline),
        launchSpeedKmh: machine.speedKmh,
        airTimeSec: 0,
        peakHeightMeters: machine.hoverHeight,
        maxLateralRatio: Math.abs(machine.lateral) / spline.halfWidth,
        landedOnTrack: false,
        courseOut: false,
        isMicroHop: false,
      };
    }

    if (activeEvent) {
      if (machine.isAirborne) {
        activeEvent.airTimeSec = machine.airTime;
        const closest = spline.findClosestDistance(machine.worldPos, machine.distance, 260);
        if (closest.height > activeEvent.peakHeightMeters) {
          activeEvent.peakHeightMeters = closest.height;
        }
        const ratio = Math.abs(closest.lateral) / spline.halfWidth;
        if (ratio > activeEvent.maxLateralRatio) activeEvent.maxLateralRatio = ratio;
      } else if (prevAirborne) {
        activeEvent.courseOut = machine.respawnedOffCourse;
        activeEvent.landedOnTrack = !machine.respawnedOffCourse;
        activeEvent.isMicroHop =
          activeEvent.landedOnTrack &&
          (activeEvent.airTimeSec < 0.65 || activeEvent.peakHeightMeters < 4.5);
        events.push(activeEvent);
        activeEvent = null;
      }
    }

    prevAirborne = machine.isAirborne;
    if (machine.totalProgress >= targetProgress && !machine.isAirborne) break;
  }

  return events;
}

/**
 * Simulates a solo 3-lap race for a given driver behavior profile to compare lap times & stats.
 */
function simulateSoloProfile(
  spline: TrackSpline,
  spec: MachineSpec,
  profile: DriverProfile
): ProfileTimeResult {
  const physics = new MachinePhysics();
  const machine = createHeadlessMachine(spec);
  const laps = spline.course.laps;

  machine.distance = spline.wrapDistance(spline.totalLength - 16);
  machine.lateral = 0;
  machine.speedMps = 0;
  machine.lap = 0;
  machine.totalProgress = -16;

  let elapsedSec = 0;
  let wallHits = 0;
  let wallScrapeSec = 0;
  let padsHit = 0;
  let boostsUsed = 0;
  let speedSum = 0;
  let ticks = 0;

  const maxSteps = 180 * 60; // 180s cap
  for (let step = 0; step < maxSteps; step++) {
    elapsedSec += FIXED_DT;
    const input = computeDriverInput(profile, machine, spline);
    physics.step(machine, input, spline, FIXED_DT, true, elapsedSec, laps);

    if (machine.collidedWall) wallHits++;
    if (machine.scrapingWall) wallScrapeSec += FIXED_DT;
    if (machine.triggeredPadBoost) padsHit++;
    if (machine.triggeredManualBoost) boostsUsed++;
    speedSum += machine.speedKmh;
    ticks++;

    if (machine.finished) break;
  }

  return {
    profile,
    timeSec: Number((machine.finished ? machine.finishTimeSec : elapsedSec).toFixed(2)),
    wallHits,
    wallScrapeSec: Number(wallScrapeSec.toFixed(2)),
    padsHit,
    boostsUsed,
    avgSpeedKmh: Math.round(speedSum / Math.max(1, ticks)),
  };
}

/**
 * Simulates a full 40-car 3-lap race with real collisions & CPU AI to test win balance.
 */
function simulate40CarRace(
  spline: TrackSpline,
  playerSpec: MachineSpec,
  playerProfile: DriverProfile
): { playerRank: number; playerTimeSec: number; topCpuTimeSec: number } {
  const physics = new MachinePhysics();
  const collisions = new CollisionSystem();
  const cpu = new CpuController();

  const totalRacers = 40;
  const cols = 3;
  const rowSpacing = 6.2 * 4.2;
  const edgeCenterMargin = 3.8 * 2.65;
  const laneHalfSpan = Math.max(4, spline.halfWidth - edgeCenterMargin);
  const playerGridIndex = Math.floor(totalRacers * 0.42);
  const laps = spline.course.laps;

  const machines: MachineEntity[] = [];
  let player!: MachineEntity;

  for (let i = 0; i < totalRacers; i++) {
    const isPlayer = i === playerGridIndex;
    const spec = isPlayer ? playerSpec : MACHINES[i % MACHINES.length];
    const m = createHeadlessMachine(spec, i + 1, isPlayer);

    const row = Math.floor(i / cols);
    const col = i % cols;
    const lateral = -laneHalfSpan + (col / (cols - 1)) * (laneHalfSpan * 2);
    const diagonalStagger = (col / cols) * rowSpacing;
    const startOffset = 16 + row * rowSpacing + diagonalStagger;

    m.distance = spline.wrapDistance(spline.totalLength - startOffset);
    m.lateral = lateral;
    m.preferredLane = lateral * 0.85;
    m.cpuSkill = computeCpuSkill(i, spec);
    m.cpuAggressive = !isPlayer && i % 4 === 0;
    m.lap = 0;
    m.totalProgress = -startOffset;

    physics.step(m, { steer: 0, pitch: 0, tackleTrigger: 0 }, spline, FIXED_DT, false, 0, laps);
    machines.push(m);
    if (isPlayer) player = m;
  }

  cpu.reset();
  let elapsedSec = 0;
  const maxSteps = 160 * 60;
  for (let step = 0; step < maxSteps; step++) {
    elapsedSec += FIXED_DT;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const ctrl = m.isPlayer
        ? computeDriverInput(playerProfile, m, spline)
        : cpu.computeInput(m, machines, spline, elapsedSec, laps);
      physics.step(m, ctrl, spline, FIXED_DT, true, elapsedSec, laps);
    }
    collisions.resolve(machines, spline);
    if (player.finished) break;
  }

  const sorted = [...machines].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTimeSec - b.finishTimeSec;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  const playerRank = sorted.findIndex((m) => m.isPlayer) + 1;
  const topCpu = sorted.find((m) => !m.isPlayer);
  return {
    playerRank,
    playerTimeSec: Number((player.finished ? player.finishTimeSec : elapsedSec).toFixed(2)),
    topCpuTimeSec: Number((topCpu && topCpu.finished ? topCpu.finishTimeSec : elapsedSec).toFixed(2)),
  };
}

export function analyzeCourse(course: CourseSpec): CourseAnalysisReport {
  const spline = new TrackSpline(course);
  const buildings = generateCityBuildings(course, spline, 260);
  const buildingViolations = auditCityBuildings(buildings, spline);

  const cpCount = course.controlPoints.length;
  const zoneLen = spline.totalLength / cpCount;
  const zones: ZoneEvaluationReport[] = [];

  for (let i = 0; i < cpCount; i++) {
    const startD = i * zoneLen;
    const endD = (i + 1) * zoneLen;
    let maxCrest = 0;
    for (let k = 0; k < 24; k++) {
      const f = spline.evaluateAtDistance(startD + (k / 24) * zoneLen);
      if (f.crestCurvature > maxCrest) maxCrest = f.crestCurvature;
    }
    zones.push({
      controlPointIndex: i,
      startDistance: startD,
      endDistance: endD,
      maxCrestCurvature: maxCrest,
      noSteerLaunches: 0,
      microHops: 0,
      noSteerCourseOuts: 0,
      recoverySuccesses: 0,
      recoveryCourseOuts: 0,
      verdict: 'OK',
    });
  }

  let totalMicroHops = 0;
  let totalRecoveryCourseOuts = 0;

  const auditSpecs = [MACHINES[1], MACHINES[0]]; // CB-09 (fastest) & FX-01
  for (const spec of auditSpecs) {
    const nsEvents = simulateAirborneAuditLap(spline, spec, 'no-steer', 0);
    for (const ev of nsEvents) {
      const z = zones[ev.controlPointIndex];
      z.noSteerLaunches++;
      if (ev.isMicroHop) {
        z.microHops++;
        totalMicroHops++;
      }
      if (ev.courseOut) z.noSteerCourseOuts++;
    }

    for (const lane of [0, -0.55, 0.55]) {
      const recEvents = simulateAirborneAuditLap(spline, spec, 'active-recovery', lane);
      for (const ev of recEvents) {
        const z = zones[ev.controlPointIndex];
        if (ev.courseOut) {
          z.recoveryCourseOuts++;
          totalRecoveryCourseOuts++;
        } else {
          z.recoverySuccesses++;
        }
      }
    }
  }

  for (const z of zones) {
    if (z.recoveryCourseOuts > 0) z.verdict = 'FAIL_COURSE_OUT_RISK';
    else if (z.microHops > 0) z.verdict = 'WARN_MICRO_HOP';
    else if (z.noSteerCourseOuts > 0) z.verdict = 'WARN_DRIFT_RECOVERABLE';
    else z.verdict = 'OK';
  }

  // Multi-profile solo comparison using FX-01
  const baseSpec = MACHINES[0];
  const pNoSteer = simulateSoloProfile(spline, baseSpec, 'NO_STEER');
  const pOutside = simulateSoloProfile(spline, baseSpec, 'OUTSIDE_LINE');
  const pInside = simulateSoloProfile(spline, baseSpec, 'INSIDE_APEX');
  const pSkilled = simulateSoloProfile(spline, baseSpec, 'SKILLED_PLAYER');
  const profileComparison = [pNoSteer, pOutside, pInside, pSkilled];

  const insideVsOutsideGainSec = Number((pOutside.timeSec - pInside.timeSec).toFixed(2));
  const noSteerVsSkilledDiffSec = Number((pNoSteer.timeSec - pSkilled.timeSec).toFixed(2));

  // Full 40-car race balance across all 4 base performance archetypes
  const raceBalance40: RaceBalanceEntry[] = BASE_PERFORMANCE_MACHINES.map((spec) => {
    const ns = simulate40CarRace(spline, spec, 'NO_STEER');
    const sk = simulate40CarRace(spline, spec, 'SKILLED_PLAYER');
    return {
      machineCode: spec.code,
      noSteerRank: ns.playerRank,
      skilledRank: sk.playerRank,
      skilledTimeSec: sk.playerTimeSec,
      topCpuTimeSec: sk.topCpuTimeSec,
    };
  });

  const allSkilledCanPodium = raceBalance40.every((r) => r.skilledRank <= 3);
  const allNoSteerDropBack = raceBalance40.every((r) => r.noSteerRank >= 18);
  const insideFaster = insideVsOutsideGainSec >= 1.0;

  const overallStatus: 'PASS' | 'NEEDS_TUNING' =
    buildingViolations.length === 0 &&
    totalRecoveryCourseOuts === 0 &&
    totalMicroHops === 0 &&
    allSkilledCanPodium &&
    allNoSteerDropBack &&
    insideFaster
      ? 'PASS'
      : 'NEEDS_TUNING';

  return {
    courseId: course.id,
    courseName: course.name,
    totalLengthMeters: Math.round(spline.totalLength),
    halfWidthMeters: spline.halfWidth,
    buildingCount: buildings.length,
    buildingViolations,
    zones,
    totalMicroHops,
    totalRecoveryCourseOuts,
    profileComparison,
    insideVsOutsideGainSec,
    noSteerVsSkilledDiffSec,
    raceBalance40,
    overallStatus,
  };
}

export function formatReportText(report: CourseAnalysisReport): string {
  const lines: string[] = [];
  lines.push(`==============================================================================`);
  lines.push(`COURSE: ${report.courseName} (${report.courseId})  [${report.overallStatus}]`);
  lines.push(
    `Length: ${report.totalLengthMeters}m | HalfWidth: ${report.halfWidthMeters}m | Buildings: ${report.buildingCount} (Violations: ${report.buildingViolations.length})`
  );
  lines.push(`Micro-Hops: ${report.totalMicroHops} | Unrecoverable CourseOuts: ${report.totalRecoveryCourseOuts}`);
  lines.push(`------------------------------------------------------------------------------`);
  lines.push(`CP# | Dist(m)      | CrestCurv | Launches/MicroHop | Rec(OK/Out) | Verdict`);
  for (const z of report.zones) {
    const cp = String(z.controlPointIndex).padStart(2, ' ');
    const d = `${Math.round(z.startDistance)}-${Math.round(z.endDistance)}`.padEnd(12, ' ');
    const c = z.maxCrestCurvature.toFixed(4).padStart(9, ' ');
    const lm = `${z.noSteerLaunches}L / ${z.microHops}MH`.padEnd(17, ' ');
    const rec = `${z.recoverySuccesses}OK / ${z.recoveryCourseOuts}Out`.padEnd(11, ' ');
    lines.push(` ${cp} | ${d} | ${c} | ${lm} | ${rec} | ${z.verdict}`);
  }
  lines.push(`------------------------------------------------------------------------------`);
  lines.push(`MULTI-PROFILE 3-LAP COMPARISON (FX-01):`);
  for (const p of report.profileComparison) {
    lines.push(
      `  ${p.profile.padEnd(15, ' ')} | Time=${String(p.timeSec).padStart(6, ' ')}s | Avg=${p.avgSpeedKmh}km/h | WallHits=${p.wallHits} (Scrape=${p.wallScrapeSec}s) | Pads=${p.padsHit} | Boosts=${p.boostsUsed}`
    );
  }
  lines.push(
    `  => Inside vs Outside Gain: +${report.insideVsOutsideGainSec}s | Skilled vs NoSteer Gain: +${report.noSteerVsSkilledDiffSec}s`
  );
  lines.push(`------------------------------------------------------------------------------`);
  lines.push(`40-CAR FULL RACE BALANCE (3 LAPS, ALL 4 PLAYER MACHINES):`);
  for (const b of report.raceBalance40) {
    lines.push(
      `  ${b.machineCode} | NO_STEER Rank: #${String(b.noSteerRank).padStart(2, ' ')}/40 | SKILLED Rank: #${String(b.skilledRank).padStart(2, ' ')}/40 (Time=${b.skilledTimeSec}s vs TopCPU=${b.topCpuTimeSec}s)`
    );
  }
  return lines.join('\n');
}

export function runAllCourseAnalyses(filterCourseId?: string, jsonOutput = false): number {
  const targets = filterCourseId ? COURSES.filter((c) => c.id === filterCourseId) : COURSES;
  const reports = targets.map((c) => analyzeCourse(c));
  if (jsonOutput) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    for (const r of reports) {
      console.log(formatReportText(r));
    }
  }
  return reports.every((r) => r.overallStatus === 'PASS') ? 0 : 1;
}
