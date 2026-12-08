import * as THREE from 'three';
import { CourseSpec, WallHeightSpec, WallHeightType } from '../game/types';

export interface TrackFrame {
  /** Arc-length distance along closed loop in [0, totalLength) */
  distance: number;
  /** Centerline world position on the mathematical track surface */
  position: THREE.Vector3;
  /** Unit forward tangent vector */
  tangent: THREE.Vector3;
  /** Unit surface normal (up relative to track) */
  normal: THREE.Vector3;
  /** Unit right vector (tangent x normal) */
  right: THREE.Vector3;
  /**
   * Signed vertical crest curvature (1/m):
   * Positive when track curves downward (crest / jump lip -> generates upward lift at high speed).
   * Negative when track curves upward (concave dip / inside of vertical loop -> presses machine into track).
   */
  crestCurvature: number;
  /**
   * Signed horizontal turning curvature (1/m):
   * Positive when track curves to the right (+right), negative when curving left (-right).
   * Used for true inside/outside arc-length calculation and centrifugal cornering force.
   */
  lateralCurvature: number;
  /** Total 3D curvature magnitude (1/m) for adaptive mesh subdivision */
  totalCurvature: number;
  /** Absolute roll/twist rate (rad/m) for adaptive subdivision on corkscrews */
  rollRate: number;
  /** Local drivable track half-width in meters (supports per-section widthScale) */
  halfWidth: number;
  /** Wall height types at this location */
  walls: WallHeightSpec;
}

interface ReferenceSample {
  u: number;
  distance: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  right: THREE.Vector3;
  quat: THREE.Quaternion;
  crestCurvature: number;
  lateralCurvature: number;
  totalCurvature: number;
  rollRate: number;
  halfWidth: number;
  leftWall: WallHeightType;
  rightWall: WallHeightType;
}

/**
 * Continuous mathematical track surface model based on a closed 3D Catmull-Rom spline
 * combined with a closed Parallel Transport Frame (RMF) + continuous roll & width interpolation.
 *
 * Physics and machine placement evaluate this continuous surface directly,
 * decoupled from the coarser rendering polygon mesh.
 */
export class TrackSpline {
  public readonly course: CourseSpec;
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly totalLength: number;
  public readonly halfWidth: number;
  public readonly maxHalfWidth: number;
  /** World-space bounding center & radius of the course for dynamic sky/environment scaling */
  public readonly boundsCenter = new THREE.Vector3();
  public readonly boundsRadius: number;
  /** Number of discrete spatial-index segments used for collision bucketing & lap tracking */
  public readonly segmentCount: number;
  public readonly segmentLength: number;

  private readonly samples: ReferenceSample[] = [];
  private readonly sampleCount: number;

  // Reusable temporaries for fast zero-allocation evaluation
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(course: CourseSpec) {
    this.course = course;
    this.halfWidth = course.halfWidth;
    const maxScale = course.controlPoints.reduce(
      (acc, cp) => Math.max(acc, cp.widthScale ?? 1.0),
      1.0
    );
    this.maxHalfWidth = course.halfWidth * maxScale;

    const pts = course.controlPoints.map((cp) => new THREE.Vector3(cp.x, cp.y, cp.z));
    // Centripetal Catmull-Rom prevents tangent overshoot/kinks where long straights meet dense loops
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    this.curve.arcLengthDivisions = 1600;
    const approxLen = this.curve.getLength();
    this.curve.arcLengthDivisions = Math.max(1600, Math.ceil(approxLen / 3));
    this.curve.updateArcLengths();
    this.totalLength = this.curve.getLength();

    // Scale reference sample resolution dynamically so long 6000-8000m courses stay ultra-smooth
    this.sampleCount = Math.max(720, Math.ceil(this.totalLength / 5.5));

    // Spatial segments (~20m each) for fast 30-50 machine broadphase collision
    this.segmentCount = Math.max(60, Math.round(this.totalLength / 20));
    this.segmentLength = this.totalLength / this.segmentCount;

    this.buildReferenceFrames();

    // Compute world-space bounding center and radius from all reference samples
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (let i = 0; i < this.samples.length; i++) {
      min.min(this.samples[i].position);
      max.max(this.samples[i].position);
    }
    this.boundsCenter.addVectors(min, max).multiplyScalar(0.5);
    let maxR = 400;
    for (let i = 0; i < this.samples.length; i++) {
      const d = this.samples[i].position.distanceTo(this.boundsCenter);
      if (d > maxR) maxR = d;
    }
    this.boundsRadius = maxR + this.maxHalfWidth;
  }

