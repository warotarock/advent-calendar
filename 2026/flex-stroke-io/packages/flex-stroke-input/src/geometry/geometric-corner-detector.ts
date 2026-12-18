import { clamp } from '../common/math'
import { computeCumulativeArcLengths } from './arc-length'
import { PointerRawPoint } from '../types'
import {
  angleDifferenceRad,
  computeLineIntersection,
  findIncomingLinearSegment,
  findOutgoingLinearSegment,
} from './linearity'
import {
  ArcFivePointAnalysisResult,
  ArcFivePointCornerOptions,
  DEFAULT_ARC_FIVE_POINT_LINEAR_TO_CORNER_RATIO,
  DEFAULT_ARC_FIVE_POINT_LOCAL_CENTROID_RADIUS,
  DEFAULT_ARC_FIVE_POINT_MAX_BEVEL_VERTICES,
  DEFAULT_ARC_FIVE_POINT_MAX_LINEAR_DEVIATION_DEG,
  DEFAULT_ARC_FIVE_POINT_PROTECT_FULL_ANGLE_DEG,
  DEFAULT_ARC_FIVE_POINT_PROTECT_START_ANGLE_DEG,
  DEFAULT_ARC_FIVE_POINT_SAMPLE_DISTANCE_SCALE,
  DEFAULT_ARC_FIVE_POINT_SHORT_SCALE_FACTOR,
  DEFAULT_MAX_INTERSECTION_OFFSET_SCALE,
  DEFAULT_MIN_CORNER_ANGLE_DEG,
  DEFAULT_MIN_LINEAR_FIT_LENGTH_SCALE,
  DEFAULT_MIN_TURN_ANGLE_FOR_ACCUMULATION_DEG,
  DetectedCorner,
  GeometricCornerCluster,
  MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE,
  StrokeSplitOptions,
} from './types'

const MIN_VECTOR_LENGTH_EPSILON = 1e-6
const MIN_CHORD_LENGTH_EPSILON = 1e-5
const MIN_CORE_LEG_DISTANCE_RATIO = 0.5
const MIN_OUTER_LEG_EVAL_RATIO = 0.35
const MAX_LOCAL_CENTROID_SAMPLE_RATIO = 0.25
const CENTROID_CENTER_WEIGHT = 0.5
const CENTROID_SIDE_WEIGHT = 0.25
const CLUSTER_BOUNDARY_MIN_WEIGHT_RATIO = 0.35
const BARRIER_MIN_PROTECTION_WEIGHT = 0.5
const FIVE_POINT_MIN_LINEAR_LENGTH_RATIO = 0.8
const FIVE_POINT_LINEAR_REACH_MULTIPLIER = 2.0
const MAX_CLUSTER_ARC_SPAN_RATIO = 1.5
const RAD_TO_DEG = 180 / Math.PI

interface Point2D {
  x: number
  y: number
}

interface FivePointVertexEvaluation {
  valid: boolean
  isLinear: boolean
  isBoundaryClamped: boolean
  centerAngleDeg: number
  signedTurnDeg: number
}

function smoothstep01(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) {
    return value >= edge1 ? 1.0 : 0.0
  }
  const t = clamp((value - edge0) / (edge1 - edge0), 0.0, 1.0)
  return t * t * (3.0 - 2.0 * t)
}

function samplePositionAtArcLength(
  points: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  targetS: number
): Point2D {
  const n = points.length
  if (n === 0) {
    return { x: 0, y: 0 }
  }
  if (n === 1 || targetS <= 0) {
    return { x: points[0].x, y: points[0].y }
  }
  const totalLen = arcLengths[n - 1]
  if (targetS >= totalLen) {
    return { x: points[n - 1].x, y: points[n - 1].y }
  }

  let low = 0
  let high = n - 1
  while (low + 1 < high) {
    const mid = (low + high) >> 1
    if (arcLengths[mid] <= targetS) {
      low = mid
    } else {
      high = mid
    }
  }

  const s0 = arcLengths[low]
  const s1 = arcLengths[low + 1]
  const segLen = s1 - s0
  if (segLen <= MIN_VECTOR_LENGTH_EPSILON) {
    return { x: points[low].x, y: points[low].y }
  }

  const t = (targetS - s0) / segLen
  return {
    x: points[low].x + (points[low + 1].x - points[low].x) * t,
    y: points[low].y + (points[low + 1].y - points[low].y) * t,
  }
}

