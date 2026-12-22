import { clamp } from '../common/math'
import { PointerRawPoint } from '../types'
import {
  SavitzkyGolayAutoTuneMode,
  SavitzkyGolayAutoTuneOptions,
  SavitzkyGolayOptions,
} from './types'

export const DEFAULT_SG_WINDOW_RADIUS = 24.0
export const DEFAULT_SG_POLY_ORDER = 3
export const DEFAULT_SG_ITERATIONS = 1
export const DEFAULT_SG_MAX_DISPLACEMENT = 0.0
export const DEFAULT_SG_ENABLE_TURN_GUARD = true
export const DEFAULT_SG_FULL_APPLY_MAX_TURN_DEG = 45.0
export const DEFAULT_SG_SKIP_MIN_TURN_DEG = 90.0
export const DEFAULT_SG_MIN_ARC_LENGTH_WINDOW_RATIO = 2.0

export const DEFAULT_SG_AUTO_TUNE_MODE: SavitzkyGolayAutoTuneMode = 'realtime'
export const DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_RADIUS = 100.0
export const DEFAULT_SG_AUTO_TUNE_MAX_ITERATIONS = 4
export const DEFAULT_SG_AUTO_TUNE_CURVATURE_RADIUS_RATIO = 0.4
export const DEFAULT_SG_AUTO_TUNE_CURVATURE_PERCENTILE = 0.85
export const DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_ARC_LENGTH_RATIO = 0.25
export const DEFAULT_SG_AUTO_TUNE_REALTIME_QUANTIZE_STEP = 8.0

/** 未指定時に半窓長 windowRadius を等分割して内部サンプル間隔を求める目標点数 */
export const DEFAULT_SG_TARGET_HALF_WINDOW_SAMPLES = 6

const MIN_SG_WINDOW_RADIUS = 0.1
const MIN_SG_SAMPLE_SPACING = 0.02
const MIN_SG_POLY_ORDER = 2
const MAX_SG_POLY_ORDER = 4
const MIN_SG_ITERATIONS = 1
const MAX_SG_ITERATIONS = 4
const MIN_SG_HALF_WINDOW = 2
const MAX_SG_HALF_WINDOW = 64
const MAX_SG_SAMPLE_COUNT = 2048
const MAX_TANGENT_STRIDE = 2
const MIN_TANGENT_LENGTH_EPSILON = 1e-5
const PIVOT_EPSILON = 1e-12
const MIN_DISPLACEMENT_EPSILON = 1e-6
const MIN_AUTO_TUNE_CURVATURE_EPSILON = 1e-6
const MIN_AUTO_TUNE_CURVATURE_RATIO = 0.05
const MAX_AUTO_TUNE_CURVATURE_RATIO = 2.0
const MIN_AUTO_TUNE_PERCENTILE = 0.5
const MAX_AUTO_TUNE_PERCENTILE = 1.0
const AUTO_TUNE_PROBE_HALF_WINDOW_RATIO = 0.5
const RAD_TO_DEG = 180 / Math.PI
const FULL_WEIGHT_EPSILON = 1e-6

const kernelCache = new Map<string, Float64Array>()

function normalizeSignedAngleRad(angle: number): number {
  let a = angle
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

function smoothstep01(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) {
    return value >= edge1 ? 1.0 : 0.0
  }
  const t = clamp((value - edge0) / (edge1 - edge0), 0.0, 1.0)
  return t * t * (3.0 - 2.0 * t)
}

/**
 * 中心差分の接線方向角を算出し、連続する角度差を unwrap した累積接線角配列を返す
 */
