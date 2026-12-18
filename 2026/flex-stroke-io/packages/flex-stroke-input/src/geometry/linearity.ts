import { PointerRawPoint } from '../types'
import {
  DEFAULT_MAX_ANGULAR_DEVIATION_DEG,
  DEFAULT_MAX_PERPENDICULAR_DEVIATION_SCALE,
  DEFAULT_MIN_LINEAR_FIT_LENGTH_SCALE,
  DEFAULT_TARGET_LINEAR_FIT_LENGTH_SCALE,
  DetectedLinearSegment,
  StrokeSplitOptions,
} from './types'

/**
 * 2つの角度（ラジアン）の最短差分角 [-π, π] を返す
 */
export function angleDifferenceRad(target: number, source: number): number {
  let diff = target - source
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return diff
}

/**
 * 2直線の交点を計算する
 * L1: A + t * v1
 * L2: B + s * v2
 */
export function computeLineIntersection(
  ax: number,
  ay: number,
  v1x: number,
  v1y: number,
  bx: number,
  by: number,
  v2x: number,
  v2y: number
): [number, number] | null {
  const det = v1x * v2y - v1y * v2x
  if (Math.abs(det) < 1e-5) {
    return null // 平行または同一直線
  }

  const dx = bx - ax
  const dy = by - ay

  const t = (dx * v2y - dy * v2x) / det
  return [ax + t * v1x, ay + t * v1y]
}

/**
 * 点列の指定区間における直線性を評価する
 *
 * @param points 点列
 * @param startIndex 区間開始インデックス
 * @param endIndex 区間終了インデックス
 * @param baseScale 基準スケール（ピクセル）
 * @param options オプション
 */
export function evaluateLinearSegment(
  points: readonly PointerRawPoint[],
  startIndex: number,
  endIndex: number,
  baseScale: number,
  options?: StrokeSplitOptions
): DetectedLinearSegment {
  const pStart = points[startIndex]
  const pEnd = points[endIndex]

  const maxPerpScale =
    options?.maxPerpendicularDeviationScale ?? DEFAULT_MAX_PERPENDICULAR_DEVIATION_SCALE
  const maxAngleDeg = options?.maxAngularDeviationDeg ?? DEFAULT_MAX_ANGULAR_DEVIATION_DEG
  const minLengthScale =
    options?.minLinearFitLengthScale ?? DEFAULT_MIN_LINEAR_FIT_LENGTH_SCALE

  const maxPerpThreshold = maxPerpScale * baseScale
  const minLengthThreshold = minLengthScale * baseScale

  // 区間の累積長を計算
  let totalLength = 0
  for (let i = startIndex; i < endIndex; i++) {
    const dx = points[i + 1].x - points[i].x
    const dy = points[i + 1].y - points[i].y
    totalLength += Math.hypot(dx, dy)
  }

  const directDx = pEnd.x - pStart.x
  const directDy = pEnd.y - pStart.y
  const directDist = Math.hypot(directDx, directDy)

  if (directDist < 1e-6) {
    return {
      startIndex,
      endIndex,
      origin: [pStart.x, pStart.y],
      direction: [1, 0],
      length: totalLength,
      maxPerpendicularDeviation: 0,
      maxAngularDeviationDeg: 0,
      isReliable: false,
    }
  }

  const dirX = directDx / directDist
  const dirY = directDy / directDist
  const overallAngle = Math.atan2(dirY, dirX)

  // 1. 各中間点の最大直交偏差
  let maxPerpDev = 0
  for (let i = startIndex + 1; i < endIndex; i++) {
    const pt = points[i]
    // 始点基準のベクトルと単位方向ベクトルの外積
    const vx = pt.x - pStart.x
    const vy = pt.y - pStart.y
    const perpDist = Math.abs(vx * dirY - vy * dirX)
    if (perpDist > maxPerpDev) {
      maxPerpDev = perpDist
    }
  }

  // 2. 各セグメントの最大角度偏差
  let maxAngleDevRad = 0
  for (let i = startIndex; i < endIndex; i++) {
    const segDx = points[i + 1].x - points[i].x
    const segDy = points[i + 1].y - points[i].y
    const segDist = Math.hypot(segDx, segDy)
    if (segDist > 1e-6) {
      const segAngle = Math.atan2(segDy, segDx)
      const diff = Math.abs(angleDifferenceRad(segAngle, overallAngle))
      if (diff > maxAngleDevRad) {
        maxAngleDevRad = diff
      }
    }
  }

  const maxAngleDevDeg = (maxAngleDevRad * 180) / Math.PI
  const isReliable =
    totalLength >= minLengthThreshold &&
    maxPerpDev <= maxPerpThreshold &&
    maxAngleDevDeg <= maxAngleDeg

  return {
    startIndex,
    endIndex,
    origin: [pStart.x, pStart.y],
    direction: [dirX, dirY],
    length: totalLength,
    maxPerpendicularDeviation: maxPerpDev,
    maxAngularDeviationDeg: maxAngleDevDeg,
    isReliable,
  }
}

