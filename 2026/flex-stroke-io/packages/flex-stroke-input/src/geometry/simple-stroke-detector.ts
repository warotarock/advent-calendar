import { PointerRawPoint } from '../types'
import { clamp } from '../common/math'
import { SimpleStrokeDetectionOptions, SimpleStrokeDetectionResult } from './types'

export const DEFAULT_MIN_SEGMENT_LENGTH = 1.5
export const DEFAULT_CORNER_ANGLE_THRESHOLD_DEG = 60.0
export const DEFAULT_MAX_CHAMFER_SEGMENT_LENGTH = 15.0
export const DEFAULT_STRAIGHT_ANGLE_THRESHOLD_DEG = 30.0
export const DEFAULT_MAX_ARC_TOTAL_TURN_DEG = 270.0
export const DEFAULT_MIN_DIRECTION_CONSISTENCY = 0.72
export const DEFAULT_MAX_CURVATURE_VARIATION = 1.35

function normalizeAngleRad(angle: number): number {
  let a = angle
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * 幾何判定用に極小距離の重複点を間引いた点列を作成する
 */
function filterDegeneratePoints(
  points: readonly PointerRawPoint[],
  minSegmentLength = DEFAULT_MIN_SEGMENT_LENGTH
): PointerRawPoint[] {
  if (points.length === 0) return []
  const result: PointerRawPoint[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const prev = result[result.length - 1]
    const curr = points[i]
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= minSegmentLength) {
      result.push(curr)
    }
  }
  return result
}

function orientation(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
}

function onSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  px: number,
  py: number
): boolean {
  return (
    px >= Math.min(ax, bx) - 1e-6 &&
    px <= Math.max(ax, bx) + 1e-6 &&
    py >= Math.min(ay, by) - 1e-6 &&
    py <= Math.max(ay, by) + 1e-6
  )
}

function segmentsIntersect(
  a: PointerRawPoint,
  b: PointerRawPoint,
  c: PointerRawPoint,
  d: PointerRawPoint
): boolean {
  // AABBによる事前枝刈り
  if (
    Math.max(a.x, b.x) < Math.min(c.x, d.x) ||
    Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) ||
    Math.max(c.y, d.y) < Math.min(a.y, b.y)
  ) {
    return false
  }

  const o1 = orientation(a.x, a.y, b.x, b.y, c.x, c.y)
  const o2 = orientation(a.x, a.y, b.x, b.y, d.x, d.y)
  const o3 = orientation(c.x, c.y, d.x, d.y, a.x, a.y)
  const o4 = orientation(c.x, c.y, d.x, d.y, b.x, b.y)

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true
  }

  if (Math.abs(o1) < 1e-6 && onSegment(a.x, a.y, b.x, b.y, c.x, c.y)) return true
  if (Math.abs(o2) < 1e-6 && onSegment(a.x, a.y, b.x, b.y, d.x, d.y)) return true
  if (Math.abs(o3) < 1e-6 && onSegment(c.x, c.y, d.x, d.y, a.x, a.y)) return true
  if (Math.abs(o4) < 1e-6 && onSegment(c.x, c.y, d.x, d.y, b.x, b.y)) return true

  return false
}

/**
 * ストロークが自己交差しているかを判定する
 */
function hasSelfIntersection(cleanPoints: readonly PointerRawPoint[]): boolean {
  const n = cleanPoints.length
  if (n < 4) return false

  for (let i = 0; i < n - 3; i++) {
    const a = cleanPoints[i]
    const b = cleanPoints[i + 1]
    for (let j = i + 2; j < n - 1; j++) {
      if (segmentsIntersect(a, b, cleanPoints[j], cleanPoints[j + 1])) {
        return true
      }
    }
  }
  return false
}

/**
 * ストローク内に鋭角・直角などの急な角が存在するかを判定する
 */
function hasSharpCorner(
  cleanPoints: readonly PointerRawPoint[],
  cornerAngleThresholdDeg: number,
  maxChamferSegmentLength: number
): boolean {
  const n = cleanPoints.length
  if (n < 3) return false

  const thresholdRad = (cornerAngleThresholdDeg * Math.PI) / 180
  const segAngles: number[] = new Array(n - 1)
  const segLengths: number[] = new Array(n - 1)

  for (let i = 0; i < n - 1; i++) {
    const dx = cleanPoints[i + 1].x - cleanPoints[i].x
    const dy = cleanPoints[i + 1].y - cleanPoints[i].y
    segAngles[i] = Math.atan2(dy, dx)
    segLengths[i] = Math.hypot(dx, dy)
  }

  for (let k = 1; k < n - 1; k++) {
    const turn = Math.abs(normalizeAngleRad(segAngles[k] - segAngles[k - 1]))
    if (turn >= thresholdRad) {
      return true
    }

    // 2頂点にまたがる面取り角もチェック（短い距離で連続して急旋回していないか）
    if (k < n - 2 && segLengths[k] < maxChamferSegmentLength) {
      const turnNext = normalizeAngleRad(segAngles[k + 1] - segAngles[k])
      const turnCurr = normalizeAngleRad(segAngles[k] - segAngles[k - 1])
      if (turnCurr * turnNext > 0 && Math.abs(turnCurr + turnNext) >= thresholdRad) {
        return true
      }
    }
  }

  return false
}

/**
 * ストロークが直線または一定の割合で曲がる滑らかな円弧状であるかを判定する
 */
