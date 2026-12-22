import { describe, expect, it } from 'vitest'
import {
  applySmoothTaperedPressure,
  createRealtimePressureEmulator,
  filterPressureBilateral,
  PointerRawPoint,
} from '../src'

function createPoint(x: number, y: number, pressure = 0.5, idx = 0): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp: 1000 + idx * 10,
    pointerType: 'pen',
  }
}

describe('filterPressureBilateral', () => {
  it('smooths local pressure jitter while keeping stroke geometry intact', () => {
    const noisy: PointerRawPoint[] = []
    for (let i = 0; i < 21; i++) {
      const jitter = i % 2 === 0 ? 0.08 : -0.08
      noisy.push(createPoint(i * 10, 0, 0.5 + jitter, i))
    }

    const smoothed = filterPressureBilateral(noisy, {
      spatialSigma: 18,
      rangeSigma: 0.25,
    })

    expect(smoothed.length).toBe(noisy.length)
    for (let i = 3; i < 18; i++) {
      expect(Math.abs(smoothed[i].pressure - 0.5)).toBeLessThan(0.03)
      expect(smoothed[i].x).toBe(noisy[i].x)
      expect(smoothed[i].y).toBe(noisy[i].y)
    }
  })

  it('preserves sharp pressure step edges when rangeSigma is small', () => {
    const step: PointerRawPoint[] = []
    for (let i = 0; i < 20; i++) {
      const p = i < 10 ? 0.2 : 0.9
      step.push(createPoint(i * 8, 0, p, i))
    }

    const filtered = filterPressureBilateral(step, {
      spatialSigma: 16,
      rangeSigma: 0.1,
    })

    expect(filtered[9].pressure).toBeLessThan(0.25)
    expect(filtered[10].pressure).toBeGreaterThan(0.85)
  })
})

describe('pressure emulator', () => {
  it('createRealtimePressureEmulator matches step-by-step and batch execution with the same seed', () => {
    const base: PointerRawPoint[] = []
    for (let i = 0; i < 30; i++) {
      base.push(createPoint(i * 8, 0, 0.6, i))
    }

    const patterns = ['constant', 'mild-jitter', 'severe-noise', 'mid-accent'] as const
    for (const pattern of patterns) {
      const batchEmulator = createRealtimePressureEmulator({
        pattern,
        seed: 42,
        constantPressure: 0.75,
        accentPeriod: 100,
      })
      const batchResult = batchEmulator(base)

      const stepEmulator = createRealtimePressureEmulator({
        pattern,
        seed: 42,
        constantPressure: 0.75,
        accentPeriod: 100,
      })
      const stepResult: PointerRawPoint[] = []
      for (const pt of base) {
        stepResult.push(...stepEmulator([pt]))
      }

      expect(stepResult).toHaveLength(batchResult.length)
      for (let i = 0; i < batchResult.length; i++) {
        expect(stepResult[i].pressure).toBeCloseTo(batchResult[i].pressure, 12)
      }
    }
  })

  it('keeps original pressure in realtime for raw/smooth-tapered and modulates other patterns within [0.02, 1.0]', () => {
    const base: PointerRawPoint[] = []
    for (let i = 0; i < 40; i++) {
      base.push(createPoint(i * 10, 0, 0.5, i))
    }

    for (const pattern of ['raw', 'smooth-tapered'] as const) {
      const out = createRealtimePressureEmulator({ pattern, seed: 1 })(base)
      for (const pt of out) {
        expect(pt.pressure).toBeCloseTo(0.5, 12)
      }
    }

    const constantOut = createRealtimePressureEmulator({
      pattern: 'constant',
      constantPressure: 0.35,
    })(base)
    expect(constantOut[5].pressure).toBeCloseTo(0.35, 3)

    for (const pattern of ['mild-jitter', 'severe-noise', 'mid-accent'] as const) {
      const out = createRealtimePressureEmulator({ pattern, seed: 999 })(base)
      expect(out).toHaveLength(base.length)
      for (const pt of out) {
        expect(pt.pressure).toBeGreaterThanOrEqual(0.02)
        expect(pt.pressure).toBeLessThanOrEqual(1.0)
      }
      const unique = new Set(out.map((p) => p.pressure.toFixed(4)))
      expect(unique.size).toBeGreaterThan(1)
    }
  })

  it('applySmoothTaperedPressure generates tapered pressure across total stroke length', () => {
    const base: PointerRawPoint[] = []
    for (let i = 0; i <= 20; i++) {
      base.push(createPoint(i * 10, 0, 0.5, i))
    }

    const smooth = applySmoothTaperedPressure(base)
    expect(smooth).toHaveLength(base.length)
    expect(smooth[0].pressure).toBeLessThan(smooth[10].pressure)
    expect(smooth[20].pressure).toBeLessThan(smooth[10].pressure)
    expect(smooth[10].pressure).toBeCloseTo(0.8, 5)
  })
})
