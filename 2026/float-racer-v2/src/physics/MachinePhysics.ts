import * as THREE from 'three';
import { MachineEntity, MachineControlInput } from '../entities/MachineEntity';
import { TrackSpline, TrackFrame } from '../track/TrackSpline';

export const KMH_TO_MPS = 1 / 7.2;
export const MACHINE_HALF_WIDTH = 1.85;
export const MACHINE_COLLISION_RADIUS = 2.15;

const MANUAL_BOOST_DURATION = 1.6;
const MANUAL_BOOST_ADD_KMH = 320;
const PAD_BOOST_DURATION = 1.25;
const PAD_BOOST_ADD_KMH = 260;

/**
 * Gravity-hover machine physics operating on the continuous mathematical track surface.
 *
 * Phase 2 racing mechanics:
 * - True inside/outside arc-length progression (inside line is genuinely shorter & faster).
 * - Horizontal centrifugal force on curves (no-steer drifts into outer wall & slows down).
 * - Impact & scrape slowdown on wall contact (zero wall penetration guaranteed).
 * - Steep landing angle slowdown when returning from airborne flight.
 * - Limited manual boost (3 charges replenished per lap) + track boost pads.
 * - Tuned adhesion threshold eliminating unintended micro-hops on gentle undulations.
 */
export class MachinePhysics {
  private readonly tmpFrame: TrackFrame = {
    distance: 0,
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    right: new THREE.Vector3(),
    crestCurvature: 0,
    lateralCurvature: 0,
    totalCurvature: 0,
    rollRate: 0,
    halfWidth: 22,
    walls: { left: 'low', right: 'low' },
  };
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpGravity = new THREE.Vector3();

  public step(
    machine: MachineEntity,
    input: MachineControlInput,
    spline: TrackSpline,
    dt: number,
    raceActive: boolean,
    raceElapsedSec: number,
    totalLaps: number
  ): void {
    machine.collidedWall = false;
    machine.scrapingWall = false;
    machine.collidedMachine = false;
    machine.launchedAirborne = false;
    machine.respawnedOffCourse = false;
    machine.triggeredManualBoost = false;
    machine.triggeredPadBoost = false;
    machine.hadHardLanding = false;
    machine.lastSteer = input.steer;

    // Update timers
    if (machine.tackleTimer > 0) {
      machine.tackleTimer = Math.max(0, machine.tackleTimer - dt);
      if (machine.tackleTimer === 0) machine.tackleDir = 0;
    }
    if (machine.tackleCooldown > 0) {
      machine.tackleCooldown = Math.max(0, machine.tackleCooldown - dt);
    }
    if (machine.manualBoostTimer > 0) {
      machine.manualBoostTimer = Math.max(0, machine.manualBoostTimer - dt);
    }
    if (machine.padBoostTimer > 0) {
      machine.padBoostTimer = Math.max(0, machine.padBoostTimer - dt);
    }
    if (machine.padCooldown > 0) {
      machine.padCooldown = Math.max(0, machine.padCooldown - dt);
    }
    if (machine.hardLandingTimer > 0) {
      machine.hardLandingTimer = Math.max(0, machine.hardLandingTimer - dt);
    }

    if (!raceActive) {
      const frame = spline.surfaceToWorld(
        machine.distance,
        machine.lateral,
        machine.hoverHeight,
        machine.worldPos,
        this.tmpFrame
      );
      this.alignQuatToFrame(frame, machine.worldQuat);
      machine.segmentIndex = spline.getSegmentIndex(machine.distance);
      return;
    }

    // Trigger manual boost if requested and charges available
    if (
      input.boostTrigger &&
      machine.boostCharges > 0 &&
      machine.manualBoostTimer <= 0 &&
      !machine.isAirborne
    ) {
      machine.boostCharges -= 1;
      machine.manualBoostTimer = MANUAL_BOOST_DURATION;
      machine.triggeredManualBoost = true;
      machine.speedMps += 26; // Immediate punchy surge
    }

    // Trigger tackle if requested and off cooldown
    if (input.tackleTrigger !== 0 && machine.tackleCooldown <= 0 && !machine.isAirborne) {
      machine.tackleDir = input.tackleTrigger;
      machine.tackleTimer = 0.34;
      machine.tackleCooldown = 0.72;
      machine.lateralSpeed += input.tackleTrigger * 44;
    }

    if (!machine.isAirborne) {
      this.stepGrounded(machine, input, spline, dt, raceElapsedSec, totalLaps);
    } else {
      this.stepAirborne(machine, input, spline, dt, raceElapsedSec, totalLaps);
    }

    machine.segmentIndex = spline.getSegmentIndex(machine.distance);
  }