function isSmoothArcOrLine(
  cleanPoints: readonly PointerRawPoint[],
  straightAngleThresholdDeg: number,
  maxArcTotalTurnDeg: number,
  minDirectionConsistency: number,
  maxCurvatureVariation: number
): boolean {
  const n = cleanPoints.length
  if (n < 3) return true

  const segAngles: number[] = new Array(n - 1)
  const segLengths: number[] = new Array(n - 1)
  for (let i = 0; i < n - 1; i++) {
    const dx = cleanPoints[i + 1].x - cleanPoints[i].x
    const dy = cleanPoints[i + 1].y - cleanPoints[i].y
    segAngles[i] = Math.atan2(dy, dx)
    segLengths[i] = Math.hypot(dx, dy)
  }

  let sumAbsTurn = 0
  let sumSignedTurn = 0
  const curvatures: number[] = []

  for (let k = 1; k < n - 1; k++) {
    const turn = normalizeAngleRad(segAngles[k] - segAngles[k - 1])
    sumAbsTurn += Math.abs(turn)
    sumSignedTurn += turn
    const avgLen = (segLengths[k - 1] + segLengths[k]) * 0.5
    if (avgLen > 1e-4) {
      curvatures.push(turn / avgLen)
    }
  }

  // 総旋回角が小さい（ほぼ直線）の場合は無条件で滑らかな単純線とみなす
  const straightThresholdRad = (straightAngleThresholdDeg * Math.PI) / 180
  if (sumAbsTurn <= straightThresholdRad) {
    return true
  }

  // 上限角度を超える渦巻き・大回りループは単純線とみなさない
  const maxTotalTurnRad = (maxArcTotalTurnDeg * Math.PI) / 180
  if (sumAbsTurn > maxTotalTurnRad) {
    return false
  }

  // 旋回方向の一貫性（S字蛇行やジグザグの排除）
  // 綺麗な円弧であれば |sumSignedTurn| / sumAbsTurn は 1.0 に近くなる
  const directionConsistency = Math.abs(sumSignedTurn) / sumAbsTurn
  if (directionConsistency < minDirectionConsistency) {
    return false
  }

  // 曲率の変化が一定範囲内に収まっているか（局所的に極端な曲がりの集中がないか）
  if (curvatures.length >= 3) {
    const absCurvatures = curvatures.map(Math.abs)
    const meanCurvature =
      absCurvatures.reduce((acc, c) => acc + c, 0) / absCurvatures.length
    if (meanCurvature > 1e-4) {
      const variance =
        absCurvatures.reduce((acc, c) => acc + (c - meanCurvature) ** 2, 0) /
        absCurvatures.length
      const stdDev = Math.sqrt(variance)
      const cv = stdDev / meanCurvature
      // 曲率の変動係数が極端に大きい（一部だけ急激に折れ曲がり他が直線など）場合は除外
      if (cv > maxCurvatureVariation) {
        return false
      }
    }
  }

  return true
}

/**
 * ストロークが幾何的に単純で滑らかな線（直線または一定曲率の円弧など）であるかを各基準ごとに評価する。
 * 主に追加の曲線補正や清書的ポストプロセスを適用するかの判断基準として使用する。
 *
 * @param points 入力点列
 * @param options 判定基準の有効/無効および閾値オプション
 */
export function evaluateSimpleStroke(
  points: readonly PointerRawPoint[],
  options?: SimpleStrokeDetectionOptions
): SimpleStrokeDetectionResult {
  const checkCurvature = options?.checkCurvature ?? true
  const checkNoCorners = options?.checkNoCorners ?? true
  const checkNoSelfIntersection = options?.checkNoSelfIntersection ?? true
  const minSegmentLength = Math.max(
    0.1,
    options?.minSegmentLength ?? DEFAULT_MIN_SEGMENT_LENGTH
  )
  const cornerAngleThresholdDeg =
    options?.cornerAngleThresholdDeg ?? DEFAULT_CORNER_ANGLE_THRESHOLD_DEG
  const maxChamferSegmentLength = Math.max(
    0,
    options?.maxChamferSegmentLength ?? DEFAULT_MAX_CHAMFER_SEGMENT_LENGTH
  )
  const straightAngleThresholdDeg =
    options?.straightAngleThresholdDeg ?? DEFAULT_STRAIGHT_ANGLE_THRESHOLD_DEG
  const maxArcTotalTurnDeg =
    options?.maxArcTotalTurnDeg ?? DEFAULT_MAX_ARC_TOTAL_TURN_DEG
  const minDirectionConsistency = clamp(
    options?.minDirectionConsistency ?? DEFAULT_MIN_DIRECTION_CONSISTENCY,
    0,
    1
  )
  const maxCurvatureVariation = Math.max(
    0.1,
    options?.maxCurvatureVariation ?? DEFAULT_MAX_CURVATURE_VARIATION
  )

  const cleanPoints = filterDegeneratePoints(points, minSegmentLength)

  const passedNoSelfIntersection = checkNoSelfIntersection
    ? !hasSelfIntersection(cleanPoints)
    : true

  const passedNoCorners = checkNoCorners
    ? !hasSharpCorner(cleanPoints, cornerAngleThresholdDeg, maxChamferSegmentLength)
    : true

  const passedCurvature = checkCurvature
    ? isSmoothArcOrLine(
        cleanPoints,
        straightAngleThresholdDeg,
        maxArcTotalTurnDeg,
        minDirectionConsistency,
        maxCurvatureVariation
      )
    : true

  return {
    isSimple: passedCurvature && passedNoCorners && passedNoSelfIntersection,
    passedCurvature,
    passedNoCorners,
    passedNoSelfIntersection,
  }
}

/**
 * ストロークが幾何的に単純で滑らかな線であるかを真偽値で返す
 */
export function isSimpleStroke(
  points: readonly PointerRawPoint[],
  options?: SimpleStrokeDetectionOptions
): boolean {
  return evaluateSimpleStroke(points, options).isSimple
}
