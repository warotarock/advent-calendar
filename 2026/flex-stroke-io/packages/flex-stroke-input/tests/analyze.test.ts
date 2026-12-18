import { describe, expect, it } from 'vitest'
import { evaluateSimpleStroke, isSimpleStroke, PointerRawPoint } from '../src'

function createPoint(x: number, y: number, pressure = 0.5, idx = 0): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp: 1000 + idx * 10,
    pointerType: 'pen',
  }
}

describe('evaluateSimpleStroke & isSimpleStroke', () => {
  it('identifies a straight line and a smooth circular arc as simple strokes', () => {
    const line: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      line.push(createPoint(i * 20, 0, 0.5, i))
    }
    expect(isSimpleStroke(line)).toBe(true)

    // 半径150の90度円弧
    const arc: PointerRawPoint[] = []
    for (let i = 0; i <= 15; i++) {
      const angle = (i / 15) * (Math.PI / 2)
      arc.push(createPoint(Math.cos(angle) * 150, Math.sin(angle) * 150, 0.5, i))
    }
    const res = evaluateSimpleStroke(arc)
    expect(res.isSimple).toBe(true)
    expect(res.passedCurvature).toBe(true)
    expect(res.passedNoCorners).toBe(true)
    expect(res.passedNoSelfIntersection).toBe(true)
  })

  it('rejects a stroke with a 90-degree corner unless checkNoCorners is disabled', () => {
    const corner: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(50, 0, 0.5, 1),
      createPoint(100, 0, 0.5, 2),
      createPoint(100, 50, 0.5, 3),
      createPoint(100, 100, 0.5, 4),
    ]

    const defaultResult = evaluateSimpleStroke(corner)
    expect(defaultResult.passedNoCorners).toBe(false)
    expect(defaultResult.isSimple).toBe(false)

    const relaxedResult = evaluateSimpleStroke(corner, {
      checkNoCorners: false,
      checkCurvature: false,
    })
    expect(relaxedResult.passedNoCorners).toBe(true)
    expect(relaxedResult.isSimple).toBe(true)
  })

  it('rejects a self-intersecting stroke unless checkNoSelfIntersection is disabled', () => {
    const crossing: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(100, 100, 0.5, 1),
      createPoint(100, 0, 0.5, 2),
      createPoint(0, 100, 0.5, 3),
    ]

    const res1 = evaluateSimpleStroke(crossing)
    expect(res1.passedNoSelfIntersection).toBe(false)
    expect(res1.isSimple).toBe(false)

    const res2 = evaluateSimpleStroke(crossing, {
      checkNoSelfIntersection: false,
      checkNoCorners: false,
      checkCurvature: false,
    })
    expect(res2.passedNoSelfIntersection).toBe(true)
    expect(res2.isSimple).toBe(true)
  })

  it('respects custom curvature and direction consistency thresholds', () => {
    const sCurve: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      const x = i * 20
      const y = Math.sin((i / 10) * Math.PI * 2) * 40
      sCurve.push(createPoint(x, y, 0.7, i))
    }

    const defaultEval = evaluateSimpleStroke(sCurve)
    expect(defaultEval.passedCurvature).toBe(false)

    const relaxedEval = evaluateSimpleStroke(sCurve, {
      minDirectionConsistency: 0.0,
      maxCurvatureVariation: 5.0,
    })
    expect(relaxedEval.passedCurvature).toBe(true)
  })
})