  private stepGrounded(
    machine: MachineEntity,
    input: MachineControlInput,
    spline: TrackSpline,
    dt: number,
    raceElapsedSec: number,
    totalLaps: number
  ): void {
    const spec = machine.spec;
    const preFrame = spline.evaluateAtDistance(machine.distance, this.tmpFrame);

    // Check boost pads on the track
    if (machine.padCooldown <= 0 && spline.course.boostPads.length > 0) {
      const totalLen = spline.totalLength;
      for (let i = 0; i < spline.course.boostPads.length; i++) {
        const pad = spline.course.boostPads[i];
        const padCenter = pad.distanceRatio * totalLen;
        const dDist = Math.abs(this.signedLoopDelta(machine.distance, padCenter, totalLen));
        if (
          dDist <= pad.length * 0.5 + 2.5 &&
          Math.abs(machine.lateral - pad.lateral) <= pad.width * 0.5 + 1.8
        ) {
          machine.padBoostTimer = PAD_BOOST_DURATION;
          machine.padCooldown = 0.55;
          machine.triggeredPadBoost = true;
          machine.speedMps += 20;
          break;
        }
      }
    }

    // Compute target speed including active manual/pad boosts
    const boostAddKmh =
      (machine.manualBoostTimer > 0 ? MANUAL_BOOST_ADD_KMH : 0) +
      (machine.padBoostTimer > 0 ? PAD_BOOST_ADD_KMH : 0);
    const baseMaxKmh = spec.maxSpeedKmh * (machine.isPlayer ? 1.0 : machine.cpuSkill);
    const maxMps = (baseMaxKmh + boostAddKmh) * KMH_TO_MPS;
    const accelMps2 =
      spec.acceleration * KMH_TO_MPS * (machine.isBoosting ? 2.1 : 1.0);

    // Auto-acceleration with gentle aerodynamic drag
    const steerDrag = Math.abs(input.steer) * 0.03;
    const targetSpeed = maxMps * (1 - steerDrag);
    if (machine.speedMps < targetSpeed) {
      const ratio = 1 - Math.min(1, machine.speedMps / (targetSpeed * 1.15));
      machine.speedMps += accelMps2 * (0.48 + 0.85 * ratio) * dt;
      if (machine.speedMps > targetSpeed) {
        machine.speedMps = targetSpeed;
      }
    } else {
      machine.speedMps += (targetSpeed - machine.speedMps) * Math.min(1, dt * 1.5);
    }

    // Lateral steering + real centrifugal cornering force (pushes outward if player doesn't steer!)
    const lateralAccel = 92 * spec.handling;
    const centrifugalAccel =
      -preFrame.lateralCurvature * machine.speedMps * machine.speedMps * 0.44;
    machine.lateralSpeed += (input.steer * lateralAccel + centrifugalAccel) * dt;
    const lateralDamping = Math.exp(-3.5 * dt);
    machine.lateralSpeed *= lateralDamping;

    // True inside/outside arc-length progression:
    // Taking the inside of a curve (lateral * lateralCurvature > 0) genuinely shortens travel distance!
    const arcScale = THREE.MathUtils.clamp(
      1.0 - preFrame.lateralCurvature * machine.lateral,
      0.72,
      1.28
    );
    const prevDistance = machine.distance;
    const deltaS = (machine.speedMps * dt) / arcScale;
    const nextRawDistance = prevDistance + deltaS;
    machine.distance = spline.wrapDistance(nextRawDistance);
    machine.lateral += machine.lateralSpeed * dt;

    // Lap progression tracking (replenishes boost charges on each new lap)
    this.updateLapProgress(
      machine,
      prevDistance,
      deltaS,
      spline.totalLength,
      raceElapsedSec,
      totalLaps
    );

    // Strict wall containment + meaningful impact/scrape slowdown (supports variable widthScale)
    const maxLateral = spline.getHalfWidthAtDistance(machine.distance) - MACHINE_HALF_WIDTH;
    if (machine.lateral < -maxLateral) {
      machine.lateral = -maxLateral;
      const impact = Math.abs(machine.lateralSpeed);
      if (impact > 4) {
        machine.collidedWall = true;
        const penalty = THREE.MathUtils.clamp(0.08 + impact * 0.0025, 0.08, 0.19);
        machine.speedMps *= 1 - penalty;
      } else {
        machine.scrapingWall = true;
        machine.speedMps *= Math.exp(-1.25 * dt);
      }
      machine.lateralSpeed = Math.abs(machine.lateralSpeed) * 0.52 + 4.5;
    } else if (machine.lateral > maxLateral) {
      machine.lateral = maxLateral;
      const impact = Math.abs(machine.lateralSpeed);
      if (impact > 4) {
        machine.collidedWall = true;
        const penalty = THREE.MathUtils.clamp(0.08 + impact * 0.0025, 0.08, 0.19);
        machine.speedMps *= 1 - penalty;
      } else {
        machine.scrapingWall = true;
        machine.speedMps *= Math.exp(-1.25 * dt);
      }
      machine.lateralSpeed = -Math.abs(machine.lateralSpeed) * 0.52 - 4.5;
    }

    // Evaluate continuous mathematical surface at new (distance, lateral)
    const frame = spline.surfaceToWorld(
      machine.distance,
      machine.lateral,
      machine.hoverHeight,
      machine.worldPos,
      this.tmpFrame
    );
    this.alignQuatToFrame(frame, machine.worldQuat);

    // High-speed crest launch check:
    // Tuned threshold prevents accidental micro-hops on gentle undulations while allowing real jumps on steep crests
    if (frame.crestCurvature > 0.0042 && machine.speedMps > 165) {
      const centrifugalLift = frame.crestCurvature * machine.speedMps * machine.speedMps;
      const aeroLift = 0.00034 * machine.speedMps * machine.speedMps;
      const totalLift = centrifugalLift + aeroLift;
      const adhesionThreshold = 195 * spec.adhesion;

      if (totalLift > adhesionThreshold) {
        machine.isAirborne = true;
        machine.airTime = 0;
        machine.launchedAirborne = true;
        machine.airPitch = 0.06;
        machine.airYaw = 0;

        const excessUp = Math.min(12, (totalLift - adhesionThreshold) * 0.09 + 4.0);
        machine.worldVel
          .copy(frame.tangent)
          .multiplyScalar(machine.speedMps)
          .addScaledVector(frame.right, machine.lateralSpeed)
          .addScaledVector(frame.normal, excessUp);
      }
    }
  }