function sampleWithLocalCentroid(
  points: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  totalLen: number,
  targetS: number,
  centroidRadius: number
): Point2D {
  const center = samplePositionAtArcLength(points, arcLengths, targetS)
  if (centroidRadius <= MIN_VECTOR_LENGTH_EPSILON) {
    return center
  }
  const prev = samplePositionAtArcLength(points, arcLengths, Math.max(0, targetS - centroidRadius))
  const next = samplePositionAtArcLength(
    points,
    arcLengths,
    Math.min(totalLen, targetS + centroidRadius)
  )
  return {
    x:
      prev.x * CENTROID_SIDE_WEIGHT +
      center.x * CENTROID_CENTER_WEIGHT +
      next.x * CENTROID_SIDE_WEIGHT,
    y:
      prev.y * CENTROID_SIDE_WEIGHT +
      center.y * CENTROID_CENTER_WEIGHT +
      next.y * CENTROID_SIDE_WEIGHT,
  }
}

function evaluateFivePointAtDistance(
  points: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  totalLen: number,
  index: number,
  sampleDistance: number,
  centroidRadius: number,
  maxLinearDeviationDeg: number,
  linearToCornerAngleRatio: number
): FivePointVertexEvaluation {
  const s0 = arcLengths[index]
  const minInnerDist = sampleDistance * MIN_CORE_LEG_DISTANCE_RATIO
  if (s0 < minInnerDist || totalLen - s0 < minInnerDist) {
    return {
      valid: false,
      isLinear: false,
      isBoundaryClamped: true,
      centerAngleDeg: 0,
      signedTurnDeg: 0,
    }
  }

  const sM1 = Math.max(0, s0 - sampleDistance)
  const sP1 = Math.min(totalLen, s0 + sampleDistance)
  const sM2 = Math.max(0, s0 - 2 * sampleDistance)
  const sP2 = Math.min(totalLen, s0 + 2 * sampleDistance)

  // 中心点 P0 は実測頂点座標を直接使うことで、直角等の頂点が内側へ丸められて角度が低下するのを防ぐ
  const p0: Point2D = { x: points[index].x, y: points[index].y }
  const pm1 = sampleWithLocalCentroid(points, arcLengths, totalLen, sM1, centroidRadius)
  const pp1 = sampleWithLocalCentroid(points, arcLengths, totalLen, sP1, centroidRadius)

  const vIn1x = p0.x - pm1.x
  const vIn1y = p0.y - pm1.y
  const vOut1x = pp1.x - p0.x
  const vOut1y = pp1.y - p0.y

  if (
    Math.hypot(vIn1x, vIn1y) <= MIN_VECTOR_LENGTH_EPSILON ||
    Math.hypot(vOut1x, vOut1y) <= MIN_VECTOR_LENGTH_EPSILON
  ) {
    return {
      valid: false,
      isLinear: false,
      isBoundaryClamped: s0 < 2 * sampleDistance || totalLen - s0 < 2 * sampleDistance,
      centerAngleDeg: 0,
      signedTurnDeg: 0,
    }
  }

  const angIn1 = Math.atan2(vIn1y, vIn1x)
  const angOut1 = Math.atan2(vOut1y, vOut1x)
  const signedTurnRad = angleDifferenceRad(angOut1, angIn1)
  const signedTurnDeg = signedTurnRad * RAD_TO_DEG
  const centerAngleDeg = Math.abs(signedTurnDeg)

  const minOuterLen = sampleDistance * MIN_OUTER_LEG_EVAL_RATIO
  let thetaInDeg = 0
  if (sM1 - sM2 >= minOuterLen) {
    const pm2 = sampleWithLocalCentroid(points, arcLengths, totalLen, sM2, centroidRadius)
    const vIn2x = pm1.x - pm2.x
    const vIn2y = pm1.y - pm2.y
    if (Math.hypot(vIn2x, vIn2y) > MIN_VECTOR_LENGTH_EPSILON) {
      thetaInDeg = Math.abs(angleDifferenceRad(angIn1, Math.atan2(vIn2y, vIn2x))) * RAD_TO_DEG
    }
  }

  let thetaOutDeg = 0
  if (sP2 - sP1 >= minOuterLen) {
    const pp2 = sampleWithLocalCentroid(points, arcLengths, totalLen, sP2, centroidRadius)
    const vOut2x = pp2.x - pp1.x
    const vOut2y = pp2.y - pp1.y
    if (Math.hypot(vOut2x, vOut2y) > MIN_VECTOR_LENGTH_EPSILON) {
      thetaOutDeg = Math.abs(angleDifferenceRad(Math.atan2(vOut2y, vOut2x), angOut1)) * RAD_TO_DEG
    }
  }

  const maxAllowedLegDeg = Math.min(
    maxLinearDeviationDeg,
    centerAngleDeg * linearToCornerAngleRatio
  )
  const isLinear = thetaInDeg <= maxAllowedLegDeg && thetaOutDeg <= maxAllowedLegDeg
  const isBoundaryClamped = s0 < 2 * sampleDistance || totalLen - s0 < 2 * sampleDistance

  return {
    valid: true,
    isLinear,
    isBoundaryClamped,
    centerAngleDeg,
    signedTurnDeg,
  }
}

