import { PointerRawPoint } from '../types'
import { clamp } from '../common/math'
import { computeCumulativeArcLengths } from '../geometry/arc-length'
import { BilateralPressureFilterOptions } from './types'

export const DEFAULT_BILATERAL_SPATIAL_SIGMA = 12.0
const DEFAULT_RANGE_SIGMA = 0.15
export const DEFAULT_BILATERAL_CUTOFF_SIGMA_MULTIPLIER = 3.0
const MIN_BILATERAL_SPATIAL_SIGMA = 0.05
const MIN_BILATERAL_RANGE_SIGMA = 0.005
const MIN_BILATERAL_CUTOFF_MULTIPLIER = 1.0

/**
 * バイラテラルフィルタの空間探索打ち切り距離（影響半径）を算出する
 */
export function resolveBilateralMaxDistance(options?: BilateralPressureFilterOptions): number {
  const spatialSigma = Math.max(
    MIN_BILATERAL_SPATIAL_SIGMA,
    options?.spatialSigma ?? DEFAULT_BILATERAL_SPATIAL_SIGMA
  )
  const cutoffMultiplier = Math.max(
    MIN_BILATERAL_CUTOFF_MULTIPLIER,
    options?.cutoffSigmaMultiplier ?? DEFAULT_BILATERAL_CUTOFF_SIGMA_MULTIPLIER
  )
  return spatialSigma * cutoffMultiplier
}

/**
 * 累積弧長配列を用いて、指定した開始インデックス以降の頂点のみバイラテラル筆圧平滑化を増分更新する。
 * 後方参照は startIndex より手前の確定済み領域も自然に参照するため、一括計算と厳密に一致する。
 *
 * @param points 入力点列
 * @param arcLengths points に対応する累積弧長配列
 * @param targetOutput 更新対象の出力点列（インプレースで長さと startIndex 以降の要素を更新）
 * @param startIndex 再計算を開始する頂点インデックス
 * @param options フィルタオプション
 */
export function updatePressureBilateral(
  points: readonly PointerRawPoint[],
  arcLengths: readonly number[],
  targetOutput: PointerRawPoint[],
  startIndex = 0,
  options?: BilateralPressureFilterOptions
): void {
  const count = points.length
  targetOutput.length = count
  if (count === 0) {
    return
  }

  const from = Math.max(0, Math.min(startIndex, count - 1))
  if (count === 1) {
    targetOutput[0] = { ...points[0] }
    return
  }

  const spatialSigma = Math.max(
    MIN_BILATERAL_SPATIAL_SIGMA,
    options?.spatialSigma ?? DEFAULT_BILATERAL_SPATIAL_SIGMA
  )
  const rangeSigma = Math.max(MIN_BILATERAL_RANGE_SIGMA, options?.rangeSigma ?? DEFAULT_RANGE_SIGMA)
  const cutoffMultiplier = Math.max(
    MIN_BILATERAL_CUTOFF_MULTIPLIER,
    options?.cutoffSigmaMultiplier ?? DEFAULT_BILATERAL_CUTOFF_SIGMA_MULTIPLIER
  )

  const twoSpatialSigmaSq = 2 * spatialSigma * spatialSigma
  const twoRangeSigmaSq = 2 * rangeSigma * rangeSigma
  const maxDistance = spatialSigma * cutoffMultiplier

  for (let i = from; i < count; i++) {
    const centerS = arcLengths[i]
    const centerP = points[i].pressure

    let weightSum = 1.0
    let weightedPressureSum = centerP

    for (let j = i - 1; j >= 0; j--) {
      const ds = centerS - arcLengths[j]
      if (ds > maxDistance) {
        break
      }
      const dp = centerP - points[j].pressure
      const wSpace = Math.exp(-(ds * ds) / twoSpatialSigmaSq)
      const wRange = Math.exp(-(dp * dp) / twoRangeSigmaSq)
      const w = wSpace * wRange
      weightSum += w
      weightedPressureSum += w * points[j].pressure
    }

    for (let j = i + 1; j < count; j++) {
      const ds = arcLengths[j] - centerS
      if (ds > maxDistance) {
        break
      }
      const dp = centerP - points[j].pressure
      const wSpace = Math.exp(-(ds * ds) / twoSpatialSigmaSq)
      const wRange = Math.exp(-(dp * dp) / twoRangeSigmaSq)
      const w = wSpace * wRange
      weightSum += w
      weightedPressureSum += w * points[j].pressure
    }

    const smoothedPressure = clamp(weightedPressureSum / weightSum, 0.0, 1.0)
    targetOutput[i] = {
      ...points[i],
      pressure: smoothedPressure,
    }
  }
}

/**
 * バイラテラルフィルタを用いて、ストローク上の空間的距離（累積弧長）と
 * 筆圧差の双方を考慮しながら筆圧の局所的なジッターを平滑化する。
 *
 * 空間的に近い点の筆圧を平均化しつつ、急激な筆圧変化（抜きやアクセント）のエッジを保持する。
 *
 * @param points 入力点列
 * @param options フィルタオプション
 * @returns 筆圧が平滑化された新しい点列
 */
export function filterPressureBilateral(
  points: readonly PointerRawPoint[],
  options?: BilateralPressureFilterOptions
): PointerRawPoint[] {
  if (points.length <= 1) {
    return points.map((p) => ({ ...p }))
  }
  const arcLengths = computeCumulativeArcLengths(points)
  const result: PointerRawPoint[] = []
  updatePressureBilateral(points, arcLengths, result, 0, options)
  return result
}