function computeUnwrappedTangentAngles(
  points: readonly PointerRawPoint[],
  stride: number
): Float64Array {
  const count = points.length
  const rawAngles = new Float64Array(count)
  const valid = new Uint8Array(count)
  let firstValidIdx = -1

  for (let i = 0; i < count; i++) {
    const prevIdx = Math.max(0, i - stride)
    const nextIdx = Math.min(count - 1, i + stride)
    const dx = points[nextIdx].x - points[prevIdx].x
    const dy = points[nextIdx].y - points[prevIdx].y
    if (Math.hypot(dx, dy) > MIN_TANGENT_LENGTH_EPSILON) {
      rawAngles[i] = Math.atan2(dy, dx)
      valid[i] = 1
      if (firstValidIdx === -1) {
        firstValidIdx = i
      }
    }
  }

  const unwrapped = new Float64Array(count)
  if (firstValidIdx === -1) {
    return unwrapped
  }

  const initialAngle = rawAngles[firstValidIdx]
  for (let i = 0; i <= firstValidIdx; i++) {
    unwrapped[i] = initialAngle
  }

  let prevRaw = initialAngle
  let acc = initialAngle
  for (let i = firstValidIdx + 1; i < count; i++) {
    if (valid[i]) {
      const diff = normalizeSignedAngleRad(rawAngles[i] - prevRaw)
      acc += diff
      prevRaw = rawAngles[i]
    }
    unwrapped[i] = acc
  }

  return unwrapped
}

/**
 * 各頂点の SG 窓内における unwrap 済み接線角レンジ（max - min）から、
 * 元形状と平滑化結果のブレンド重み（0.0 = 元形状保護, 1.0 = フル適用）を算出する
 */
function computeTurnGuardWeights(
  points: readonly PointerRawPoint[],
  windowSize: number,
  halfWindow: number,
  fullApplyMaxTurnDeg: number,
  skipMinTurnDeg: number
): Float64Array {
  const count = points.length
  const stride = Math.max(1, Math.min(MAX_TANGENT_STRIDE, Math.floor(halfWindow / 3)))
  const angles = computeUnwrappedTangentAngles(points, stride)
  const weights = new Float64Array(count)
  const maxWindowStart = count - windowSize

  // 固定幅窓 [0..maxWindowStart] に対する min / max を単調デックで O(N) 算出
  const windowRangesDeg = new Float64Array(maxWindowStart + 1)
  const minDeque: number[] = []
  const maxDeque: number[] = []

  for (let idx = 0; idx < count; idx++) {
    const val = angles[idx]
    while (minDeque.length > 0 && angles[minDeque[minDeque.length - 1]] >= val) {
      minDeque.pop()
    }
    minDeque.push(idx)

    while (maxDeque.length > 0 && angles[maxDeque[maxDeque.length - 1]] <= val) {
      maxDeque.pop()
    }
    maxDeque.push(idx)

    const wStart = idx - windowSize + 1
    if (wStart >= 0) {
      if (minDeque[0] < wStart) {
        minDeque.shift()
      }
      if (maxDeque[0] < wStart) {
        maxDeque.shift()
      }
      windowRangesDeg[wStart] = (angles[maxDeque[0]] - angles[minDeque[0]]) * RAD_TO_DEG
    }
  }

  for (let i = 0; i < count; i++) {
    const wStart = clamp(i - halfWindow, 0, maxWindowStart)
    const turnRangeDeg = windowRangesDeg[wStart]
    if (turnRangeDeg <= fullApplyMaxTurnDeg) {
      weights[i] = 1.0
    } else if (turnRangeDeg >= skipMinTurnDeg) {
      weights[i] = 0.0
    } else {
      weights[i] = 1.0 - smoothstep01(fullApplyMaxTurnDeg, skipMinTurnDeg, turnRangeDeg)
    }
  }

  return weights
}

/**
 * 部分ピボット付きガウス・ジョルダン消去法で小規模正方線形方程式 A x = b を解く
 */
function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length
  const a = matrix.map((row, i) => [...row, rhs[i]])

  for (let col = 0; col < n; col++) {
    let pivotRow = col
    let pivotAbs = Math.abs(a[col][col])
    for (let row = col + 1; row < n; row++) {
      const candAbs = Math.abs(a[row][col])
      if (candAbs > pivotAbs) {
        pivotAbs = candAbs
        pivotRow = row
      }
    }

    if (pivotAbs < PIVOT_EPSILON) {
      return null
    }

    if (pivotRow !== col) {
      const tmp = a[col]
      a[col] = a[pivotRow]
      a[pivotRow] = tmp
    }

    const pivot = a[col][col]
    for (let j = col; j <= n; j++) {
      a[col][j] /= pivot
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue
      const factor = a[row][col]
      if (factor === 0) continue
      for (let j = col; j <= n; j++) {
        a[row][j] -= factor * a[col][j]
      }
    }
  }

  const solution = new Array<number>(n)
  for (let i = 0; i < n; i++) {
    solution[i] = a[i][n]
  }
  return solution
}