function findChordPeakIndex(
  points: readonly PointerRawPoint[],
  startIndex: number,
  endIndex: number,
  centerAnglesDeg: readonly number[]
): { peakIndex: number; maxChordDistance: number } {
  if (startIndex >= endIndex) {
    return { peakIndex: startIndex, maxChordDistance: 0 }
  }

  const pStart = points[startIndex]
  const pEnd = points[endIndex]
  const dx = pEnd.x - pStart.x
  const dy = pEnd.y - pStart.y
  const chordLen = Math.hypot(dx, dy)

  if (chordLen <= MIN_CHORD_LENGTH_EPSILON) {
    let bestIdx = startIndex
    let bestScore = -1
    for (let k = startIndex; k <= endIndex; k++) {
      const dist = Math.hypot(points[k].x - pStart.x, points[k].y - pStart.y)
      const score = dist > MIN_CHORD_LENGTH_EPSILON ? dist : centerAnglesDeg[k]
      if (score > bestScore) {
        bestScore = score
        bestIdx = k
      }
    }
    return { peakIndex: bestIdx, maxChordDistance: Math.max(0, bestScore) }
  }

  let bestIdx = startIndex
  let maxPerpDist = -1
  for (let k = startIndex; k <= endIndex; k++) {
    const vx = points[k].x - pStart.x
    const vy = points[k].y - pStart.y
    const perpDist = Math.abs(dx * vy - dy * vx) / chordLen
    if (
      perpDist > maxPerpDist + MIN_VECTOR_LENGTH_EPSILON ||
      (Math.abs(perpDist - maxPerpDist) <= MIN_VECTOR_LENGTH_EPSILON &&
        centerAnglesDeg[k] > centerAnglesDeg[bestIdx])
    ) {
      maxPerpDist = perpDist
      bestIdx = k
    }
  }

  return { peakIndex: bestIdx, maxChordDistance: Math.max(0, maxPerpDist) }
}

