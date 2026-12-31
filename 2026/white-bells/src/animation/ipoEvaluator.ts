import * as THREE from 'three';
import type { CameraAnimationData, IPOCurve } from '../types/sceneData';

export const IPO_CURVE_TYPE = {
  LINER: 1,
  BEZIER: 2,
} as const;

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function timeLerp(
  timeFrom: number,
  valueFrom: number,
  timeTo: number,
  valueTo: number,
  currentTime: number
): number {
  if (currentTime <= timeFrom) return valueFrom;
  if (currentTime >= timeTo) return valueTo;
  const t = (currentTime - timeFrom) / (timeTo - timeFrom);
  return valueFrom * (1.0 - t) + valueTo * t;
}

export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export class LCGsRandomize {
  private seed = 0;

  constructor(seed: number) {
    this.srand(seed);
  }

  srand(seed: number): void {
    let s = seed;
    if (s < 0) s = -s;
    if (s === 0) {
      const dt = new Date();
      s = dt.getSeconds() * 1000 + dt.getMilliseconds();
    }
    this.seed = s % 65536;
  }

  random(): number {
    this.seed = (this.seed * 2061 + 7) % 65536;
    return this.seed / 65536;
  }
}

function cuberoot(x: number): number {
  const res = Math.pow(Math.abs(x), 1.0 / 3.0);
  return x >= 0 ? res : -res;
}

function solveQuadraticEquation(
  a: number,
  b: number,
  c: number,
  solution: [number, number, number]
): void {
  if (a === 0) {
    solution[0] = -c / b;
    solution[1] = -1;
    return;
  }
  const d = b * b - 4 * a * c;
  if (d > 0) {
    let x1: number;
    let x2: number;
    if (b < 0) {
      x1 = (-b - Math.sqrt(d)) / (2 * a);
      x2 = -b / a - x1;
    } else {
      x1 = (-b + Math.sqrt(d)) / (2 * a);
      x2 = -b / a - x1;
    }
    solution[0] = x1;
    solution[1] = x2;
  } else if (d === 0) {
    solution[0] = -b / (2 * a);
    solution[1] = -1;
  }
}

const PI_BEZIER = 3.14159265358979323846264;

function solveCubicEquation(
  a: number,
  b: number,
  c: number,
  d: number,
  solution: [number, number, number]
): void {
  if (a === 0) {
    solveQuadraticEquation(b, c, d, solution);
    return;
  }

  const bNorm = b / (3 * a);
  const cNorm = c / a;
  const dNorm = d / a;
  const p = bNorm * bNorm - cNorm / 3;
  const q = (bNorm * (cNorm - 2 * bNorm * bNorm) - dNorm) / 2;

  const disc = q * q - p * p * p;
  if (disc === 0) {
    const qRoot = cuberoot(q);
    solution[0] = 2 * qRoot - bNorm;
    solution[1] = -qRoot - bNorm;
    solution[2] = -1;
  } else if (disc > 0) {
    const sign = q <= 0 ? -1 : 1;
    const a3 = cuberoot(q + sign * Math.sqrt(disc));
    const b3 = p / a3;
    solution[0] = a3 + b3 - bNorm;
    solution[1] = -1;
    solution[2] = -1;
  } else {
    const r = 2 * Math.sqrt(p);
    const cosArg = clamp(q / ((p * r) / 2), -1, 1);
    const t = Math.acos(cosArg);
    solution[0] = r * Math.cos(t / 3) - bNorm;
    solution[1] = r * Math.cos((t + 2 * PI_BEZIER) / 3) - bNorm;
    solution[2] = r * Math.cos((t + 4 * PI_BEZIER) / 3) - bNorm;
  }
}

const bezierTempSolution: [number, number, number] = [0.0, 0.0, 0.0];

function calcBezierTimeInSection(
  x1: number,
  x2: number,
  x3: number,
  x4: number,
  currentX: number
): number {
  bezierTempSolution[0] = 0.0;
  bezierTempSolution[1] = 0.0;
  bezierTempSolution[2] = 0.0;

  const a = x4 - 3 * (x3 - x2) - x1;
  const b = 3 * (x3 - 2 * x2 + x1);
  const c = 3 * (x2 - x1);
  const d = x1 - currentX;

  solveCubicEquation(a, b, c, d, bezierTempSolution);

  for (let i = 0; i < 3; i++) {
    if (bezierTempSolution[i] >= 0.0 && bezierTempSolution[i] <= 1.0) {
      return bezierTempSolution[i];
    }
  }
  return 0.0;
}

function calcInterpolationLiner(x1: number, x2: number, rate: number): number {
  return x1 + (x2 - x1) * rate;
}