/**
 * 指定窓サイズ・多項式次数・評価位置に対する Savitzky-Golay 平滑化重みベクトルを算出・キャッシュする。
 * 相対位置を [-1, 1] 相当へ正規化してから Gram 行列を解くことで数値安定性を保つ。
 */
function getSavitzkyGolayWeights(
  windowSize: number,
  polyOrder: number,
  centerOffset: number
): Float64Array | null {
  const cacheKey = `${windowSize}:${polyOrder}:${centerOffset}`
  const cached = kernelCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const deg = polyOrder
  const dim = deg + 1
  const scale = Math.max(1, Math.max(centerOffset, windowSize - 1 - centerOffset))

  // 正規化座標 u_j^k を構築（評価点 centerOffset が u = 0 になるため、定数項 c_0 がそのまま平滑値）
  const basis: number[][] = new Array(windowSize)
  for (let j = 0; j < windowSize; j++) {
    const u = (j - centerOffset) / scale
    const row = new Array<number>(dim)
    let pow = 1
    for (let k = 0; k < dim; k++) {
      row[k] = pow
      pow *= u
    }
    basis[j] = row
  }

  // Gram 行列 G = A^T A
  const gram: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0))
  for (let r = 0; r < dim; r++) {
    for (let c = r; c < dim; c++) {
      let sum = 0
      for (let j = 0; j < windowSize; j++) {
        sum += basis[j][r] * basis[j][c]
      }
      gram[r][c] = sum
      gram[c][r] = sum
    }
  }

  // G^{-1} e_0 を解いて第0行の射影係数を得る
  const e0 = new Array<number>(dim).fill(0)
  e0[0] = 1
  const coeffs = solveLinearSystem(gram, e0)
  if (!coeffs) {
    return null
  }

  const weights = new Float64Array(windowSize)
  for (let j = 0; j < windowSize; j++) {
    let w = 0
    for (let k = 0; k < dim; k++) {
      w += coeffs[k] * basis[j][k]
    }
    weights[j] = w
  }

  kernelCache.set(cacheKey, weights)
  return weights
}

/**
 * 解決済み Savitzky-Golay パラメータ
 */
export interface ResolvedSavitzkyGolayParams {
  windowRadius: number
  polyOrder: number
  sampleSpacing: number
  halfWindow: number
  iterations: number
  lockEndpoints: boolean
  maxDisplacement: number
  enableTurnGuard: boolean
  fullApplyMaxTurnDeg: number
  skipMinTurnDeg: number
  minArcLengthWindowRatio: number
}

/**
 * オプションをクランプ・正規化し、内部サンプリング間隔と片側窓点数を確定する
 */
export function resolveSavitzkyGolayParams(
  options?: SavitzkyGolayOptions,
  totalArcLength?: number
): ResolvedSavitzkyGolayParams {
  const windowRadius = Math.max(
    MIN_SG_WINDOW_RADIUS,
    options?.windowRadius ?? DEFAULT_SG_WINDOW_RADIUS
  )
  const polyOrder = clamp(
    Math.round(options?.polyOrder ?? DEFAULT_SG_POLY_ORDER),
    MIN_SG_POLY_ORDER,
    MAX_SG_POLY_ORDER
  )
  const baseSpacing = Math.max(
    MIN_SG_SAMPLE_SPACING,
    options?.sampleSpacing ?? windowRadius / DEFAULT_SG_TARGET_HALF_WINDOW_SAMPLES
  )
  // 極端に長い線分で内部サンプル数が膨張しないよう上限ガードを設ける
  const sampleSpacing =
    totalArcLength !== undefined && totalArcLength > 0
      ? Math.max(baseSpacing, totalArcLength / MAX_SG_SAMPLE_COUNT)
      : baseSpacing

  const rawHalfWindow = Math.round(windowRadius / sampleSpacing)
  const minHalfWindow = Math.max(MIN_SG_HALF_WINDOW, Math.ceil(polyOrder / 2))
  const halfWindow = clamp(rawHalfWindow, minHalfWindow, MAX_SG_HALF_WINDOW)

  const iterations = clamp(
    Math.round(options?.iterations ?? DEFAULT_SG_ITERATIONS),
    MIN_SG_ITERATIONS,
    MAX_SG_ITERATIONS
  )
  const lockEndpoints = options?.lockEndpoints ?? true
  const maxDisplacement = Math.max(0, options?.maxDisplacement ?? DEFAULT_SG_MAX_DISPLACEMENT)
  const enableTurnGuard = options?.enableTurnGuard ?? DEFAULT_SG_ENABLE_TURN_GUARD
  const fullApplyMaxTurnDeg = Math.max(
    0,
    options?.fullApplyMaxTurnDeg ?? DEFAULT_SG_FULL_APPLY_MAX_TURN_DEG
  )
  const skipMinTurnDeg = Math.max(
    fullApplyMaxTurnDeg,
    options?.skipMinTurnDeg ?? DEFAULT_SG_SKIP_MIN_TURN_DEG
  )
  const minArcLengthWindowRatio = Math.max(
    0,
    options?.minArcLengthWindowRatio ?? DEFAULT_SG_MIN_ARC_LENGTH_WINDOW_RATIO
  )

  return {
    windowRadius,
    polyOrder,
    sampleSpacing,
    halfWindow,
    iterations,
    lockEndpoints,
    maxDisplacement,
    enableTurnGuard,
    fullApplyMaxTurnDeg,
    skipMinTurnDeg,
    minArcLengthWindowRatio,
  }
}

