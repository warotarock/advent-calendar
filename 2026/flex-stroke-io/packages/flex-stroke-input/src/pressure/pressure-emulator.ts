import { PointerRawPoint } from '../types'
import { clamp } from '../common/math'
import { computeCumulativeArcLengths } from '../geometry/arc-length'
import { PressureEmulationOptions } from './types'

export const DEFAULT_EMULATION_SEED = 12345
export const DEFAULT_CONSTANT_PRESSURE = 0.6
export const DEFAULT_MILD_JITTER_NOISE = 0.06
export const DEFAULT_SEVERE_NOISE = 0.14
export const DEFAULT_ACCENT_NOISE = 0.025
export const DEFAULT_SPIKE_PROBABILITY = 0.12
export const DEFAULT_EMULATION_TAPER_RATIO: readonly [number, number] = [0.2, 0.2]
export const DEFAULT_ACCENT_PERIOD = 160

const MIN_EMULATED_PRESSURE = 0.02
const MAX_EMULATED_PRESSURE = 1.0
const MIN_ACCENT_PERIOD = 1.0
const REALTIME_NOISE_MULTIPLIER_SCALE = 2.0
const REALTIME_SPIKE_DROP_MULTIPLIER = 0.4
const REALTIME_SPIKE_BOOST_MULTIPLIER = 1.6
const REALTIME_ACCENT_MIN_MULTIPLIER = 0.6
const REALTIME_ACCENT_MAX_MULTIPLIER = 1.7

/**
 * 再現性のある軽量な擬似乱数生成器 (Mulberry32)
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * ボックス・ミュラー法による標準正規分布乱数
 */
function nextGaussian(rand: () => number): number {
  const u1 = Math.max(1e-7, rand())
  const u2 = rand()
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2)
}

/**
 * 滑らかな入り抜きを持つ基本カーブ（台形 + Smoothstep）
 */
function smoothTaperedCurve(t: number, taperInRatio: number, taperOutRatio: number): number {
  const safeIn = clamp(taperInRatio, 0, 0.5)
  const safeOut = clamp(taperOutRatio, 0, 0.5)

  if (safeIn > 1e-4 && t < safeIn) {
    const u = t / safeIn
    const s = u * u * (3 - 2 * u)
    return 0.12 + 0.68 * s
  }
  if (safeOut > 1e-4 && t > 1 - safeOut) {
    const u = (1 - t) / safeOut
    const s = u * u * (3 - 2 * u)
    return 0.08 + 0.72 * s
  }
  return 0.8
}

/**
 * リアルタイム入力用の筆圧エミュレーション変換関数を生成する。
 * 乱数状態と累積弧長を保持し、到着した点の pressure に対して乗算ベースで変換を適用する。
 * 'raw' および完了後適用の 'smooth-tapered' では入力点の筆圧をそのまま維持する。
 */
export function createRealtimePressureEmulator(
  options: PressureEmulationOptions
): (points: readonly PointerRawPoint[]) => PointerRawPoint[] {
  const rand = createSeededRandom(options.seed ?? DEFAULT_EMULATION_SEED)
  const constantPressure = clamp(
    options.constantPressure ?? DEFAULT_CONSTANT_PRESSURE,
    MIN_EMULATED_PRESSURE,
    MAX_EMULATED_PRESSURE
  )
  const spikeProbability = clamp(
    options.spikeProbability ?? DEFAULT_SPIKE_PROBABILITY,
    0,
    1
  )
  const accentPeriod = Math.max(MIN_ACCENT_PERIOD, options.accentPeriod ?? DEFAULT_ACCENT_PERIOD)

  let lastPoint: PointerRawPoint | null = null
  let cumulativeArcLength = 0

  return (points: readonly PointerRawPoint[]): PointerRawPoint[] => {
    if (points.length === 0) {
      return []
    }
    if (options.pattern === 'raw' || options.pattern === 'smooth-tapered') {
      return points.map((pt) => ({ ...pt }))
    }

    return points.map((pt) => {
      if (lastPoint !== null) {
        cumulativeArcLength += Math.hypot(pt.x - lastPoint.x, pt.y - lastPoint.y)
      }
      lastPoint = pt

      let pressure = pt.pressure

      switch (options.pattern) {
        case 'constant':
          pressure = constantPressure
          break

        case 'mild-jitter': {
          const stdDev = options.noiseLevel ?? DEFAULT_MILD_JITTER_NOISE
          const jitterFactor = 1 + nextGaussian(rand) * stdDev * REALTIME_NOISE_MULTIPLIER_SCALE
          pressure = pt.pressure * jitterFactor
          break
        }

        case 'severe-noise': {
          const stdDev = options.noiseLevel ?? DEFAULT_SEVERE_NOISE
          const jitterFactor = 1 + nextGaussian(rand) * stdDev * REALTIME_NOISE_MULTIPLIER_SCALE
          const spikeFactor =
            rand() < spikeProbability
              ? rand() < 0.5
                ? REALTIME_SPIKE_DROP_MULTIPLIER
                : REALTIME_SPIKE_BOOST_MULTIPLIER
              : 1.0
          pressure = pt.pressure * jitterFactor * spikeFactor
          break
        }

        case 'mid-accent': {
          const phase = (cumulativeArcLength % accentPeriod) / accentPeriod
          const wave =
            REALTIME_ACCENT_MIN_MULTIPLIER +
            (REALTIME_ACCENT_MAX_MULTIPLIER - REALTIME_ACCENT_MIN_MULTIPLIER) *
              0.5 *
              (1 - Math.cos(2 * Math.PI * phase))
          const stdDev = options.noiseLevel ?? DEFAULT_ACCENT_NOISE
          const jitterFactor = 1 + nextGaussian(rand) * stdDev * REALTIME_NOISE_MULTIPLIER_SCALE
          pressure = pt.pressure * wave * jitterFactor
          break
        }
      }

      return {
        ...pt,
        pressure: clamp(pressure, MIN_EMULATED_PRESSURE, MAX_EMULATED_PRESSURE),
      }
    })
  }
}

/**
 * ストローク完了後に全長をもとに滑らかな入り抜き筆圧プロファイルを適用する。
 */
export function applySmoothTaperedPressure(
  points: readonly PointerRawPoint[],
  options?: Pick<PressureEmulationOptions, 'taperRatio'>
): PointerRawPoint[] {
  const count = points.length
  if (count === 0) {
    return []
  }

  const [taperInRatio, taperOutRatio] = options?.taperRatio ?? DEFAULT_EMULATION_TAPER_RATIO
  const arcLengths = computeCumulativeArcLengths(points)
  const totalLength = arcLengths[count - 1]

  return points.map((pt, idx) => {
    const t =
      totalLength > 1e-4
        ? arcLengths[idx] / totalLength
        : count > 1
          ? idx / (count - 1)
          : 0.5

    const pressure = smoothTaperedCurve(t, taperInRatio, taperOutRatio)
    return {
      ...pt,
      pressure: clamp(pressure, MIN_EMULATED_PRESSURE, MAX_EMULATED_PRESSURE),
    }
  })
}
