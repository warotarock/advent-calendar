import { describe, expect, it } from 'vitest'
import {
  analyzeGeometricCorners,
  detectCorners,
  PointerRawPoint,
  splitStrokeAtCorners,
} from '../src'

function createPoint(
  x: number,
  y: number,
  pressure = 0.5,
  timestamp = 1000
): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp,
    pointerType: 'pen',
  }
}

describe('arc-five-point geometric corner detector', () => {
  it('detects sharp V-corner and selects chord-peak vertex', () => {
    const points: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      points.push(createPoint(i * 4, i * 8)) // (0,0) -> (40,80)
    }
    for (let i = 1; i <= 10; i++) {
      points.push(createPoint(40 + i * 4, 80 - i * 8)) // (40,80) -> (80,0)
    }

    const res = analyzeGeometricCorners(points, 16.0, {
      minCornerAngleDeg: 80.0,
      arcFivePoint: { sampleDistance: 12.0, localCentroidRadius: 0 },
    })

    expect(res.splitClusters.length).toBe(1)
    expect(res.splitClusters[0].peakIndex).toBe(10)
    expect(res.protectionWeights[10]).toBeCloseTo(1.0, 4)
    expect(res.barrierIndices).toContain(10)
    expect(res.corners.length).toBe(1)
    expect(res.corners[0].cornerPoint.x).toBeCloseTo(40, 1)
    expect(res.corners[0].cornerPoint.y).toBeCloseTo(80, 1)
  })

  it('rejects smooth circular U-arc via leg linearity condition', () => {
    const points: PointerRawPoint[] = []
    const radius = 35
    const steps = 40
    for (let i = 0; i <= steps; i++) {
      const theta = Math.PI - (i / steps) * Math.PI
      points.push(createPoint(50 + Math.cos(theta) * radius, 50 + Math.sin(theta) * radius))
    }

    const res = analyzeGeometricCorners(points, 16.0, {
      minCornerAngleDeg: 70.0,
      arcFivePoint: { sampleDistance: 12.0 },
    })

    expect(res.splitClusters.length).toBe(0)
    expect(res.corners.length).toBe(0)
  })

  it('detects L-shaped bevelled corner and fits incoming/outgoing line intersection when enabled', () => {
    const stroke: PointerRawPoint[] = [
      createPoint(50, 10),
      createPoint(50, 30),
      createPoint(50, 50),
      createPoint(50, 70),
      createPoint(50, 85),
      createPoint(50, 88, 0.8),
      createPoint(54, 90, 0.9),
      createPoint(75, 90),
      createPoint(95, 90),
      createPoint(115, 90),
      createPoint(135, 90),
      createPoint(150, 90),
    ]

    const splitRes = splitStrokeAtCorners(stroke, {
      detectionMode: 'arc-five-point',
      minCornerAngleDeg: 80.0,
      deviceScaleOptions: { baseUnitPx: 16.0 },
      arcFivePoint: {
        sampleDistance: 12.0,
        localCentroidRadius: 0,
        enableIntersectionFitting: true,
      },
    })

    expect(splitRes.corners.length).toBe(1)
    expect(splitRes.strokes.length).toBe(2)
    expect(splitRes.corners[0].isIntersectionFitted).toBe(true)
    expect(splitRes.corners[0].cornerPoint.x).toBeCloseTo(50, 0)
    expect(splitRes.corners[0].cornerPoint.y).toBeCloseTo(90, 0)
  })

  it('falls back to chord-peak vertex when intersection fitting is disabled', () => {
    const stroke: PointerRawPoint[] = [
      createPoint(50, 10),
      createPoint(50, 30),
      createPoint(50, 50),
      createPoint(50, 70),
      createPoint(50, 85),
      createPoint(50, 88),
      createPoint(54, 90),
      createPoint(75, 90),
      createPoint(95, 90),
      createPoint(115, 90),
      createPoint(135, 90),
      createPoint(150, 90),
    ]

    const corners = detectCorners(stroke, 16.0, {
      detectionMode: 'arc-five-point',
      minCornerAngleDeg: 80.0,
      arcFivePoint: {
        sampleDistance: 12.0,
        localCentroidRadius: 0,
        enableIntersectionFitting: false,
      },
    })

    expect(corners.length).toBe(1)
    expect(corners[0].isIntersectionFitted).toBe(false)
    expect([88, 90]).toContain(corners[0].cornerPoint.y)
  })

  it('protects moderate turns (e.g. 50 deg) in protectionWeights without splitting at 90 deg', () => {
    const points: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      points.push(createPoint(i * 5, 0))
    }
    const rad = (50 * Math.PI) / 180
    for (let i = 1; i <= 10; i++) {
      points.push(createPoint(50 + i * 5 * Math.cos(rad), i * 5 * Math.sin(rad)))
    }

    const res = analyzeGeometricCorners(points, 16.0, {
      minCornerAngleDeg: 90.0,
      arcFivePoint: {
        sampleDistance: 12.0,
        localCentroidRadius: 0,
        protectStartAngleDeg: 35.0,
        protectFullAngleDeg: 65.0,
      },
    })

    expect(res.corners.length).toBe(0)
    expect(res.protectionClusters.length).toBe(1)
    expect(res.protectionWeights[10]).toBeGreaterThan(0.4)
  })

  it('detects tight opposite-sign zigzag corners separately via short-scale fallback', () => {
    // 短い18px間隔の Z 字連続角（2d=24px に別角が入るケース）
    const points: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(15, 0),
      createPoint(30, 0), // 角1 (+90°)
      createPoint(30, 9),
      createPoint(30, 18), // 角2 (-90°)
      createPoint(45, 18),
      createPoint(60, 18),
    ]

    const res = analyzeGeometricCorners(points, 16.0, {
      minCornerAngleDeg: 75.0,
      arcFivePoint: {
        sampleDistance: 12.0,
        localCentroidRadius: 0,
        enableShortScaleFallback: true,
        shortScaleFactor: 0.5,
        enableIntersectionFitting: false,
      },
    })

    expect(res.corners.length).toBe(2)
    expect(res.corners[0].cornerPoint.x).toBe(30)
    expect(res.corners[0].cornerPoint.y).toBe(0)
    expect(res.corners[1].cornerPoint.x).toBe(30)
    expect(res.corners[1].cornerPoint.y).toBe(18)
  })

  it('does not swallow intermediate curve/loop vertices between two corners', () => {
    // 角1 (100, 100) -> 大きな時計回りループ（各頂点 > 4° の同方向カーブ）-> 角2（面取り角）-> 終端
    const pts: PointerRawPoint[] = [
      createPoint(180, 40),
      createPoint(140, 70),
      createPoint(100, 100), // 角1
    ]
    const cx = 140
    const cy = 170
    const radius = 80
    // 上部から時計回りに約270°の円弧点列（(100, 100) 付近から (70, 210) 付近まで）
    const arcSteps = 18
    for (let i = 1; i <= arcSteps; i++) {
      const theta = -Math.PI * 0.75 + (i / arcSteps) * (Math.PI * 1.35)
      pts.push(createPoint(cx + Math.cos(theta) * radius, cy + Math.sin(theta) * radius))
    }
    const lastArc = pts[pts.length - 1]
    // 面取り角（各頂点 < 70°、合計 ~95°）
    pts.push(createPoint(lastArc.x + 2, lastArc.y - 12))
    pts.push(createPoint(lastArc.x + 6, lastArc.y - 16))
    pts.push(createPoint(lastArc.x + 24, lastArc.y - 4))

    const splitRes = splitStrokeAtCorners(pts, {
      detectionMode: 'arc-five-point',
      minCornerAngleDeg: 70.0,
      deviceScaleOptions: { baseUnitPx: 16.0 },
    })

    // 中間セグメント（ループ部分）の頂点が消滅して直線にならないこと
    expect(splitRes.strokes.length).toBeGreaterThanOrEqual(3)
    expect(splitRes.strokes[1].length).toBeGreaterThan(10)
  })

  it('keeps separated same-sign corners distinct even with 0 or 1 intermediate vertex on a straight edge', () => {
    // 右上角 (200, 60) -> 上辺途中のわずかな 5° ブレ頂点 (150, 62) -> 左上角 (80, 60) -> 三角形下端 (120, 140)
    const withWobble: PointerRawPoint[] = [
      createPoint(210, 140),
      createPoint(200, 60), // 右上角（反時計回り）
      createPoint(150, 62), // 途中の約5°ブレ頂点
      createPoint(80, 60),  // 左上角（反時計回り）
      createPoint(120, 140),
    ]

    const res1 = splitStrokeAtCorners(withWobble, {
      detectionMode: 'arc-five-point',
      minCornerAngleDeg: 70.0,
      deviceScaleOptions: { baseUnitPx: 16.0 },
    })

    expect(res1.corners.length).toBe(2)
    expect(res1.corners[0].cornerPoint.x).toBeCloseTo(200, 1)
    expect(res1.corners[0].cornerPoint.y).toBeCloseTo(60, 1)
    expect(res1.corners[1].cornerPoint.x).toBeCloseTo(80, 1)
    expect(res1.corners[1].cornerPoint.y).toBeCloseTo(60, 1)

    // 間に頂点がない矩形（隣接する 2 頂点が両方とも角候補）でも別々の角として検出されること
    const rectNoGap: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(100, 0),
      createPoint(100, 100),
      createPoint(0, 100),
    ]

    const res2 = splitStrokeAtCorners(rectNoGap, {
      detectionMode: 'arc-five-point',
      minCornerAngleDeg: 70.0,
      deviceScaleOptions: { baseUnitPx: 16.0 },
    })

    expect(res2.corners.length).toBe(2)
    expect(res2.strokes.length).toBe(3)
    expect(res2.corners[0].cornerPoint.x).toBeCloseTo(100, 1)
    expect(res2.corners[0].cornerPoint.y).toBeCloseTo(0, 1)
    expect(res2.corners[1].cornerPoint.x).toBeCloseTo(100, 1)
    expect(res2.corners[1].cornerPoint.y).toBeCloseTo(100, 1)
  })
})