/**
 * 等間隔サンプリングされた点列に対して Savitzky-Golay 座標平滑化を適用する。
 * 属性値（pressure / timestamp 等）は元のサンプル値を保持する。
 */
export function applySavitzkyGolayFilter(
  points: readonly PointerRawPoint[],
  options?: SavitzkyGolayOptions,
  halfWindowOverride?: number
): PointerRawPoint[] {
  const count = points.length
  const params = resolveSavitzkyGolayParams(options)
  const polyOrder = params.polyOrder
  const halfWindow = clamp(
    halfWindowOverride ?? params.halfWindow,
    Math.max(MIN_SG_HALF_WINDOW, Math.ceil(polyOrder / 2)),
    MAX_SG_HALF_WINDOW
  )
  const windowSize = Math.min(count, 2 * halfWindow + 1)

  if (count <= 2 || windowSize <= polyOrder + 1) {
    return points.map((p) => ({ ...p }))
  }

  let currentX = new Float64Array(count)
  let currentY = new Float64Array(count)
  for (let i = 0; i < count; i++) {
    currentX[i] = points[i].x
    currentY[i] = points[i].y
  }

  let nextX = new Float64Array(count)
  let nextY = new Float64Array(count)
  const maxWindowStart = count - windowSize

  for (let iter = 0; iter < params.iterations; iter++) {
    for (let i = 0; i < count; i++) {
      if (params.lockEndpoints && (i === 0 || i === count - 1)) {
        nextX[i] = currentX[i]
        nextY[i] = currentY[i]
        continue
      }

      const windowStart = clamp(i - halfWindow, 0, maxWindowStart)
      const centerOffset = i - windowStart
      const weights = getSavitzkyGolayWeights(windowSize, polyOrder, centerOffset)
      if (!weights) {
        nextX[i] = currentX[i]
        nextY[i] = currentY[i]
        continue
      }

      let sumX = 0
      let sumY = 0
      for (let j = 0; j < windowSize; j++) {
        const w = weights[j]
        sumX += w * currentX[windowStart + j]
        sumY += w * currentY[windowStart + j]
      }
      nextX[i] = sumX
      nextY[i] = sumY
    }

    const tmpX = currentX
    currentX = nextX
    nextX = tmpX
    const tmpY = currentY
    currentY = nextY
    nextY = tmpY
  }

  const blendWeights = params.enableTurnGuard
    ? computeTurnGuardWeights(
        points,
        windowSize,
        halfWindow,
        params.fullApplyMaxTurnDeg,
        params.skipMinTurnDeg
      )
    : null

  const maxDisp = params.maxDisplacement
  const result: PointerRawPoint[] = new Array(count)
  for (let i = 0; i < count; i++) {
    const isLockedEndpoint = params.lockEndpoints && (i === 0 || i === count - 1)
    const blend = blendWeights ? blendWeights[i] : 1.0

    let outX = points[i].x
    let outY = points[i].y

    if (!isLockedEndpoint && blend > FULL_WEIGHT_EPSILON) {
      outX = points[i].x + (currentX[i] - points[i].x) * blend
      outY = points[i].y + (currentY[i] - points[i].y) * blend

      if (maxDisp > 0) {
        const dx = outX - points[i].x
        const dy = outY - points[i].y
        const dist = Math.hypot(dx, dy)
        if (dist > maxDisp && dist > MIN_DISPLACEMENT_EPSILON) {
          const scale = maxDisp / dist
          outX = points[i].x + dx * scale
          outY = points[i].y + dy * scale
        }
      }
    }

    result[i] = {
      ...points[i],
      x: outX,
      y: outY,
    }
  }

  return result
}