  public wrapDistance(s: number): number {
    const len = this.totalLength;
    return ((s % len) + len) % len;
  }

  public getSegmentIndex(distance: number): number {
    const wrapped = this.wrapDistance(distance);
    return Math.floor(wrapped / this.segmentLength) % this.segmentCount;
  }

  public getHalfWidthAtDistance(distance: number): number {
    const wrapped = this.wrapDistance(distance);
    const exactIdx = (wrapped / this.totalLength) * this.sampleCount;
    const i0 = Math.floor(exactIdx) % this.sampleCount;
    const i1 = (i0 + 1) % this.sampleCount;
    const alpha = exactIdx - Math.floor(exactIdx);
    return THREE.MathUtils.lerp(this.samples[i0].halfWidth, this.samples[i1].halfWidth, alpha);
  }

  public getWallAtDistance(distance: number, side: 'left' | 'right'): WallHeightType {
    const wrapped = this.wrapDistance(distance);
    const i0 = Math.floor((wrapped / this.totalLength) * this.sampleCount) % this.sampleCount;
    return side === 'left' ? this.samples[i0].leftWall : this.samples[i0].rightWall;
  }

  /**
   * Evaluates the continuous mathematical surface at any arc-length distance `s`.
   */
  public evaluateAtDistance(distance: number, out?: TrackFrame): TrackFrame {
    const wrapped = this.wrapDistance(distance);
    const exactIdx = (wrapped / this.totalLength) * this.sampleCount;
    const i0 = Math.floor(exactIdx) % this.sampleCount;
    const i1 = (i0 + 1) % this.sampleCount;
    const alpha = exactIdx - Math.floor(exactIdx);

    const s0 = this.samples[i0];
    const s1 = this.samples[i1];

    const target: TrackFrame = out ?? {
      distance: wrapped,
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      normal: new THREE.Vector3(),
      right: new THREE.Vector3(),
      crestCurvature: 0,
      lateralCurvature: 0,
      totalCurvature: 0,
      rollRate: 0,
      halfWidth: this.halfWidth,
      walls: { left: s0.leftWall, right: s0.rightWall },
    };

    target.distance = wrapped;

    // Continuous position directly from the arc-length parameterized spline
    const u = wrapped / this.totalLength;
    this.curve.getPointAt(u, target.position);

    // Smoothly slerp orientation frame between reference RMF samples
    this.tmpQuat.copy(s0.quat).slerp(s1.quat, alpha);
    target.right.set(1, 0, 0).applyQuaternion(this.tmpQuat).normalize();
    target.normal.set(0, 1, 0).applyQuaternion(this.tmpQuat).normalize();
    target.tangent.set(0, 0, -1).applyQuaternion(this.tmpQuat).normalize();

    target.crestCurvature = THREE.MathUtils.lerp(s0.crestCurvature, s1.crestCurvature, alpha);
    target.lateralCurvature = THREE.MathUtils.lerp(s0.lateralCurvature, s1.lateralCurvature, alpha);
    target.totalCurvature = THREE.MathUtils.lerp(s0.totalCurvature, s1.totalCurvature, alpha);
    target.rollRate = THREE.MathUtils.lerp(s0.rollRate, s1.rollRate, alpha);
    target.halfWidth = THREE.MathUtils.lerp(s0.halfWidth, s1.halfWidth, alpha);
    target.walls.left = s0.leftWall;
    target.walls.right = s0.rightWall;

    return target;
  }

