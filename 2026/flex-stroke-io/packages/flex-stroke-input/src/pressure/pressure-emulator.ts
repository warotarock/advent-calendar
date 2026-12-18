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
 * テストおよび筆圧非対応デバイス（マウス等）での検証向けに、
 * ストローク点列へ擬似的な筆圧プロファイルを付与する。
 *
 * @param points 入力点列
 * @param options エミュレーション設定
 * @returns 筆圧がエミュレートされた新しい点列
 */
export function emulateStrokePressure(
  points: readonly PointerRawPoint[],
  options: PressureEmulationOptions
): PointerRawPoint[] {
  const count = points.length
  if (count === 0 || options.pattern === 'raw') {
    return points.map((p) => ({ ...p }))
  }

  const rand = createSeededRandom(options.seed ?? DEFAULT_EMULATION_SEED)
  const constantPressure = clamp(
    options.constantPressure ?? DEFAULT_CONSTANT_PRESSURE,
    0.02,
    1.0
  )
  const spikeProbability = clamp(
    options.spikeProbability ?? DEFAULT_SPIKE_PROBABILITY,
    0,
    1
  )
  const [taperInRatio, taperOutRatio] = options.taperRatio ?? DEFAULT_EMULATION_TAPER_RATIO

  const arcLengths = computeCumulativeArcLengths(points)
  const totalLength = arcLengths[count - 1]

  return points.map((pt, idx) => {
    const t =
      totalLength > 1e-4
        ? arcLengths[idx] / totalLength
        : count > 1
          ? idx / (count - 1)
          : 0.5

    let pressure = pt.pressure

    switch (options.pattern) {
      case 'constant':
        pressure = constantPressure
        break

      case 'smooth-tapered':
        pressure = smoothTaperedCurve(t, taperInRatio, taperOutRatio)
        break

      case 'mild-jitter': {
        const base = smoothTaperedCurve(t, taperInRatio, taperOutRatio)
        const stdDev = options.noiseLevel ?? DEFAULT_MILD_JITTER_NOISE
        const noise = nextGaussian(rand) * stdDev
        pressure = base + noise
        break
      }

      case 'severe-noise': {
        const base = smoothTaperedCurve(t, taperInRatio, taperOutRatio)
        const stdDev = options.noiseLevel ?? DEFAULT_SEVERE_NOISE
        const noise = nextGaussian(rand) * stdDev
        // 偶発的なスパイク（跳ね・抜け）を混入
        const spike = rand() < spikeProbability ? (rand() < 0.5 ? -0.3 : 0.25) : 0
        pressure = base + noise + spike
        break
      }

      case 'mid-accent': {
        const base = smoothTaperedCurve(t, taperInRatio, taperOutRatio) * 0.55
        // 中盤（0.42 ～ 0.58）に急峻な筆圧の盛り上がりを作る
        const accent = t >= 0.42 && t <= 0.58 ? 0.45 : 0
        const stdDev = options.noiseLevel ?? DEFAULT_ACCENT_NOISE
        const jitter = nextGaussian(rand) * stdDev
        pressure = base + accent + jitter
        break
      }
    }

    return {
      ...pt,
      pressure: clamp(pressure, 0.02, 1.0),
    }
  })
}