/**
 * Savitzky-Golay フィルタ（反復および角度ガード込み）において、
 * 後続点の追加やスライス境界の影響が届く最大片側サンプル数を返す。
 */
export function resolveSavitzkyGolayLookaheadSamples(
  halfWindow: number,
  iterations: number
): number {
  const clampedHalf = clamp(halfWindow, MIN_SG_HALF_WINDOW, MAX_SG_HALF_WINDOW)
  const clampedIter = clamp(Math.round(iterations), MIN_SG_ITERATIONS, MAX_SG_ITERATIONS)
  return clampedHalf * (clampedIter + 1) + MAX_TANGENT_STRIDE + 1
}

/**
 * 等間隔点列に対する Savitzky-Golay フィルタを、指定した開始インデックス以降のみ増分更新する。
 * 必要な後方コンテキストのみを切り出して評価するため、一括実行と一致しつつ末尾のみ O(1) で更新できる。
 *
 * @param points 現在の等間隔入力点列
 * @param targetOutput 更新対象の出力点列（インプレースで長さと startIndex 以降の要素を更新）
 * @param startIndex 再計算を開始するインデックス（0 以下の場合は全体を計算）
 * @param options フィルタオプション
 * @param halfWindowOverride 片側窓点数の上書き指定
 * @returns 入力のうち stableInputCount 点が確定している場合に、出力側で確定可能となる要素数を算出するための lookahead サンプル数
 */
export function updateSavitzkyGolayFilter(
  points: readonly PointerRawPoint[],
  targetOutput: PointerRawPoint[],
  startIndex = 0,
  options?: SavitzkyGolayOptions,
  halfWindowOverride?: number
): number {
  const count = points.length
  const params = resolveSavitzkyGolayParams(options)
  const halfWindow = clamp(
    halfWindowOverride ?? params.halfWindow,
    Math.max(MIN_SG_HALF_WINDOW, Math.ceil(params.polyOrder / 2)),
    MAX_SG_HALF_WINDOW
  )
  const fullWindowSize = 2 * halfWindow + 1
  const lookaheadSamples = resolveSavitzkyGolayLookaheadSamples(halfWindow, params.iterations)

  const from = Math.max(0, Math.min(startIndex, count))
  if (from === 0 || count < fullWindowSize || from <= lookaheadSamples) {
    const full = applySavitzkyGolayFilter(points, options, halfWindow)
    targetOutput.length = count
    for (let i = 0; i < count; i++) {
      targetOutput[i] = full[i]
    }
    return lookaheadSamples
  }

  const sliceStart = from - lookaheadSamples
  const sliceResult = applySavitzkyGolayFilter(points.slice(sliceStart), options, halfWindow)
  targetOutput.length = count
  for (let i = from; i < count; i++) {
    targetOutput[i] = sliceResult[i - sliceStart]
  }
  return lookaheadSamples
}

/**
 * 等間隔点列の局所曲率パーセンタイル（代表曲率半径）に基づき、
 * ストロークの滑らかさに応じた最適な半窓長と反復回数を推定する。
 */
