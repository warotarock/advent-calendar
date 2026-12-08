import * as THREE from 'three';
import { MachineSpec } from '../game/types';
import { MachineModel } from './MachineModel';

export interface MachineControlInput {
  /** Horizontal steering in [-1, 1] (-1 = left, +1 = right) */
  steer: number;
  /** Vertical pitch control for mid-air flight in [-1, 1] (-1 = nose down, +1 = nose up) */
  pitch: number;
  /** Trigger tackle this frame: -1 = left, +1 = right, 0 = none */
  tackleTrigger: -1 | 0 | 1;
  /** Trigger limited manual boost this frame */
  boostTrigger?: boolean;
}

/**
 * Runtime entity representing a single float machine (player or CPU).
 */
export class MachineEntity {
  public readonly id: number;
  public readonly name: string;
  public readonly isPlayer: boolean;
  public readonly spec: MachineSpec;
  public readonly primaryColor: string;
  public readonly accentColor: string;
  public readonly model: MachineModel;

  // Continuous mathematical track coordinates (strictly maintained when grounded)
  public distance = 0;
  public lateral = 0;
  public hoverHeight = 1.0;
  public segmentIndex = 0;

  // Grounded velocities (m/s in world scale)
  public speedMps = 0;
  public lateralSpeed = 0;

  // Airborne state & 3D kinematics
  public isAirborne = false;
  public airTime = 0;
  public worldPos = new THREE.Vector3();
  public worldVel = new THREE.Vector3();
  public worldQuat = new THREE.Quaternion();
  public prevWorldPos = new THREE.Vector3();
  public prevWorldQuat = new THREE.Quaternion();
  public prevDistance = 0;
  public prevLateral = 0;
  public renderWorldPos = new THREE.Vector3();
  public renderWorldQuat = new THREE.Quaternion();
  public airPitch = 0;
  public airYaw = 0;

  // Tackle state
  public tackleTimer = 0;
  public tackleCooldown = 0;
  public tackleDir: -1 | 0 | 1 = 0;

  // Boost & dash-plate state (starts with 1 stock, +1 per lap up to max 3)
  public maxBoostCharges = 3;
  public boostCharges = 1;
  public manualBoostTimer = 0;
  public padBoostTimer = 0;
  public padCooldown = 0;

  // Landing shock feedback
  public hardLandingTimer = 0;
  public lastLandingAngleDeg = 0;

  // Race progress & timing
  public lap = 1;
  public totalProgress = 0;
  public rank = 1;
  public finished = false;
  public finishTimeSec = 0;
  public lapStartTimeSec = 0;
  public bestLapSec = Infinity;

  // Per-tick event flags (reset each physics tick)
  public lastSteer = 0;
  public collidedWall = false;
  public scrapingWall = false;
  public collidedMachine = false;
  public launchedAirborne = false;
  public respawnedOffCourse = false;
  public triggeredManualBoost = false;
  public triggeredPadBoost = false;
  public hadHardLanding = false;

  // CPU personality & tactical cooldowns
  public preferredLane = 0;
  public cpuSkill = 1.0;
  public cpuAggressive = false;
  public cpuNextBoostTimeSec = 0;
  public cpuNextTackleTimeSec = 0;

  constructor(params: {
    id: number;
    name: string;
    isPlayer: boolean;
    spec: MachineSpec;
    primaryColor: string;
    accentColor: string;
    model: MachineModel;
  }) {
    this.id = params.id;
    this.name = params.name;
    this.isPlayer = params.isPlayer;
    this.spec = params.spec;
    this.primaryColor = params.primaryColor;
    this.accentColor = params.accentColor;
    this.model = params.model;
  }

  public syncPrevToCurrent(): void {
    this.prevWorldPos.copy(this.worldPos);
    this.prevWorldQuat.copy(this.worldQuat);
    this.prevDistance = this.distance;
    this.prevLateral = this.lateral;
    this.renderWorldPos.copy(this.worldPos);
    this.renderWorldQuat.copy(this.worldQuat);
  }

  public get isTackling(): boolean {
    return this.tackleTimer > 0;
  }

  public get isBoosting(): boolean {
    return this.manualBoostTimer > 0 || this.padBoostTimer > 0;
  }

  /** Display speed in km/h (target cruise: 1000 - 1500 km/h, boost up to ~1750 km/h) */
  public get speedKmh(): number {
    return this.speedMps * 7.2;
  }
}
