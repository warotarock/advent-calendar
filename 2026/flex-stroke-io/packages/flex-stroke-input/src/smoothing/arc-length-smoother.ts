import { clamp } from '../common/math'
import { getDeviceScale } from '../common/scale'
import { StrokePreprocessor } from '../common/types'
import { computeCumulativeArcLengths } from '../geometry/arc-length'
import { analyzeGeometricCorners } from '../geometry/geometric-corner-detector'
import { GeometricCornerCluster } from '../geometry/types'
import { PointerRawPoint } from '../types'
import { StrokeSmoothingOptions } from './types'

export const DEFAULT_SMOOTHING_SPATIAL_SIGMA = 6.0
export const DEFAULT_SMOOTHING_CUTOFF_SIGMA_MULTIPLIER = 2.5
export const DEFAULT_SMOOTHING_TAUBIN_LAMBDA = 0.5
export const DEFAULT_SMOOTHING_TAUBIN_MU = -0.53
export const DEFAULT_SMOOTHING_ITERATIONS = 2
export const DEFAULT_SMOOTHING_MAX_DISPLACEMENT = 2.5

export const MIN_SMOOTHING_SPATIAL_SIGMA = 0.02
const MIN_SMOOTHING_CUTOFF_MULTIPLIER = 1.0
const MIN_TAUBIN_LAMBDA = 0.01
const MAX_TAUBIN_LAMBDA = 0.95
const MAX_TAUBIN_ABS_MU = 0.98
const MIN_TAUBIN_ITERATIONS = 1
const MAX_TAUBIN_ITERATIONS = 8
const TAUBIN_SELF_WEIGHT = 0.2
const FULL_PROTECTION_EPSILON = 1e-6
const MIN_DISPLACEMENT_EPSILON = 1e-6

/**
 * 角保護付き弧長スムージングの実行結果（解析情報付き）
 */
export interface StrokeSmoothingResult {
  /** 平滑化後の点列 */
  points: PointerRawPoint[]
  /** 各頂点に適用された保護強度（0.0 ～ 1.0） */
  protectionWeights: number[]
  /** 跨ぎ混合を遮断した代表角インデックス一覧 */
  barrierIndices: number[]
  /** 保護対象となった角候補クラスタ一覧 */
  protectionClusters: GeometricCornerCluster[]
  /** 分割閾値を満たす角クラスタ一覧 */
  splitClusters: GeometricCornerCluster[]
  /** 5点幾何モデルで使用されたサンプル距離 d */
  sampleDistance: number
}

function runWeightedTaubinPass(
  current: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  stepFactor: number,
  twoSpatialSigmaSq: number,
  maxDistance: number,
  isFixed: readonly boolean[],
  isBarrier: readonly boolean[],
  protectionWeights: readonly number[]
): PointerRawPoint[] {
  const count = current.length
  const next: PointerRawPoint[] = new Array(count)

  for (let i = 0; i < count; i++) {
    if (isFixed[i] || isBarrier[i] || protectionWeights[i] >= 1.0 - FULL_PROTECTION_EPSILON) {
      next[i] = { ...current[i] }
      continue
    }

    const centerS = arcLengths[i]
    const centerPt = current[i]
    let weightSum = TAUBIN_SELF_WEIGHT
    let weightedDiffX = 0
    let weightedDiffY = 0

    for (let j = i - 1; j >= 0; j--) {
      const ds = centerS - arcLengths[j]
      if (ds > maxDistance) {
        break
      }
      const w = Math.exp(-(ds * ds) / twoSpatialSigmaSq)
      weightSum += w
      weightedDiffX += w * (current[j].x - centerPt.x)
      weightedDiffY += w * (current[j].y - centerPt.y)

      // 遮断境界となる角頂点自体は同一辺の端点として含め、その先の反対辺は混ぜない
      if (isBarrier[j]) {
        break
      }
    }

    for (let j = i + 1; j < count; j++) {
      const ds = arcLengths[j] - centerS
      if (ds > maxDistance) {
        break
      }
      const w = Math.exp(-(ds * ds) / twoSpatialSigmaSq)
      weightSum += w
      weightedDiffX += w * (current[j].x - centerPt.x)
      weightedDiffY += w * (current[j].y - centerPt.y)

      if (isBarrier[j]) {
        break
      }
    }

    const effectiveScale = stepFactor * (1.0 - protectionWeights[i])
    next[i] = {
      ...centerPt,
      x: centerPt.x + (weightedDiffX / weightSum) * effectiveScale,
      y: centerPt.y + (weightedDiffY / weightSum) * effectiveScale,
    }
  }

  return next
}

/**
 * 弧長ベースの重み付き Taubin スムージングと 5 点幾何モデルによる角保護を用いて、
 * ストローク形状（円弧半径・角の鋭さ）を保ちつつ座標ジッターを平滑化する。
 */