function calcInterpolationBezier(
  x1: number,
  x2: number,
  x3: number,
  x4: number,
  rate: number
): number {
  const inv = 1 - rate;
  return (
    inv * inv * inv * x1 +
    3 * inv * inv * rate * x2 +
    3 * inv * rate * rate * x3 +
    rate * rate * rate * x4
  );
}

export function evalIPOCurve(ipoCurve: IPOCurve, time: number): number {
  let targetIndex = 0;
  let innerTime = 0.0;

  let firstIndex = 0;
  if (ipoCurve._lastTime !== undefined && time >= ipoCurve._lastTime) {
    firstIndex = ipoCurve._lastIndex ?? 0;
  }

  for (let i = firstIndex; i < ipoCurve.curve.length; i++) {
    if (ipoCurve.curve[i][1][0] <= time) {
      innerTime = time - ipoCurve.curve[i][1][0];
      targetIndex = i;
    } else {
      break;
    }
  }

  ipoCurve._lastTime = time;
  ipoCurve._lastIndex = targetIndex;

  const baseValue = ipoCurve.curve[targetIndex][1][1];
  let interpolatedValue = baseValue;

  if (targetIndex < ipoCurve.curve.length - 1) {
    const p0 = ipoCurve.curve[targetIndex];
    const p1 = ipoCurve.curve[targetIndex + 1];

    if (ipoCurve.ipo_type === IPO_CURVE_TYPE.BEZIER) {
      if (p1[1][0] <= p0[1][0] + 1) {
        return interpolatedValue;
      }
      const ipoRate = calcBezierTimeInSection(
        p0[1][0],
        p0[2][0],
        p1[0][0],
        p1[1][0],
        time
      );
      interpolatedValue = calcInterpolationBezier(
        p0[1][1],
        p0[2][1],
        p1[0][1],
        p1[1][1],
        ipoRate
      );
    } else if (ipoCurve.ipo_type === IPO_CURVE_TYPE.LINER) {
      const span = p1[1][0] - p0[1][0];
      const ipoRate = span !== 0 ? innerTime / span : 0.0;
      interpolatedValue = calcInterpolationLiner(p0[1][1], p1[1][1], ipoRate);
    }
  }

  return interpolatedValue;
}

export function evalIPOCurveOrDefault(
  ipoCurve: IPOCurve | null | undefined,
  time: number,
  nullValue: number
): number {
  if (ipoCurve === undefined || ipoCurve === null) {
    return nullValue;
  }
  return evalIPOCurve(ipoCurve, time);
}

export class CameraState {
  readonly eyeLocation = new THREE.Vector3();
  readonly lookAtLocation = new THREE.Vector3();
  readonly localLocation = new THREE.Vector3();
  readonly localRotation = new THREE.Vector3();

  readonly cameraViewMatrix = new THREE.Matrix4();
  readonly cameraViewInvMatrix = new THREE.Matrix4();
  readonly cameraViewWorldMatrix = new THREE.Matrix4();
  readonly cameraViewInvWorldMatrix = new THREE.Matrix4();
  readonly cameraViewRotationMatrix = new THREE.Matrix4();
  readonly cameraViewRotationInvMatrix = new THREE.Matrix4();

  readonly cameraMatrix = new THREE.Matrix4();
  readonly cameraInvMatrix = new THREE.Matrix4();
  readonly cameraTranslationMatrix = new THREE.Matrix4();
  readonly cameraTranslationInvMatrix = new THREE.Matrix4();
  readonly cameraRotationMatrix = new THREE.Matrix4();
  readonly cameraRotationInvMatrix = new THREE.Matrix4();
}

const vecUp = new THREE.Vector3(0, 0, 1);
const tmpMat1 = new THREE.Matrix4();
const tmpMat2 = new THREE.Matrix4();
const tmpRotMat = new THREE.Matrix4();

export interface CameraPointerOffset {
  offsetX: number;
  offsetY: number;
  yaw: number;
  pitch: number;
}