  private stepAirborne(
    machine: MachineEntity,
    input: MachineControlInput,
    spline: TrackSpline,
    dt: number,
    raceElapsedSec: number,
    totalLaps: number
  ): void {
    machine.airTime += dt;
    const spec = machine.spec;

    const preClosest = spline.findClosestDistance(machine.worldPos, machine.distance, 260);
    const refFrame = spline.evaluateAtDistance(preClosest.distance, this.tmpFrame);

    // Responsive mid-air thruster vectoring & pitch attitude control
    const yawTurnRate = -input.steer * 1.05 * spec.handling * dt;
    const pitchRate = input.pitch * 1.15 * dt;
    machine.airPitch = THREE.MathUtils.clamp(machine.airPitch + pitchRate, -0.55, 0.55);

    const velTurnQ = new THREE.Quaternion().setFromAxisAngle(refFrame.normal, yawTurnRate);
    machine.worldVel.applyQuaternion(velTurnQ);

    machine.worldVel.addScaledVector(refFrame.right, input.steer * 68 * spec.handling * dt);
    machine.worldVel.addScaledVector(refFrame.normal, input.pitch * 52 * dt);

    // Hover-field gravity pulls back toward track plane
    this.tmpGravity
      .copy(refFrame.normal)
      .multiplyScalar(-0.7)
      .add(new THREE.Vector3(0, -0.3, 0))
      .normalize()
      .multiplyScalar(78);
    machine.worldVel.addScaledVector(this.tmpGravity, dt);

    const currSpeed = machine.worldVel.length();
    if (currSpeed > 1) {
      this.tmpForward.copy(machine.worldVel).divideScalar(currSpeed);
      machine.worldVel.addScaledVector(this.tmpForward, 18 * dt);
    }
    machine.worldVel.multiplyScalar(Math.exp(-0.14 * dt));

    machine.worldPos.addScaledVector(machine.worldVel, dt);
    machine.speedMps = machine.worldVel.length();

    // Smooth visual alignment with 3D velocity + pitch
    if (machine.speedMps > 5) {
      this.tmpForward.copy(machine.worldVel).divideScalar(machine.speedMps);
      this.tmpRight.crossVectors(this.tmpForward, refFrame.normal);
      if (this.tmpRight.lengthSq() > 1e-4) {
        this.tmpRight.normalize();
        this.tmpUp.crossVectors(this.tmpRight, this.tmpForward).normalize();
        const negFwd = this.tmpForward.clone().negate();
        this.tmpMat.makeBasis(this.tmpRight, this.tmpUp, negFwd);
        const targetQ = new THREE.Quaternion().setFromRotationMatrix(this.tmpMat);
        const pitchQ = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          machine.airPitch * 0.45
        );
        targetQ.multiply(pitchQ);
        machine.worldQuat.slerp(targetQ, Math.min(1, dt * 10));
      }
    }