function scanCornerClusters(
  points: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  centerAnglesDeg: readonly number[],
  signedTurnsDeg: readonly number[],
  protectionWeights: readonly number[],
  usedSampleDistances: readonly number[],
  angleThresholdDeg: number,
  splitThresholdDeg: number
): GeometricCornerCluster[] {
  const n = points.length
  const clusters: GeometricCornerCluster[] = []

  let i = 1
  while (i < n - 1) {
    if (centerAnglesDeg[i] < angleThresholdDeg) {
      i++
      continue
    }

    const start = i
    let end = i
    const startSign = Math.sign(signedTurnsDeg[i])
    let j = i + 1

    while (j < n - 1) {
      if (centerAnglesDeg[j] < angleThresholdDeg) {
        break
      }
      const nextSign = Math.sign(signedTurnsDeg[j])
      if (startSign !== 0 && nextSign !== 0 && nextSign !== startSign) {
        break
      }

      // 物理弧長が離れている隣接頂点（RDP後の辺両端の別角など）は同一クラスタに統合しない
      const stepDist = arcLengths[j] - arcLengths[end]
      const spanDist = arcLengths[j] - arcLengths[start]
      const localMaxDist = Math.max(usedSampleDistances[end], usedSampleDistances[j])
      if (stepDist > localMaxDist || spanDist > localMaxDist * MAX_CLUSTER_ARC_SPAN_RATIO) {
        break
      }

      end = j
      j++
    }

    const { peakIndex, maxChordDistance } = findChordPeakIndex(
      points,
      start,
      end,
      centerAnglesDeg
    )
    let peakTurnAngleDeg = 0
    let maxProtectionWeight = 0
    for (let k = start; k <= end; k++) {
      if (centerAnglesDeg[k] > peakTurnAngleDeg) {
        peakTurnAngleDeg = centerAnglesDeg[k]
      }
      if (protectionWeights[k] > maxProtectionWeight) {
        maxProtectionWeight = protectionWeights[k]
      }
    }

    clusters.push({
      startIndex: start,
      endIndex: end,
      peakIndex,
      maxChordDistance,
      peakTurnAngleDeg,
      maxProtectionWeight,
      isSplitCandidate: peakTurnAngleDeg >= splitThresholdDeg,
    })

    i = end + 1
  }

  return clusters
}

function computeDirectVertexTurnDeg(points: readonly PointerRawPoint[], idx: number): number {
  if (idx <= 0 || idx >= points.length - 1) {
    return 0
  }
  const dx1 = points[idx].x - points[idx - 1].x
  const dy1 = points[idx].y - points[idx - 1].y
  const dx2 = points[idx + 1].x - points[idx].x
  const dy2 = points[idx + 1].y - points[idx].y
  if (
    Math.hypot(dx1, dy1) <= MIN_VECTOR_LENGTH_EPSILON ||
    Math.hypot(dx2, dy2) <= MIN_VECTOR_LENGTH_EPSILON
  ) {
    return 0
  }
  return angleDifferenceRad(Math.atan2(dy2, dx2), Math.atan2(dy1, dx1)) * RAD_TO_DEG
}