export function estimateAutoTunedSavitzkyGolayParams(
  uniformPoints: readonly PointerRawPoint[],
  sampleSpacing: number,
  totalArcLength: number,
  baseParams: ResolvedSavitzkyGolayParams,
  autoTune?: SavitzkyGolayAutoTuneOptions,
  quantize = false
): {
  windowRadius: number
  iterations: number
} {
  const minWindowRadius = baseParams.windowRadius
  const maxWindowRadius = Math.max(
    minWindowRadius,
    autoTune?.maxWindowRadius ?? DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_RADIUS
  )
  const minIterations = baseParams.iterations
  const maxIterations = clamp(
    Math.round(autoTune?.maxIterations ?? DEFAULT_SG_AUTO_TUNE_MAX_ITERATIONS),
    minIterations,
    MAX_SG_ITERATIONS
  )

  const count = uniformPoints.length
  if (count < 5 || sampleSpacing <= 0 || totalArcLength <= 0) {
    return { windowRadius: minWindowRadius, iterations: minIterations }
  }

  const curvatureRadiusRatio = clamp(
    autoTune?.curvatureRadiusRatio ?? DEFAULT_SG_AUTO_TUNE_CURVATURE_RADIUS_RATIO,
    MIN_AUTO_TUNE_CURVATURE_RATIO,
    MAX_AUTO_TUNE_CURVATURE_RATIO
  )
  const percentile = clamp(
    autoTune?.curvaturePercentile ?? DEFAULT_SG_AUTO_TUNE_CURVATURE_PERCENTILE,
    MIN_AUTO_TUNE_PERCENTILE,
    MAX_AUTO_TUNE_PERCENTILE
  )
  const maxWindowArcLengthRatio = Math.max(
    0,
    autoTune?.maxWindowArcLengthRatio ?? DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_ARC_LENGTH_RATIO
  )

  // 手ブレの微細ノイズを細かい波と誤認しないよう、基準半窓長の半分相当のプローブ幅で接線角差を測る
  const probeHalfDist = minWindowRadius * AUTO_TUNE_PROBE_HALF_WINDOW_RATIO
  const maxAllowedStride = Math.max(1, Math.floor((count - 1) / 4))
  const probeStride = clamp(Math.round(probeHalfDist / sampleSpacing), 1, maxAllowedStride)
  const angles = computeUnwrappedTangentAngles(uniformPoints, probeStride)

  const spanArc = 2 * probeStride * sampleSpacing
  const curvatures: number[] = []
  for (let i = probeStride; i < count - probeStride; i++) {
    const deltaAngle = Math.abs(angles[i + probeStride] - angles[i - probeStride])
    curvatures.push(deltaAngle / spanArc)
  }

  if (curvatures.length === 0) {
    return { windowRadius: minWindowRadius, iterations: minIterations }
  }

  curvatures.sort((a, b) => a - b)
  const pctIndex = Math.min(curvatures.length - 1, Math.floor((curvatures.length - 1) * percentile))
  const representativeCurvature = curvatures[pctIndex]

  const curvatureWindow =
    representativeCurvature <= MIN_AUTO_TUNE_CURVATURE_EPSILON
      ? maxWindowRadius
      : curvatureRadiusRatio / representativeCurvature
  const arcCapWindow =
    maxWindowArcLengthRatio > 0 ? totalArcLength * maxWindowArcLengthRatio : maxWindowRadius

  let tunedWindowRadius = clamp(
    Math.min(curvatureWindow, arcCapWindow),
    minWindowRadius,
    maxWindowRadius
  )

  if (quantize) {
    const qStep = Math.max(
      0,
      autoTune?.realtimeQuantizeStep ?? DEFAULT_SG_AUTO_TUNE_REALTIME_QUANTIZE_STEP
    )
    if (qStep > 0) {
      const steps = Math.round((tunedWindowRadius - minWindowRadius) / qStep)
      tunedWindowRadius = clamp(minWindowRadius + steps * qStep, minWindowRadius, maxWindowRadius)
    }
  }

  const windowSpan = maxWindowRadius - minWindowRadius
  const normalizedSmoothness =
    windowSpan > MIN_DISPLACEMENT_EPSILON
      ? smoothstep01(0, 1, (tunedWindowRadius - minWindowRadius) / windowSpan)
      : 0
  const tunedIterations = clamp(
    Math.round(minIterations + (maxIterations - minIterations) * normalizedSmoothness),
    minIterations,
    maxIterations
  )

  return {
    windowRadius: tunedWindowRadius,
    iterations: tunedIterations,
  }
}
