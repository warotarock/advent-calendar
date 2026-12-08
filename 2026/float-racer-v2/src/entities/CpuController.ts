import { MachineEntity, MachineControlInput } from './MachineEntity';
import { TrackSpline } from '../track/TrackSpline';

/**
 * Autonomous CPU AI controller for 29-49 machines.
 *
 * Phase 2.5 enhancements:
 * - Controlled CPU Boost (1 stock start, +1/lap): triggered on overtake opportunities,
 *   post-wall recovery, or staggered final-lap sprints, with global & near-player concurrency caps
 *   so packs never fire boost simultaneously.
 * - Controlled CPU Tackle: restricted to ~28% aggressive CPUs when directly side-by-side on
 *   straight/gentle sections, with 8s per-CPU cooldown and near-player rate limiting.
 */
export class CpuController {
  private lastNearPlayerTackleSec = -10;

  public reset(): void {
    this.lastNearPlayerTackleSec = -10;
  }

  public computeInput(
    machine: MachineEntity,
    allMachines: MachineEntity[],
    spline: TrackSpline,
    timeSec: number,
    totalLaps = 3
  ): MachineControlInput {
    const frame = spline.evaluateAtDistance(machine.distance);
    const maxSafeLane = frame.halfWidth - 4.2;
    const totalLen = spline.totalLength;
    const halfLen = totalLen * 0.5;

    let targetLane =
      machine.preferredLane + Math.sin(timeSec * 0.5 + machine.id * 1.37) * 3.0;

    let rivalAheadClose = false;
    let sideRivalDir: -1 | 0 | 1 = 0;
    let activeCpuBoosts = 0;
    let nearPlayerBoosts = 0;
    let playerDist = -1;

    // Count active CPU boosts & find player distance for anti-clumping caps
    for (let i = 0; i < allMachines.length; i++) {
      const m = allMachines[i];
      if (m.isPlayer) {
        playerDist = m.distance;
      } else if (m.manualBoostTimer > 0) {
        activeCpuBoosts++;
      }
    }

    const signedDelta = (from: number, to: number): number => {
      let d = to - from;
      if (d > halfLen) d -= totalLen;
      if (d < -halfLen) d += totalLen;
      return d;
    };

    const distToPlayer = playerDist >= 0 ? Math.abs(signedDelta(playerDist, machine.distance)) : Infinity;
    if (playerDist >= 0) {
      for (let i = 0; i < allMachines.length; i++) {
        const m = allMachines[i];
        if (!m.isPlayer && m.manualBoostTimer > 0) {
          if (Math.abs(signedDelta(playerDist, m.distance)) < 130) {
            nearPlayerBoosts++;
          }
        }
      }
    }

    // Scan nearby segments for forward avoidance, overtake opportunities, and side-by-side battles
    const segCount = spline.segmentCount;
    const nextSeg = (machine.segmentIndex + 1) % segCount;
    const next2Seg = (machine.segmentIndex + 2) % segCount;
    const prevSeg = (machine.segmentIndex - 1 + segCount) % segCount;

    for (let i = 0; i < allMachines.length; i++) {
      const other = allMachines[i];
      if (other.id === machine.id) continue;
      if (
        other.segmentIndex !== machine.segmentIndex &&
        other.segmentIndex !== nextSeg &&
        other.segmentIndex !== next2Seg &&
        other.segmentIndex !== prevSeg
      ) {
        continue;
      }

      const ds = signedDelta(machine.distance, other.distance);
      const dl = other.lateral - machine.lateral;

      // Forward avoidance
      if (ds > 2 && ds < 22 && Math.abs(dl) < 5.5) {
        targetLane += dl >= 0 ? -4.8 : 4.8;
      }
      // Overtake opportunity (rival 14-44m ahead)
      if (ds > 14 && ds < 44 && Math.abs(dl) < 8.0) {
        rivalAheadClose = true;
      }
      // Side-by-side battle for tackle check
      if (Math.abs(ds) < 4.5 && Math.abs(dl) > 2.4 && Math.abs(dl) < 6.4 && sideRivalDir === 0) {
        sideRivalDir = dl > 0 ? 1 : -1;
      }
    }

    targetLane = Math.max(-maxSafeLane, Math.min(maxSafeLane, targetLane));

    // Compensate for centrifugal force so CPUs carve curves smoothly
    const centrifugalFF =
      (frame.lateralCurvature * machine.speedMps * machine.speedMps * 0.44) /
      Math.max(20, 74 * machine.spec.handling);

    const error = targetLane - machine.lateral;
    const steer = Math.max(
      -1,
      Math.min(1, error * 0.16 - machine.lateralSpeed * 0.03 + centrifugalFF)
    );

    // --- Controlled CPU Boost Decision ---
    let boostTrigger = false;
    const isGentleSection = Math.abs(frame.lateralCurvature) < 0.0016;
    const canBoostNow =
      !machine.isAirborne &&
      machine.boostCharges > 0 &&
      machine.manualBoostTimer <= 0 &&
      machine.padBoostTimer <= 0 &&
      timeSec >= machine.cpuNextBoostTimeSec &&
      timeSec > 4.5 &&
      isGentleSection &&
      activeCpuBoosts < 3 &&
      (distToPlayer > 130 || nearPlayerBoosts < 1);

    if (canBoostNow) {
      const lapRatio = machine.distance / totalLen;
      const preferredWindow = ((machine.id * 29) % 70) / 100 + 0.15; // staggered [0.15..0.85]
      const inWindow = Math.abs(lapRatio - preferredWindow) < 0.08;
      const slowRecovery = machine.speedKmh < machine.spec.maxSpeedKmh * machine.cpuSkill * 0.87;
      const finalLapSprint = machine.lap >= totalLaps && lapRatio > 0.52 + ((machine.id * 17) % 30) / 100;

      if ((rivalAheadClose && inWindow) || slowRecovery || finalLapSprint) {
        boostTrigger = true;
        machine.cpuNextBoostTimeSec = timeSec + 8.5 + (machine.id % 5) * 1.2;
      }
    }

    // --- Controlled CPU Tackle Decision ---
    let tackleTrigger: -1 | 0 | 1 = 0;
    const nearPlayer = distToPlayer < 45;
    if (
      machine.cpuAggressive &&
      sideRivalDir !== 0 &&
      !machine.isAirborne &&
      isGentleSection &&
      timeSec > 5.0 &&
      timeSec >= machine.cpuNextTackleTimeSec &&
      (!nearPlayer || timeSec - this.lastNearPlayerTackleSec > 4.0)
    ) {
      tackleTrigger = sideRivalDir;
      machine.cpuNextTackleTimeSec = timeSec + 8.0 + (machine.id % 4) * 1.1;
      if (nearPlayer) {
        this.lastNearPlayerTackleSec = timeSec;
      }
    }

    return {
      steer,
      pitch: machine.isAirborne ? -0.18 : 0,
      tackleTrigger,
      boostTrigger,
    };
  }
}
