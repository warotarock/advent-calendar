import { clamp } from '../common/math'

/** 2次元ベジエ制御点 [x, y] */
export type BezierControlPoint2D = readonly [number, number]

/** 3次ベジエプロファイルの4制御点 */
export type BezierProfileControlPoints = readonly [
  BezierControlPoint2D,
  BezierControlPoint2D,
  BezierControlPoint2D,
  BezierControlPoint2D,
]

/** 入り抜きデザイン用のベジエプリセット種別 */
export type BezierTaperPreset =
  | 'flat'
  | 'thick_needle'
  | 'fatten_head'
  | 'fatten_middle'
  | 'fatten_tail'

/**
 * 経験的に美しい入り抜きを実現するための3次ベジエ制御点プリセット
 */
export const BEZIER_TAPER_PRESETS: Record<BezierTaperPreset, BezierProfileControlPoints> = {
  flat: [
    [0.0, 1.0],
    [0.3, 1.0],
    [0.7, 1.0],
    [1.0, 1.0],
  ],
  thick_needle: [
    [0.0, 1.0],
    [0.5, 1.0],
    [0.8, 0.7],
    [1.0, 0.0],
  ],
  fatten_head: [
    [0.0, 0.0],
    [0.3, 0.2],
    [0.9, 2.0],
    [1.0, 0.0],
  ],
  fatten_middle: [
    [0.0, 0.0],
    [0.3, 1.3],
    [0.7, 1.3],
    [1.0, 0.0],
  ],
  fatten_tail: [
    [0.0, 0.0],
    [0.1, 2.0],
    [0.7, 0.2],
    [1.0, 0.0],
  ],
}

function cubeRoot(x: number): number {
  const res = Math.pow(Math.abs(x), 1.0 / 3.0)
  return x >= 0.0 ? res : -res
}

function solveQuadraticEquation(
  solution: [number, number, number],
  a: number,
  b: number,
  c: number
): void {
  const EPSLN = 1e-12

  if (Math.abs(a) < EPSLN) {
    if (Math.abs(b) < EPSLN) {
      solution[0] = -1.0
      solution[1] = -1.0
      return
    }
    solution[0] = -c / b
    solution[1] = -1.0
    return
  }

  const d = b * b - 4.0 * a * c
  if (d > EPSLN) {
    let x1: number
    if (b < 0.0) {
      x1 = (-b - Math.sqrt(d)) / (2.0 * a)
    } else {
      x1 = (-b + Math.sqrt(d)) / (2.0 * a)
    }
    const x2 = -b / a - x1
    solution[0] = x1
    solution[1] = x2
  } else if (Math.abs(d) <= EPSLN) {
    solution[0] = -b / (2.0 * a)
    solution[1] = -1.0
  } else {
    solution[0] = -1.0
    solution[1] = -1.0
  }
}

function solveCubicEquation(
  solution: [number, number, number],
  a: number,
  b: number,
  c: number,
  d: number
): void {
  const EPSLN = 1e-12

  if (Math.abs(a) < EPSLN) {
    solveQuadraticEquation(solution, b, c, d)
    return
  }

  b /= 3.0 * a
  c /= a
  d /= a
  const p = b * b - c / 3.0
  const q = (b * (c - 2.0 * b * b) - d) / 2.0
  const disc = q * q - p * p * p

  if (Math.abs(disc) <= EPSLN) {
    const qRoot = cubeRoot(q)
    solution[0] = 2.0 * qRoot - b
    solution[1] = -qRoot - b
    solution[2] = -1.0
  } else if (disc > 0.0) {
    const sign = q <= 0.0 ? -1.0 : 1.0
    const a3 = cubeRoot(q + sign * Math.sqrt(disc))
    const b3 = a3 !== 0 ? p / a3 : 0.0
    solution[0] = a3 + b3 - b
    solution[1] = -1.0
    solution[2] = -1.0
  } else {
    const a2 = 2.0 * Math.sqrt(p)
    const t = Math.acos(clamp(q / ((p * a2) / 2.0), -1.0, 1.0))
    solution[0] = a2 * Math.cos(t / 3.0) - b
    solution[1] = a2 * Math.cos((t + 2.0 * Math.PI) / 3.0) - b
    solution[2] = a2 * Math.cos((t + 4.0 * Math.PI) / 3.0) - b
  }
}

/**
 * 3次ベジエ曲線 x(t) から、指定の x に対応するパラメータ t ∈ [0, 1] を逆算する
 */
export function reverseBezierInterpolation(
  x0: number,
  x1: number,
  x2: number,
  x3: number,
  x: number
): number {
  const solution: [number, number, number] = [0.0, 0.0, 0.0]

  const a = x3 - 3.0 * (x2 - x1) - x0
  const b = 3.0 * (x2 - 2.0 * x1 + x0)
  const c = 3.0 * (x1 - x0)
  const d = x0 - x

  solveCubicEquation(solution, a, b, c, d)

  const EPSLN = 1e-8
  const lowerLimit = -EPSLN
  const upperLimit = 1.0 + EPSLN
  for (let i = 0; i < 3; i++) {
    let value = solution[i]
    if (value >= lowerLimit && value < 0.0) {
      value = 0.0
    } else if (value <= upperLimit && value > 1.0) {
      value = 1.0
    }
    if (value >= 0.0 && value <= 1.0) {
      return value
    }
  }

  return -1.0
}

/**
 * 1次元の3次ベジエ補間 y(t)
 */
export function evaluateCubicBezier1D(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  const it = 1.0 - t
  return (
    it * it * it * p0 +
    3.0 * it * it * t * p1 +
    3.0 * it * t * t * p2 +
    t * t * t * p3
  )
}

/**
 * ストローク上の正規化位置 tx ∈ [0.0, 1.0] に対する3次ベジエプロファイルの y 値を評価する
 */
export function evaluateBezierProfileY(
  controlPoints: BezierProfileControlPoints,
  tx: number
): number {
  const clampedTx = clamp(tx, 0.0, 1.0)
  const t = reverseBezierInterpolation(
    controlPoints[0][0],
    controlPoints[1][0],
    controlPoints[2][0],
    controlPoints[3][0],
    clampedTx
  )
  if (t >= 0.0) {
    return evaluateCubicBezier1D(
      controlPoints[0][1],
      controlPoints[1][1],
      controlPoints[2][1],
      controlPoints[3][1],
      t
    )
  }
  return controlPoints[0][1]
}