    const closest = spline.findClosestDistance(machine.worldPos, machine.distance, 260);
    const prevDistance = machine.distance;
    const deltaS = this.signedLoopDelta(prevDistance, closest.distance, spline.totalLength);
    if (deltaS > -50 && deltaS < 180) {
      machine.distance = closest.distance;
      this.updateLapProgress(
        machine,
        prevDistance,
        Math.max(0, deltaS),
        spline.totalLength,
        raceElapsedSec,
        totalLaps
      );
    }

    const frame = spline.evaluateAtDistance(closest.distance, this.tmpFrame);
    const velNormal = machine.worldVel.dot(frame.normal);

    // Re-attach to track with landing-angle slowdown evaluation
    const withinTrackWidth = Math.abs(closest.lateral) <= frame.halfWidth + 4.0;
    if (
      machine.airTime > 0.16 &&
      withinTrackWidth &&
      closest.height <= machine.hoverHeight + 3.2 &&
      closest.height >= -8.0 &&
      velNormal <= 18
    ) {
      const impactSpeed = Math.max(1, machine.worldVel.length());
      const sinTheta = THREE.MathUtils.clamp(-velNormal / impactSpeed, 0, 1);
      const landingAngleDeg = Math.asin(sinTheta) * (180 / Math.PI);
      machine.lastLandingAngleDeg = landingAngleDeg;

      let landingRetention = 1.0;
      if (landingAngleDeg > 14) {
        const severity = THREE.MathUtils.clamp((landingAngleDeg - 14) / 24, 0, 1);
        const penalty = 0.08 + severity * 0.22; // 8% to 30% slowdown on steep nose-dive landings
        landingRetention = 1 - penalty;
        machine.hadHardLanding = true;
        machine.hardLandingTimer = 0.7;
      }

      machine.isAirborne = false;
      machine.airTime = 0;
      machine.distance = closest.distance;
      const maxLat = frame.halfWidth - MACHINE_HALF_WIDTH;
      machine.lateral = THREE.MathUtils.clamp(closest.lateral, -maxLat, maxLat);
      machine.speedMps = Math.max(40, machine.worldVel.dot(frame.tangent) * landingRetention);
      machine.lateralSpeed = machine.worldVel.dot(frame.right) * 0.55;
      spline.surfaceToWorld(
        machine.distance,
        machine.lateral,
        machine.hoverHeight,
        machine.worldPos,
        frame
      );
      this.alignQuatToFrame(frame, machine.worldQuat);
      return;
    }

    // Safety respawn if machine flies far off-course into the clouds
    if (closest.distSq > 110 * 110 || machine.airTime > 4.2) {
      machine.respawnedOffCourse = true;
      machine.isAirborne = false;
      machine.airTime = 0;
      machine.distance = closest.distance;
      machine.lateral = 0;
      machine.lateralSpeed = 0;
      machine.speedMps = Math.max(50, machine.speedMps * 0.52);
      spline.surfaceToWorld(machine.distance, 0, machine.hoverHeight, machine.worldPos, frame);
      this.alignQuatToFrame(frame, machine.worldQuat);
    }
  }

  private updateLapProgress(
    machine: MachineEntity,
    prevDistance: number,
    deltaS: number,
    totalLength: number,
    raceElapsedSec: number,
    totalLaps: number
  ): void {
    if (deltaS <= 0) return;

    if (prevDistance + deltaS >= totalLength) {
      if (machine.lap >= 1) {
        const lapDuration = raceElapsedSec - machine.lapStartTimeSec;
        if (lapDuration > 3 && lapDuration < machine.bestLapSec) {
          machine.bestLapSec = lapDuration;
        }
        machine.lapStartTimeSec = raceElapsedSec;
      }

      if (!machine.finished) {
        if (machine.lap >= totalLaps) {
          machine.finished = true;
          machine.finishTimeSec = raceElapsedSec;
        } else {
          machine.lap += 1;
          // Recover +1 boost stock upon completing each lap (Lap 1->2, Lap 2->3, ...) up to max 3
          if (machine.lap >= 2) {
            machine.boostCharges = Math.min(machine.maxBoostCharges, machine.boostCharges + 1);
          }
        }
      }
    }

    machine.totalProgress =
      (machine.lap - 1) * totalLength + machine.distance + (machine.finished ? totalLength : 0);
  }

  private signedLoopDelta(from: number, to: number, length: number): number {
    let diff = to - from;
    if (diff > length * 0.5) diff -= length;
    if (diff < -length * 0.5) diff += length;
    return diff;
  }

  private alignQuatToFrame(frame: TrackFrame, outQuat: THREE.Quaternion): void {
    this.tmpForward.copy(frame.tangent).negate();
    this.tmpMat.makeBasis(frame.right, frame.normal, this.tmpForward);
    outQuat.setFromRotationMatrix(this.tmpMat);
  }
}
