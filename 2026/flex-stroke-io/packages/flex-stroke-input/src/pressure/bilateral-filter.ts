import { PointerRawPoint } from '../types'
import { clamp } from '../common/math'
import { computeCumulativeArcLengths } from '../geometry/arc-length'
import { BilateralPressureFilterOptions } from './types'

export const DEFAULT_BILATERAL_SPATIAL_SIGMA = 12.0
const DEFAULT_RANGE_SIGMA = 0.15
const DEFAULT_CUTOFF_SIGMA_MULTIPLIER = 3.0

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
  const count = points.length
  if (count <= 1) {
    return points.map((p) => ({ ...p }))
  }

  const spatialSigma = Math.max(0.1, options?.spatialSigma ?? DEFAULT_BILATERAL_SPATIAL_SIGMA)
  const rangeSigma = Math.max(0.005, options?.rangeSigma ?? DEFAULT_RANGE_SIGMA)
  const cutoffMultiplier = Math.max(
    1.0,
    options?.cutoffSigmaMultiplier ?? DEFAULT_CUTOFF_SIGMA_MULTIPLIER
  )

  const twoSpatialSigmaSq = 2 * spatialSigma * spatialSigma
  const twoRangeSigmaSq = 2 * rangeSigma * rangeSigma
  const maxDistance = spatialSigma * cutoffMultiplier

  const arcLengths = computeCumulativeArcLengths(points)
  const result: PointerRawPoint[] = new Array(count)

  for (let i = 0; i < count; i++) {
    const centerS = arcLengths[i]
    const centerP = points[i].pressure

    let weightSum = 1.0 // 自身 (j === i) の重みは exp(0) * exp(0) = 1.0
    let weightedPressureSum = centerP

    // 前方向へ探索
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

    // 後方向へ探索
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
    result[i] = {
      ...points[i],
      pressure: smoothedPressure,
    }
  }

  return result
}
