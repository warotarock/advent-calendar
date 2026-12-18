import { describe, expect, it } from 'vitest'
import {
  PointerRawPoint,
  ramerDouglasPeuckerIndices,
  smoothStrokePoints,
  smoothStrokePointsWithAnalysis,
} from '../src'

function createPoint(x: number, y: number, idx = 0): PointerRawPoint {
  return {
    x,
    y,
    pressure: 0.5,
    timestamp: 1000 + idx * 16,
    pointerType: 'pen',
  }
}

describe('arc-length Taubin smoother with corner protection', () => {
  it('reduces high-frequency jitter along a straight line while fixing endpoints', () => {
    const jittered: PointerRawPoint[] = []
    for (let i = 0; i <= 40; i++) {
      const yNoise = i === 0 || i === 40 ? 0 : i % 2 === 0 ? 1.8 : -1.8
      jittered.push(createPoint(i * 3, 50 + yNoise, i))
    }

    const smoothed = smoothStrokePoints(jittered, {
      spatialSigma: 6.0,
      iterations: 3,
      maxDisplacement: 3.0,
      cornerProtection: { enabled: false },
    })

    expect(smoothed[0]).toEqual(jittered[0])
    expect(smoothed[smoothed.length - 1]).toEqual(jittered[jittered.length - 1])

    const rawMae =
      jittered.slice(2, -2).reduce((acc, p) => acc + Math.abs(p.y - 50), 0) /
      (jittered.length - 4)
    const smoothMae =
      smoothed.slice(2, -2).reduce((acc, p) => acc + Math.abs(p.y - 50), 0) /
      (smoothed.length - 4)

    expect(smoothMae).toBeLessThan(rawMae * 0.35)
  })

  it('prevents significant circular arc shrinkage via Taubin inflation step', () => {
    const radius = 80
    const arc: PointerRawPoint[] = []
    for (let i = 0; i <= 50; i++) {
      const theta = (i / 50) * Math.PI
      arc.push(createPoint(100 + Math.cos(theta) * radius, 100 + Math.sin(theta) * radius, i))
    }

    const smoothed = smoothStrokePoints(arc, {
      spatialSigma: 6.0,
      iterations: 3,
      maxDisplacement: 5.0,
      cornerProtection: { enabled: true },
    })

    let maxRadialError = 0
    for (const pt of smoothed) {
      const r = Math.hypot(pt.x - 100, pt.y - 100)
      maxRadialError = Math.max(maxRadialError, Math.abs(r - radius))
    }
    expect(maxRadialError).toBeLessThan(1.0)
  })

  it('preserves sharp corner peak and blocks smoothing across corner barrier', () => {
    const stroke: PointerRawPoint[] = []
    // 左辺（わずかなジッターあり）-> (100, 100) 急角 -> 右辺（わずかなジッターあり）
    for (let i = 0; i < 20; i++) {
      const jitter = i === 0 ? 0 : i % 2 === 0 ? 0.6 : -0.6
      stroke.push(createPoint(i * 5 + jitter, i * 5 - jitter, i))
    }
    const cornerIdx = 20
    stroke.push(createPoint(100, 100, cornerIdx))
    for (let i = 1; i <= 20; i++) {
      const jitter = i === 20 ? 0 : i % 2 === 0 ? 0.6 : -0.6
      stroke.push(createPoint(100 + i * 5 + jitter, 100 - i * 5 + jitter, cornerIdx + i))
    }

    const res = smoothStrokePointsWithAnalysis(stroke, {
      spatialSigma: 8.0,
      iterations: 3,
      maxDisplacement: 3.0,
      cornerProtection: {
        enabled: true,
        blockAcrossBarriers: true,
        arcFivePoint: { sampleDistance: 12.0, localCentroidRadius: 0 },
      },
    })

    expect(res.barrierIndices).toContain(cornerIdx)
    // 角の頂点自体は動かない
    expect(res.points[cornerIdx].x).toBe(100)
    expect(res.points[cornerIdx].y).toBe(100)
    // 角の直前・直後の点も反対辺に引き込まれない（y <= 100 を保つ）
    expect(res.points[cornerIdx - 1].y).toBeLessThanOrEqual(100)
    expect(res.points[cornerIdx + 1].y).toBeLessThanOrEqual(100)
  })

  it('clamps displacement strictly within maxDisplacement', () => {
    const pts: PointerRawPoint[] = [
      createPoint(0, 0, 0),
      createPoint(10, 0, 1),
      createPoint(20, 10, 2), // 外れスパイク
      createPoint(30, 0, 3),
      createPoint(40, 0, 4),
    ]

    const smoothed = smoothStrokePoints(pts, {
      spatialSigma: 12.0,
      iterations: 4,
      maxDisplacement: 1.5,
      cornerProtection: { enabled: false },
    })

    for (let i = 0; i < pts.length; i++) {
      const dist = Math.hypot(smoothed[i].x - pts[i].x, smoothed[i].y - pts[i].y)
      expect(dist).toBeLessThanOrEqual(1.5 + 1e-6)
    }
  })

  it('keeps forcedKeepIndices intact in ramerDouglasPeuckerIndices', () => {
    const line: PointerRawPoint[] = [
      createPoint(0, 0, 0),
      createPoint(25, 0.2, 1),
      createPoint(50, 0.4, 2),
      createPoint(75, 0.1, 3),
      createPoint(100, 0, 4),
    ]
    const forced = new Set<number>([2])
    const indices = ramerDouglasPeuckerIndices(line, 2.0, forced)
    expect(indices).toEqual([0, 2, 4])
  })
})