function expandBevelClusterRange(
  points: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  cluster: GeometricCornerCluster,
  minAllowedIdx: number,
  maxAllowedIdx: number,
  maxHalfReach: number,
  minTurnAccumDeg: number
): { fitStart: number; fitEnd: number } {
  let fitStart = Math.max(minAllowedIdx, Math.min(cluster.peakIndex, cluster.startIndex))
  let fitEnd = Math.min(maxAllowedIdx, Math.max(cluster.peakIndex, cluster.endIndex))
  const peakS = arcLengths[cluster.peakIndex]
  const peakTurn = computeDirectVertexTurnDeg(points, cluster.peakIndex)
  const refSign = Math.sign(peakTurn)

  while (
    fitStart > minAllowedIdx &&
    fitEnd - fitStart + 1 < DEFAULT_ARC_FIVE_POINT_MAX_BEVEL_VERTICES
  ) {
    const candidateIdx = fitStart - 1
    if (peakS - arcLengths[candidateIdx] > maxHalfReach) {
      break
    }
    if (arcLengths[fitStart] - arcLengths[candidateIdx] > maxHalfReach) {
      break
    }
    const prevTurn = computeDirectVertexTurnDeg(points, candidateIdx)
    if (
      Math.abs(prevTurn) >= minTurnAccumDeg &&
      (refSign === 0 || Math.sign(prevTurn) === refSign)
    ) {
      fitStart = candidateIdx
    } else {
      break
    }
  }

  while (
    fitEnd < maxAllowedIdx &&
    fitEnd - fitStart + 1 < DEFAULT_ARC_FIVE_POINT_MAX_BEVEL_VERTICES
  ) {
    const candidateIdx = fitEnd + 1
    if (arcLengths[candidateIdx] - peakS > maxHalfReach) {
      break
    }
    if (arcLengths[candidateIdx] - arcLengths[fitEnd] > maxHalfReach) {
      break
    }
    const nextTurn = computeDirectVertexTurnDeg(points, candidateIdx)
    if (
      Math.abs(nextTurn) >= minTurnAccumDeg &&
      (refSign === 0 || Math.sign(nextTurn) === refSign)
    ) {
      fitEnd = candidateIdx
    } else {
      break
    }
  }

  return { fitStart, fitEnd }
}

function findEnclosingProtectionCluster(
  protectionClusters: readonly GeometricCornerCluster[],
  peakIndex: number
): GeometricCornerCluster | undefined {
  for (const prot of protectionClusters) {
    if (peakIndex >= prot.startIndex && peakIndex <= prot.endIndex) {
      return prot
    }
  }
  return undefined
}