/**
 * 角の開始点から手前に向かって適応的に直線区間を探索する
 */
export function findIncomingLinearSegment(
  points: readonly PointerRawPoint[],
  cornerStartIndex: number,
  baseScale: number,
  options?: StrokeSplitOptions
): DetectedLinearSegment {
  if (cornerStartIndex <= 0) {
    return evaluateLinearSegment(points, 0, 0, baseScale, options)
  }

  const targetLength =
    (options?.targetLinearFitLengthScale ?? DEFAULT_TARGET_LINEAR_FIT_LENGTH_SCALE) *
    baseScale
  const maxPerpScale =
    options?.maxPerpendicularDeviationScale ?? DEFAULT_MAX_PERPENDICULAR_DEVIATION_SCALE
  const maxAngleDeg = options?.maxAngularDeviationDeg ?? DEFAULT_MAX_ANGULAR_DEVIATION_DEG
  const maxPerpThreshold = maxPerpScale * baseScale

  let bestIndex = cornerStartIndex - 1
  let accumulatedDist = 0

  for (let i = cornerStartIndex - 1; i >= 0; i--) {
    const segLen = Math.hypot(
      points[i + 1].x - points[i].x,
      points[i + 1].y - points[i].y
    )
    accumulatedDist += segLen

    const evalResult = evaluateLinearSegment(
      points,
      i,
      cornerStartIndex,
      baseScale,
      options
    )

    if (
      evalResult.maxPerpendicularDeviation > maxPerpThreshold ||
      evalResult.maxAngularDeviationDeg > maxAngleDeg
    ) {
      // 直線性が破綻した場合は前回のインデックスで確定
      break
    }

    bestIndex = i

    if (accumulatedDist >= targetLength) {
      break
    }
  }

  return evaluateLinearSegment(
    points,
    bestIndex,
    cornerStartIndex,
    baseScale,
    options
  )
}

/**
 * 角の終了点から前方に向かって適応的に直線区間を探索する
 */
export function findOutgoingLinearSegment(
  points: readonly PointerRawPoint[],
  cornerEndIndex: number,
  baseScale: number,
  options?: StrokeSplitOptions
): DetectedLinearSegment {
  const lastIndex = points.length - 1
  if (cornerEndIndex >= lastIndex) {
    return evaluateLinearSegment(points, lastIndex, lastIndex, baseScale, options)
  }

  const targetLength =
    (options?.targetLinearFitLengthScale ?? DEFAULT_TARGET_LINEAR_FIT_LENGTH_SCALE) *
    baseScale
  const maxPerpScale =
    options?.maxPerpendicularDeviationScale ?? DEFAULT_MAX_PERPENDICULAR_DEVIATION_SCALE
  const maxAngleDeg = options?.maxAngularDeviationDeg ?? DEFAULT_MAX_ANGULAR_DEVIATION_DEG
  const maxPerpThreshold = maxPerpScale * baseScale

  let bestIndex = cornerEndIndex + 1
  let accumulatedDist = 0

  for (let i = cornerEndIndex + 1; i <= lastIndex; i++) {
    const segLen = Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    )
    accumulatedDist += segLen

    const evalResult = evaluateLinearSegment(
      points,
      cornerEndIndex,
      i,
      baseScale,
      options
    )

    if (
      evalResult.maxPerpendicularDeviation > maxPerpThreshold ||
      evalResult.maxAngularDeviationDeg > maxAngleDeg
    ) {
      // 直線性が破綻した場合は前回のインデックスで確定
      break
    }

    bestIndex = i

    if (accumulatedDist >= targetLength) {
      break
    }
  }

  return evaluateLinearSegment(
    points,
    cornerEndIndex,
    bestIndex,
    baseScale,
    options
  )
}
