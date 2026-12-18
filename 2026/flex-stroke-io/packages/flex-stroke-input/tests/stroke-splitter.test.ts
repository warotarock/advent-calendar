import { describe, expect, it } from 'vitest'
import {
  evaluateLinearSegment,
  PointerRawPoint,
  splitStrokeAtCorners,
  StrokeSplitter,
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

describe('evaluateLinearSegment', () => {
  it('identifies straight segment as reliable', () => {
    const points: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(20, 0.2),
      createPoint(40, -0.1),
      createPoint(60, 0),
    ]

    const result = evaluateLinearSegment(points, 0, 3, 16.0)
    expect(result.isReliable).toBe(true)
    expect(result.maxPerpendicularDeviation).toBeLessThan(1.0)
  })

  it('identifies curved segment as not reliable', () => {
    const points: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(10, 10),
      createPoint(20, 30),
      createPoint(30, 60),
    ]

    const result = evaluateLinearSegment(points, 0, 3, 16.0)
    expect(result.isReliable).toBe(false)
  })
})

describe('splitStrokeAtCorners', () => {
  it('does not split a straight stroke', () => {
    const straight: PointerRawPoint[] = [
      createPoint(10, 10),
      createPoint(30, 10),
      createPoint(50, 10),
      createPoint(70, 10),
    ]

    const result = splitStrokeAtCorners(straight)
    expect(result.strokes.length).toBe(1)
    expect(result.corners.length).toBe(0)
  })

  it('splits an L-shaped stroke with bevelled corner points and estimates intersection', () => {
    // 縦直線 (50, 10) -> (50, 85)
    // 2頂点による面取り角: (50, 88) で約63.5°、(54, 90) で約26.5°（合計90.0°）
    // 横直線 (75, 90) -> (150, 90)
    const stroke: PointerRawPoint[] = [
      createPoint(50, 10),
      createPoint(50, 30),
      createPoint(50, 50),
      createPoint(50, 70),
      createPoint(50, 85),
      createPoint(50, 88, 0.8), // 面取り頂点1
      createPoint(54, 90, 0.9), // 面取り頂点2
      createPoint(75, 90),
      createPoint(95, 90),
      createPoint(115, 90),
      createPoint(135, 90),
      createPoint(150, 90),
    ]

    const result = splitStrokeAtCorners(stroke, {
      minCornerAngleDeg: 80.0,
      maxCornerVertexCount: 2,
      deviceScaleOptions: { baseUnitPx: 16.0 },
    })

    expect(result.corners.length).toBe(1)
    expect(result.strokes.length).toBe(2)

    const corner = result.corners[0]
    expect(corner.cornerType).toBe('multi-vertex')
    expect(corner.isIntersectionFitted).toBe(true)

    // 縦直線 x=50 と 横直線 y=90 の交点 (50, 90) に極めて近い位置が推定されること
    expect(corner.cornerPoint.x).toBeCloseTo(50, 0)
    expect(corner.cornerPoint.y).toBeCloseTo(90, 0)

    // 筆圧の最大値 0.9 が継承されていること
    expect(corner.cornerPoint.pressure).toBe(0.9)

    // ストローク1の終点とストローク2の始点が同一の推定交点であること
    const stroke1 = result.strokes[0]
    const stroke2 = result.strokes[1]
    const lastPtOfStroke1 = stroke1[stroke1.length - 1]
    const firstPtOfStroke2 = stroke2[0]

    expect(lastPtOfStroke1.x).toBe(corner.cornerPoint.x)
    expect(lastPtOfStroke1.y).toBe(corner.cornerPoint.y)
    expect(firstPtOfStroke2.x).toBe(corner.cornerPoint.x)
    expect(firstPtOfStroke2.y).toBe(corner.cornerPoint.y)
  })

  it('splits at an exact single-vertex sharp turn (e.g. 150 deg V-shape) without fitting line intersections', () => {
    // 左上 (20, 20) -> 最下点 (50, 120) -> 右上 (80, 20)
    // 最下点 (50, 120) で単一頂点として急激に反転（約140度以上の屈曲）
    const vStroke: PointerRawPoint[] = [
      createPoint(20, 20),
      createPoint(30, 50),
      createPoint(40, 85),
      createPoint(50, 120), // 単一頂点の鋭利な角
      createPoint(60, 85),
      createPoint(70, 50),
      createPoint(80, 20),
    ]

    const result = splitStrokeAtCorners(vStroke, {
      minCornerAngleDeg: 90.0,
      deviceScaleOptions: { baseUnitPx: 16.0 },
    })

    expect(result.corners.length).toBe(1)
    const corner = result.corners[0]
    expect(corner.cornerType).toBe('single-vertex')
    expect(corner.isIntersectionFitted).toBe(false)

    // 実測頂点 (50, 120) と全く同じ座標で分割されること（ズレがないこと）
    expect(corner.cornerPoint.x).toBe(50)
    expect(corner.cornerPoint.y).toBe(120)

    expect(result.strokes.length).toBe(2)
    const stroke1 = result.strokes[0]
    const stroke2 = result.strokes[1]

    expect(stroke1.map((p) => [p.x, p.y])).toEqual([
      [20, 20],
      [30, 50],
      [40, 85],
      [50, 120],
    ])
    expect(stroke2.map((p) => [p.x, p.y])).toEqual([
      [50, 120],
      [60, 85],
      [70, 50],
      [80, 20],
    ])
  })

  it('treats a smooth multi-vertex round curve (>=3 vertices) as an arc and ignores it when maxCornerVertexCount=2', () => {
    // 密な円弧状のUターンストローク（曲がり区間が4頂点、各セグメント5px程度）
    const arcStroke: PointerRawPoint[] = [
      createPoint(85, 140),
      createPoint(85, 120),
      createPoint(85, 100), // 直線終わり
      createPoint(87, 92),  // 円弧頂点1 (約25°)
      createPoint(92, 87),  // 円弧頂点2 (約35°)
      createPoint(100, 86), // 円弧頂点3 (約35°)
      createPoint(107, 88), // 円弧頂点4 (約35°)
      createPoint(112, 95), // 円弧終わり
      createPoint(115, 110),
      createPoint(115, 130),
      createPoint(115, 150),
    ]

    // maxCornerVertexCount = 2 の場合: 2頂点では閾値(90°)に達しないため円弧として扱われ分割されない
    const resultDefault = splitStrokeAtCorners(arcStroke, {
      minCornerAngleDeg: 80.0,
      maxCornerVertexCount: 2,
      deviceScaleOptions: { baseUnitPx: 16.0 },
    })
    expect(resultDefault.corners.length).toBe(0)
    expect(resultDefault.strokes.length).toBe(1)

    // maxCornerVertexCount = 5 の場合 (adjacent-turn): 4頂点の累積で閾値を超えるため分割される
    const resultLoose = splitStrokeAtCorners(arcStroke, {
      detectionMode: 'adjacent-turn',
      minCornerAngleDeg: 80.0,
      maxCornerVertexCount: 5,
      deviceScaleOptions: { baseUnitPx: 16.0 },
    })
    expect(resultLoose.corners.length).toBe(1)
    expect(resultLoose.strokes.length).toBe(2)
  })

  it('works via StrokeSplitter class instance', () => {
    const splitter = new StrokeSplitter({
      minCornerAngleDeg: 85.0,
    })

    const stroke: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(50, 0),
      createPoint(50, 50),
    ]

    const result = splitter.split(stroke)
    expect(result.strokes.length).toBe(2)
    expect(result.corners.length).toBe(1)
  })
})