function buildSplitCornersFromClusters(
  points: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  splitClusters: readonly GeometricCornerCluster[],
  protectionClusters: readonly GeometricCornerCluster[],
  usedSampleDistances: readonly number[],
  signedTurnsDeg: readonly number[],
  baseScale: number,
  options?: StrokeSplitOptions
): DetectedCorner[] {
  const minAngleDeg = options?.minCornerAngleDeg ?? DEFAULT_MIN_CORNER_ANGLE_DEG
  const minTurnAccumDeg =
    options?.minTurnAngleForAccumulationDeg ?? DEFAULT_MIN_TURN_ANGLE_FOR_ACCUMULATION_DEG
  const enableIntersectionFitting = options?.arcFivePoint?.enableIntersectionFitting ?? true
  const maxOffsetDist =
    (options?.maxIntersectionOffsetScale ?? DEFAULT_MAX_INTERSECTION_OFFSET_SCALE) * baseScale
  const defaultMinLinearScale =
    options?.minLinearFitLengthScale ?? DEFAULT_MIN_LINEAR_FIT_LENGTH_SCALE

  const corners: DetectedCorner[] = []
  let prevCornerEnd = 0

  for (let cIdx = 0; cIdx < splitClusters.length; cIdx++) {
    const cluster = splitClusters[cIdx]
    const peakIdx = cluster.peakIndex
    if (peakIdx <= prevCornerEnd || peakIdx >= points.length - 1) {
      continue
    }

    const effectiveD = usedSampleDistances[peakIdx]
    const linearReach = effectiveD * FIVE_POINT_LINEAR_REACH_MULTIPLIER
    const effectiveMinLinearScale = Math.min(
      defaultMinLinearScale,
      (effectiveD * FIVE_POINT_MIN_LINEAR_LENGTH_RATIO) / Math.max(baseScale, MIN_VECTOR_LENGTH_EPSILON)
    )

    const directTurnDeg = computeDirectVertexTurnDeg(points, peakIdx)
    const turnAngleDeg =
      Math.abs(signedTurnsDeg[peakIdx]) > MIN_VECTOR_LENGTH_EPSILON
        ? signedTurnsDeg[peakIdx]
        : directTurnDeg

    const buildReachOptions = (reachPx: number): StrokeSplitOptions => ({
      ...options,
      minLinearFitLengthScale: effectiveMinLinearScale,
      targetLinearFitLengthScale:
        Math.max(effectiveD, reachPx) / Math.max(baseScale, MIN_VECTOR_LENGTH_EPSILON),
    })

    const isSingleSharpVertex = Math.abs(directTurnDeg) >= minAngleDeg

    if (isSingleSharpVertex) {
      const reachOpts = buildReachOptions(linearReach)
      const incomingLine = findIncomingLinearSegment(points, peakIdx, baseScale, reachOpts)
      const outgoingLine = findOutgoingLinearSegment(points, peakIdx, baseScale, reachOpts)
      corners.push({
        cornerType: 'single-vertex',
        startIndex: peakIdx,
        endIndex: peakIdx,
        incomingLine,
        outgoingLine,
        turnAngleDeg: directTurnDeg,
        isIntersectionFitted: false,
        cornerPoint: { ...points[peakIdx] },
      })
      prevCornerEnd = peakIdx
      continue
    }

    const nextCluster = splitClusters[cIdx + 1]
    const enclosingProtection = findEnclosingProtectionCluster(protectionClusters, peakIdx)
    const minAllowedIdx = Math.max(
      prevCornerEnd + 1,
      enclosingProtection ? enclosingProtection.startIndex : 1
    )
    const maxAllowedIdx = Math.min(
      nextCluster ? nextCluster.startIndex - 1 : points.length - 2,
      enclosingProtection ? enclosingProtection.endIndex : points.length - 2
    )

    const { fitStart, fitEnd } = expandBevelClusterRange(
      points,
      arcLengths,
      cluster,
      minAllowedIdx,
      maxAllowedIdx,
      effectiveD,
      minTurnAccumDeg
    )

    const peakS = arcLengths[peakIdx]
    const incomingReach = Math.max(effectiveD, linearReach - (peakS - arcLengths[fitStart]))
    const outgoingReach = Math.max(effectiveD, linearReach - (arcLengths[fitEnd] - peakS))
    const incomingLine = findIncomingLinearSegment(
      points,
      fitStart,
      baseScale,
      buildReachOptions(incomingReach)
    )
    const outgoingLine = findOutgoingLinearSegment(
      points,
      fitEnd,
      baseScale,
      buildReachOptions(outgoingReach)
    )

    let sumX = 0
    let sumY = 0
    let maxPressure = 0
    for (let k = fitStart; k <= fitEnd; k++) {
      sumX += points[k].x
      sumY += points[k].y
      if (points[k].pressure > maxPressure) {
        maxPressure = points[k].pressure
      }
    }
    const clusterCount = fitEnd - fitStart + 1
    const centerX = sumX / clusterCount
    const centerY = sumY / clusterCount

    let cornerX = points[peakIdx].x
    let cornerY = points[peakIdx].y
    let isFitted = false

    if (enableIntersectionFitting && incomingLine.isReliable && outgoingLine.isReliable) {
      const intersection = computeLineIntersection(
        incomingLine.origin[0],
        incomingLine.origin[1],
        incomingLine.direction[0],
        incomingLine.direction[1],
        outgoingLine.origin[0],
        outgoingLine.origin[1],
        outgoingLine.direction[0],
        outgoingLine.direction[1]
      )
      if (intersection) {
        const [ix, iy] = intersection
        if (Math.hypot(ix - centerX, iy - centerY) <= maxOffsetDist) {
          cornerX = ix
          cornerY = iy
          isFitted = true
        }
      }
    }

    const peakPt = points[peakIdx]
    corners.push({
      cornerType: 'multi-vertex',
      startIndex: fitStart,
      endIndex: fitEnd,
      incomingLine,
      outgoingLine,
      turnAngleDeg,
      isIntersectionFitted: isFitted,
      cornerPoint: {
        x: cornerX,
        y: cornerY,
        pressure: maxPressure > 0 ? maxPressure : peakPt.pressure,
        timestamp: peakPt.timestamp,
        tiltX: peakPt.tiltX,
        tiltY: peakPt.tiltY,
        pointerType: peakPt.pointerType,
      },
    })
    prevCornerEnd = fitEnd
  }

  return corners
}

