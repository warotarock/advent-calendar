import { describe, expect, it } from 'vitest'
import {
  emulateStrokePressure,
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

describe('emulateStrokePressure', () => {
  it('generates reproducible pressure curves for different patterns', () => {
    const base: PointerRawPoint[] = []
    for (let i = 0; i <= 20; i++) {
      base.push(createPoint(i * 10, 0, 0.5, i))
    }

    const smooth = emulateStrokePressure(base, { pattern: 'smooth-tapered' })
    expect(smooth[0].pressure).toBeLessThan(smooth[10].pressure)
    expect(smooth[20].pressure).toBeLessThan(smooth[10].pressure)

    const jitterA = emulateStrokePressure(base, { pattern: 'mild-jitter', seed: 42 })
    const jitterB = emulateStrokePressure(base, { pattern: 'mild-jitter', seed: 42 })
    expect(jitterA).toEqual(jitterB)

    const constantCustom = emulateStrokePressure(base, {
      pattern: 'constant',
      constantPressure: 0.35,
    })
    expect(constantCustom[5].pressure).toBeCloseTo(0.35, 3)

    const zeroNoise = emulateStrokePressure(base, {
      pattern: 'mild-jitter',
      noiseLevel: 0,
    })
    expect(zeroNoise).toEqual(smooth)
  })
})