export function smoothStrokePointsWithAnalysis(
  points: readonly PointerRawPoint[],
  options?: StrokeSmoothingOptions
): StrokeSmoothingResult {
  const count = points.length
  if (count === 0) {
    return {
      points: [],
      protectionWeights: [],
      barrierIndices: [],
      protectionClusters: [],
      splitClusters: [],
      sampleDistance: 0,
    }
  }

  const pointerType = points[0]?.pointerType
  const baseScale = getDeviceScale(pointerType, options?.deviceScaleOptions)

  let protectionWeights: number[]
  let barrierIndices: number[]
  let protectionClusters: GeometricCornerCluster[] = []
  let splitClusters: GeometricCornerCluster[] = []
  let sampleDistance = 0

  if (options?.protectionWeights) {
    protectionWeights = new Array<number>(count)
    for (let i = 0; i < count; i++) {
      protectionWeights[i] = clamp(options.protectionWeights[i] ?? 0, 0, 1)
    }
    barrierIndices = options.barrierIndices ? [...options.barrierIndices] : []
  } else if (options?.cornerProtection?.enabled !== false && count >= 3) {
    const cornerAnalysis = analyzeGeometricCorners(points, baseScale, {
      minCornerAngleDeg: options?.cornerProtection?.minCornerAngleDeg,
      arcFivePoint: options?.cornerProtection?.arcFivePoint,
      protectStartAngleDeg: options?.cornerProtection?.protectStartAngleDeg,
      protectFullAngleDeg: options?.cornerProtection?.protectFullAngleDeg,
      deviceScaleOptions: options?.deviceScaleOptions,
    })
    protectionWeights = cornerAnalysis.protectionWeights
    barrierIndices = cornerAnalysis.barrierIndices
    protectionClusters = cornerAnalysis.protectionClusters
    splitClusters = cornerAnalysis.splitClusters
    sampleDistance = cornerAnalysis.sampleDistance
  } else {
    protectionWeights = new Array<number>(count).fill(0)
    barrierIndices = options?.barrierIndices ? [...options.barrierIndices] : []
  }

  if (count <= 2) {
    return {
      points: points.map((p) => ({ ...p })),
      protectionWeights,
      barrierIndices,
      protectionClusters,
      splitClusters,
      sampleDistance,
    }
  }

  const spatialSigma = Math.max(
    MIN_SMOOTHING_SPATIAL_SIGMA,
    options?.spatialSigma ?? DEFAULT_SMOOTHING_SPATIAL_SIGMA
  )
  const cutoffMultiplier = Math.max(
    MIN_SMOOTHING_CUTOFF_MULTIPLIER,
    options?.cutoffSigmaMultiplier ?? DEFAULT_SMOOTHING_CUTOFF_SIGMA_MULTIPLIER
  )
  const taubinLambda = clamp(
    options?.taubinLambda ?? DEFAULT_SMOOTHING_TAUBIN_LAMBDA,
    MIN_TAUBIN_LAMBDA,
    MAX_TAUBIN_LAMBDA
  )
  const taubinMu = clamp(
    options?.taubinMu ?? DEFAULT_SMOOTHING_TAUBIN_MU,
    -MAX_TAUBIN_ABS_MU,
    -taubinLambda
  )
  const iterations = Math.max(
    MIN_TAUBIN_ITERATIONS,
    Math.min(MAX_TAUBIN_ITERATIONS, Math.round(options?.iterations ?? DEFAULT_SMOOTHING_ITERATIONS))
  )
  const maxDisplacement = options?.maxDisplacement ?? DEFAULT_SMOOTHING_MAX_DISPLACEMENT
  const lockEndpoints = options?.lockEndpoints ?? true
  const blockAcrossBarriers = options?.cornerProtection?.blockAcrossBarriers ?? true

  const isFixed = new Array<boolean>(count).fill(false)
  if (lockEndpoints) {
    isFixed[0] = true
    isFixed[count - 1] = true
  }
  if (options?.lockedIndices) {
    for (const idx of options.lockedIndices) {
      if (idx >= 0 && idx < count) {
        isFixed[idx] = true
      }
    }
  }

  const isBarrier = new Array<boolean>(count).fill(false)
  if (blockAcrossBarriers) {
    for (const idx of barrierIndices) {
      if (idx >= 0 && idx < count) {
        isBarrier[idx] = true
      }
    }
  }

  const arcLengths = computeCumulativeArcLengths(points)
  const twoSpatialSigmaSq = 2 * spatialSigma * spatialSigma
  const maxDistance = spatialSigma * cutoffMultiplier

  let working = points.map((p) => ({ ...p }))
  for (let iter = 0; iter < iterations; iter++) {
    working = runWeightedTaubinPass(
      working,
      arcLengths,
      taubinLambda,
      twoSpatialSigmaSq,
      maxDistance,
      isFixed,
      isBarrier,
      protectionWeights
    )
    working = runWeightedTaubinPass(
      working,
      arcLengths,
      taubinMu,
      twoSpatialSigmaSq,
      maxDistance,
      isFixed,
      isBarrier,
      protectionWeights
    )
  }

  if (maxDisplacement > 0) {
    for (let i = 0; i < count; i++) {
      if (isFixed[i] || isBarrier[i]) {
        continue
      }
      const dx = working[i].x - points[i].x
      const dy = working[i].y - points[i].y
      const dist = Math.hypot(dx, dy)
      if (dist > maxDisplacement && dist > MIN_DISPLACEMENT_EPSILON) {
        const scale = maxDisplacement / dist
        working[i] = {
          ...working[i],
          x: points[i].x + dx * scale,
          y: points[i].y + dy * scale,
        }
      }
    }
  }

  return {
    points: working,
    protectionWeights,
    barrierIndices,
    protectionClusters,
    splitClusters,
    sampleDistance,
  }
}

/**
 * 座標スムージングを適用した点列のみを返す簡易関数
 */
export function smoothStrokePoints(
  points: readonly PointerRawPoint[],
  options?: StrokeSmoothingOptions
): PointerRawPoint[] {
  return smoothStrokePointsWithAnalysis(points, options).points
}

/**
 * 弧長ベース座標スムージングによる前処理クラス
 */
export class ArcLengthStrokeSmoother implements StrokePreprocessor {
  readonly id = 'arc-length-smoother'
  readonly name = 'Arc-Length Taubin Smoother'

  public options: StrokeSmoothingOptions

  constructor(options: StrokeSmoothingOptions = {}) {
    this.options = { ...options }
  }

  process(points: readonly PointerRawPoint[]): PointerRawPoint[] {
    return smoothStrokePoints(points, this.options)
  }
}