  /**
   * Converts surface coordinates (distance, lateralOffset, hoverHeight) into a world position.
   */
  public surfaceToWorld(
    distance: number,
    lateral: number,
    hoverHeight: number,
    outPos: THREE.Vector3,
    frameOut?: TrackFrame
  ): TrackFrame {
    const frame = this.evaluateAtDistance(distance, frameOut);
    outPos
      .copy(frame.position)
      .addScaledVector(frame.right, lateral)
      .addScaledVector(frame.normal, hoverHeight);
    return frame;
  }

  /**
   * Finds the closest point on the track centerline to `worldPos`.
   * If `hintDistance` is provided, searches a local window first for O(1) speed.
   */
  public findClosestDistance(
    worldPos: THREE.Vector3,
    hintDistance?: number,
    searchWindowMeters = 180
  ): { distance: number; lateral: number; height: number; distSq: number } {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintDistance !== undefined) {
      const centerIdx = Math.floor((this.wrapDistance(hintDistance) / this.totalLength) * this.sampleCount);
      const halfSpan = Math.ceil((searchWindowMeters / this.totalLength) * this.sampleCount);
      for (let offset = -halfSpan; offset <= halfSpan; offset++) {
        const idx = ((centerIdx + offset) % this.sampleCount + this.sampleCount) % this.sampleCount;
        const dSq = this.samples[idx].position.distanceToSquared(worldPos);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    } else {
      for (let i = 0; i < this.sampleCount; i++) {
        const dSq = this.samples[i].position.distanceToSquared(worldPos);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    // Refine along tangent using linear projection
    const sample = this.samples[bestIdx];
    const rel = new THREE.Vector3().subVectors(worldPos, sample.position);
    const along = rel.dot(sample.tangent);
    const refinedDistance = this.wrapDistance(sample.distance + along);
    const frame = this.evaluateAtDistance(refinedDistance);
    rel.subVectors(worldPos, frame.position);

    return {
      distance: refinedDistance,
      lateral: rel.dot(frame.right),
      height: rel.dot(frame.normal),
      distSq: rel.lengthSq(),
    };
  }

  private buildReferenceFrames(): void {
    const N = this.sampleCount;
    const cps = this.course.controlPoints;
    const cpCount = cps.length;

    const positions: THREE.Vector3[] = [];
    const tangents: THREE.Vector3[] = [];
    const baseNormals: THREE.Vector3[] = [];

    for (let i = 0; i < N; i++) {
      const u = i / N;
      positions.push(this.curve.getPointAt(u));
      tangents.push(this.curve.getTangentAt(u).normalize());
    }

    // Initial normal orthogonal to tangents[0], aligned with world +Y
    const worldUp = new THREE.Vector3(0, 1, 0);
    let n0 = worldUp
      .clone()
      .addScaledVector(tangents[0], -worldUp.dot(tangents[0]));
    if (n0.lengthSq() < 1e-5) {
      n0 = new THREE.Vector3(1, 0, 0);
    }
    n0.normalize();
    baseNormals.push(n0);

    // Parallel Transport Frame propagation
    const rotQ = new THREE.Quaternion();
    for (let i = 0; i < N - 1; i++) {
      rotQ.setFromUnitVectors(tangents[i], tangents[i + 1]);
      const nextN = baseNormals[i].clone().applyQuaternion(rotQ);
      // Re-orthonormalize against tangents[i + 1]
      nextN.addScaledVector(tangents[i + 1], -nextN.dot(tangents[i + 1])).normalize();
      baseNormals.push(nextN);
    }

    // Measure closure twist from N-1 back to 0 so the closed loop is seamless
    rotQ.setFromUnitVectors(tangents[N - 1], tangents[0]);
    const endN = baseNormals[N - 1].clone().applyQuaternion(rotQ);
    endN.addScaledVector(tangents[0], -endN.dot(tangents[0])).normalize();

    const r0 = new THREE.Vector3().crossVectors(tangents[0], baseNormals[0]).normalize();
    const cosA = THREE.MathUtils.clamp(endN.dot(baseNormals[0]), -1, 1);
    const sinA = endN.dot(r0);
    const closureAngle = Math.atan2(sinA, cosA);

    const ds = this.totalLength / N;

    for (let i = 0; i < N; i++) {
      const u = i / N;
      // Smoothly distribute closure twist compensation + explicit control-point roll
      const explicitRoll = this.interpolateRoll(u, cpCount);
      const totalRoll = explicitRoll - closureAngle * u;

      const t = tangents[i];
      const n = baseNormals[i].clone().applyAxisAngle(t, totalRoll).normalize();
      const r = new THREE.Vector3().crossVectors(t, n).normalize();
      // Ensure exact orthogonality
      n.crossVectors(r, t).normalize();

      // Build orientation quaternion: +X = right, +Y = normal, -Z = tangent
      const negT = t.clone().negate();
      this.tmpMat.makeBasis(r, n, negT);
      const quat = new THREE.Quaternion().setFromRotationMatrix(this.tmpMat);

      // Compute continuous curvature via central finite difference of tangent
      const prevT = tangents[(i - 1 + N) % N];
      const nextT = tangents[(i + 1) % N];
      const dTds = new THREE.Vector3().subVectors(nextT, prevT).divideScalar(2 * ds);
      const totalCurvature = dTds.length();
      // Crest curvature is positive when tangent bends downward (-normal direction)
      const crestCurvature = -dTds.dot(n);
      // Lateral curvature is positive when tangent bends right (+right direction)
      const lateralCurvature = dTds.dot(r);

      // Determine wall height types from nearest preceding control point segment
      const cpIdx = Math.floor(u * cpCount) % cpCount;
      const leftWall: WallHeightType = cps[cpIdx].leftWall ?? 'low';
      const rightWall: WallHeightType = cps[cpIdx].rightWall ?? 'low';

      // Compute rollRate (rad/m) via finite difference of explicit roll + closure angle
      const du = 1 / N;
      const prevRoll = this.interpolateRoll((u - du + 1) % 1, cpCount) - closureAngle * ((u - du + 1) % 1);
      const nextRoll = this.interpolateRoll((u + du) % 1, cpCount) - closureAngle * ((u + du) % 1);
      // Wrap delta into (-PI, PI] to avoid seam jump at u=0/1 (2*PI corkscrew wrap)
      let dRoll = nextRoll - prevRoll;
      while (dRoll > Math.PI) dRoll -= Math.PI * 2;
      while (dRoll < -Math.PI) dRoll += Math.PI * 2;
      const rollRate = Math.abs(dRoll) / (2 * ds);

      const widthScale = this.interpolateWidthScale(u, cpCount);
      const halfWidth = this.halfWidth * widthScale;

      this.samples.push({
        u,
        distance: u * this.totalLength,
        position: positions[i],
        tangent: t,
        normal: n,
        right: r,
        quat,
        crestCurvature,
        lateralCurvature,
        totalCurvature,
        rollRate,
        halfWidth,
        leftWall,
        rightWall,
      });
    }
  }

  private interpolateRoll(u: number, cpCount: number): number {
    const scaled = u * cpCount;
    const i0 = Math.floor(scaled) % cpCount;
    const i1 = (i0 + 1) % cpCount;
    const t = scaled - Math.floor(scaled);
    // Smoothstep interpolation for C1 roll transitions using shortest-angle delta
    // so a completed 2*PI corkscrew closes seamlessly back to 0 without unwinding across start/finish
    const smoothT = t * t * (3 - 2 * t);
    const r0 = this.course.controlPoints[i0].roll;
    const r1 = this.course.controlPoints[i1].roll;
    let delta = r1 - r0;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return r0 + delta * smoothT;
  }

  private interpolateWidthScale(u: number, cpCount: number): number {
    const scaled = u * cpCount;
    const i0 = Math.floor(scaled) % cpCount;
    const i1 = (i0 + 1) % cpCount;
    const t = scaled - Math.floor(scaled);
    const smoothT = t * t * (3 - 2 * t);
    const w0 = this.course.controlPoints[i0].widthScale ?? 1.0;
    const w1 = this.course.controlPoints[i1].widthScale ?? 1.0;
    return THREE.MathUtils.lerp(w0, w1, smoothT);
  }
}