export function updateCameraState(
  camData: CameraAnimationData,
  time: number,
  state: CameraState,
  pointerOffset?: CameraPointerOffset
): void {
  const rotZ = evalIPOCurve(camData.RotZ, time);

  state.eyeLocation.set(
    evalIPOCurve(camData.LocX, time),
    evalIPOCurve(camData.LocY, time),
    evalIPOCurve(camData.LocZ, time)
  );
  state.lookAtLocation.set(
    evalIPOCurve(camData.LookAtX, time),
    evalIPOCurve(camData.LookAtY, time),
    evalIPOCurve(camData.LookAtZ, time)
  );
  state.localLocation.set(
    evalIPOCurve(camData.LocalX, time),
    evalIPOCurve(camData.LocalY, time),
    evalIPOCurve(camData.LocalZ, time)
  );
  state.localRotation.set(
    evalIPOCurve(camData.LocalRotX, time),
    evalIPOCurve(camData.LocalRotY, time),
    evalIPOCurve(camData.LocalRotZ, time)
  );

  // OpenGL lookAt 相当の View 行列を作成し、rotZ を掛けて逆行列で CameraViewMatrix を得る
  tmpMat1.lookAt(state.eyeLocation, state.lookAtLocation, vecUp);
  tmpMat1.setPosition(state.eyeLocation);
  tmpMat2.copy(tmpMat1).invert(); // viewLookAt
  tmpRotMat.makeRotationZ(rotZ);
  state.cameraViewMatrix.multiplyMatrices(tmpRotMat, tmpMat2).invert();
  state.cameraViewInvMatrix.copy(state.cameraViewMatrix).invert();

  // LocalLocation, LocalRotation + ポインタ操作オフセットの適用
  state.cameraViewWorldMatrix.copy(state.cameraViewMatrix);
  tmpMat1.makeTranslation(
    state.localLocation.x + (pointerOffset?.offsetX ?? 0),
    state.localLocation.y + (pointerOffset?.offsetY ?? 0),
    state.localLocation.z
  );
  state.cameraViewWorldMatrix.multiply(tmpMat1);

  tmpMat1.makeRotationX(
    degToRad(state.localRotation.x * 10.0) + (pointerOffset?.pitch ?? 0)
  );
  state.cameraViewWorldMatrix.multiply(tmpMat1);
  tmpMat1.makeRotationY(
    degToRad(state.localRotation.y * 10.0) + (pointerOffset?.yaw ?? 0)
  );
  state.cameraViewWorldMatrix.multiply(tmpMat1);
  tmpMat1.makeRotationZ(degToRad(state.localRotation.z * 10.0));
  state.cameraViewWorldMatrix.multiply(tmpMat1);

  state.cameraViewInvWorldMatrix.copy(state.cameraViewWorldMatrix).invert();

  // 回転成分のみ抽出（平行移動を0に）
  state.cameraViewRotationMatrix.copy(state.cameraViewWorldMatrix);
  state.cameraViewRotationMatrix.elements[12] = 0;
  state.cameraViewRotationMatrix.elements[13] = 0;
  state.cameraViewRotationMatrix.elements[14] = 0;
  state.cameraViewRotationInvMatrix
    .copy(state.cameraViewRotationMatrix)
    .invert();

  // カメラローカル座標系用行列 (X: 奥, Y: 左, Z: 上)
  state.cameraMatrix.copy(state.cameraViewMatrix);
  tmpMat1.makeRotationY(degToRad(90));
  state.cameraMatrix.multiply(tmpMat1);
  tmpMat1.makeRotationX(degToRad(-90));
  state.cameraMatrix.multiply(tmpMat1);
  state.cameraInvMatrix.copy(state.cameraMatrix).invert();

  // カメラローカルの平行移動成分のみ
  state.cameraTranslationMatrix.identity();
  state.cameraTranslationMatrix.elements[12] = state.cameraMatrix.elements[12];
  state.cameraTranslationMatrix.elements[13] = state.cameraMatrix.elements[13];
  state.cameraTranslationMatrix.elements[14] = state.cameraMatrix.elements[14];
  state.cameraTranslationInvMatrix
    .copy(state.cameraTranslationMatrix)
    .invert();

  // カメラローカルの回転成分のみ
  state.cameraRotationMatrix.copy(state.cameraMatrix);
  state.cameraRotationMatrix.elements[12] = 0;
  state.cameraRotationMatrix.elements[13] = 0;
  state.cameraRotationMatrix.elements[14] = 0;
  state.cameraRotationInvMatrix.copy(state.cameraRotationMatrix).invert();
}

export function applyCameraMatrixOverride(
  state: CameraState,
  overrideMatrix: THREE.Matrix4
): void {
  state.cameraViewWorldMatrix.copy(overrideMatrix);
  state.cameraViewInvWorldMatrix.copy(overrideMatrix).invert();

  state.cameraViewRotationMatrix.copy(overrideMatrix);
  state.cameraViewRotationMatrix.elements[12] = 0;
  state.cameraViewRotationMatrix.elements[13] = 0;
  state.cameraViewRotationMatrix.elements[14] = 0;
  state.cameraViewRotationInvMatrix
    .copy(state.cameraViewRotationMatrix)
    .invert();
}