/**
 * 距離ベースの 5 点幾何モデル（中心角＋前後直線性）を用いて、
 * スムージング保護範囲と分割用角を共通基盤から解析する。
 */
export function analyzeGeometricCorners(
  points: readonly PointerRawPoint[],
  baseScale: number,
  options?: StrokeSplitOptions & {
    protectStartAngleDeg?: number
    protectFullAngleDeg?: number
  }
): ArcFivePointAnalysisResult {
  const n = points.length
  const arcOpts: ArcFivePointCornerOptions | undefined = options?.arcFivePoint
  const sampleDistance = Math.max(
    MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE,
    arcOpts?.sampleDistance ??
      baseScale * (arcOpts?.sampleDistanceScale ?? DEFAULT_ARC_FIVE_POINT_SAMPLE_DISTANCE_SCALE)
  )

  if (n < 3) {
    return {
      protectionWeights: new Array<number>(n).fill(1.0),
      barrierIndices: [],
      protectionClusters: [],
      splitClusters: [],
      corners: [],
      sampleDistance,
    }
  }

  const arcLengths = computeCumulativeArcLengths(points)
  const totalLen = arcLengths[n - 1]
  if (totalLen <= MIN_VECTOR_LENGTH_EPSILON) {
    return {
      protectionWeights: new Array<number>(n).fill(1.0),
      barrierIndices: [],
      protectionClusters: [],
      splitClusters: [],
      corners: [],
      sampleDistance,
    }
  }

  const minCornerAngleDeg = options?.minCornerAngleDeg ?? DEFAULT_MIN_CORNER_ANGLE_DEG
  const protectStartAngleDeg = Math.max(
    0,
    options?.protectStartAngleDeg ??
      arcOpts?.protectStartAngleDeg ??
      DEFAULT_ARC_FIVE_POINT_PROTECT_START_ANGLE_DEG
  )
  const rawProtectFullDeg =
    options?.protectFullAngleDeg ??
    arcOpts?.protectFullAngleDeg ??
    DEFAULT_ARC_FIVE_POINT_PROTECT_FULL_ANGLE_DEG
  // 保護完全固定閾値は必ず分割閾値以下になるよう連動制限する
  const protectFullAngleDeg = Math.max(
    protectStartAngleDeg,
    Math.min(rawProtectFullDeg, minCornerAngleDeg)
  )

  const centroidRadius = clamp(
    arcOpts?.localCentroidRadius ?? DEFAULT_ARC_FIVE_POINT_LOCAL_CENTROID_RADIUS,
    0,
    sampleDistance * MAX_LOCAL_CENTROID_SAMPLE_RATIO
  )
  const maxLinearDeviationDeg = Math.max(
    1.0,
    arcOpts?.maxLinearDeviationDeg ?? DEFAULT_ARC_FIVE_POINT_MAX_LINEAR_DEVIATION_DEG
  )
  const linearToCornerAngleRatio = clamp(
    arcOpts?.linearToCornerAngleRatio ?? DEFAULT_ARC_FIVE_POINT_LINEAR_TO_CORNER_RATIO,
    0.05,
    1.0
  )
  const enableShortScaleFallback = arcOpts?.enableShortScaleFallback ?? true
  const shortScaleFactor = clamp(
    arcOpts?.shortScaleFactor ?? DEFAULT_ARC_FIVE_POINT_SHORT_SCALE_FACTOR,
    0.2,
    0.9
  )
  const shortSampleDistance = Math.max(
    MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE,
    sampleDistance * shortScaleFactor
  )
  const canUseShortScale = enableShortScaleFallback && shortSampleDistance < sampleDistance * 0.95

  const centerAnglesDeg = new Array<number>(n).fill(0)
  const signedTurnsDeg = new Array<number>(n).fill(0)
  const protectionWeights = new Array<number>(n).fill(0)
  const usedSampleDistances = new Array<number>(n).fill(sampleDistance)

  for (let i = 1; i < n - 1; i++) {
    const primary = evaluateFivePointAtDistance(
      points,
      arcLengths,
      totalLen,
      i,
      sampleDistance,
      centroidRadius,
      maxLinearDeviationDeg,
      linearToCornerAngleRatio
    )

    let chosen = primary
    let usedDist = sampleDistance
    if (canUseShortScale && (!primary.valid || !primary.isLinear || primary.isBoundaryClamped)) {
      const secondary = evaluateFivePointAtDistance(
        points,
        arcLengths,
        totalLen,
        i,
        shortSampleDistance,
        Math.min(centroidRadius, shortSampleDistance * MAX_LOCAL_CENTROID_SAMPLE_RATIO),
        maxLinearDeviationDeg,
        linearToCornerAngleRatio
      )
      if (secondary.valid && secondary.isLinear) {
        if (!primary.valid || !primary.isLinear || secondary.centerAngleDeg > primary.centerAngleDeg) {
          chosen = secondary
          usedDist = shortSampleDistance
        }
      }
    }

    if (chosen.valid && chosen.isLinear && chosen.centerAngleDeg >= protectStartAngleDeg) {
      centerAnglesDeg[i] = chosen.centerAngleDeg
      signedTurnsDeg[i] = chosen.signedTurnDeg
      usedSampleDistances[i] = usedDist
      protectionWeights[i] = smoothstep01(
        protectStartAngleDeg,
        protectFullAngleDeg,
        chosen.centerAngleDeg
      )
    }
  }

  const protectionClusters = scanCornerClusters(
    points,
    arcLengths,
    centerAnglesDeg,
    signedTurnsDeg,
    protectionWeights,
    usedSampleDistances,
    protectStartAngleDeg,
    minCornerAngleDeg
  )

  const barrierIndices: number[] = []
  for (const cluster of protectionClusters) {
    const baseProtect = cluster.maxProtectionWeight
    const span = Math.max(1, cluster.endIndex - cluster.startIndex)
    for (let k = cluster.startIndex; k <= cluster.endIndex; k++) {
      const distNorm = Math.abs(k - cluster.peakIndex) / span
      const profileWeight =
        baseProtect *
        (CLUSTER_BOUNDARY_MIN_WEIGHT_RATIO +
          (1.0 - CLUSTER_BOUNDARY_MIN_WEIGHT_RATIO) * Math.max(0, 1.0 - distNorm))
      if (profileWeight > protectionWeights[k]) {
        protectionWeights[k] = profileWeight
      }
    }
    protectionWeights[cluster.peakIndex] = baseProtect
    if (baseProtect >= BARRIER_MIN_PROTECTION_WEIGHT || cluster.isSplitCandidate) {
      barrierIndices.push(cluster.peakIndex)
    }
  }

  const splitClusters = scanCornerClusters(
    points,
    arcLengths,
    centerAnglesDeg,
    signedTurnsDeg,
    protectionWeights,
    usedSampleDistances,
    minCornerAngleDeg,
    minCornerAngleDeg
  )

  const corners = buildSplitCornersFromClusters(
    points,
    arcLengths,
    splitClusters,
    protectionClusters,
    usedSampleDistances,
    signedTurnsDeg,
    baseScale,
    options
  )

  return {
    protectionWeights,
    barrierIndices,
    protectionClusters,
    splitClusters,
    corners,
    sampleDistance,
  }
}

/**
 * arc-five-point 方式を用いて分割対象の角を検出する
 */
export function detectCornersArcFivePoint(
  points: readonly PointerRawPoint[],
  baseScale: number,
  options?: StrokeSplitOptions
): DetectedCorner[] {
  return analyzeGeometricCorners(points, baseScale, options).corners
}
