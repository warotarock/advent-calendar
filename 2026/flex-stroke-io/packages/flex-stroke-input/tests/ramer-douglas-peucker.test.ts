import { describe, expect, it } from 'vitest'
import {
  PointerRawPoint,
  ramerDouglasPeucker,
  RamerDouglasPeuckerPreprocessor,
  StrokePreprocessor,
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

describe('ramerDouglasPeucker', () => {
  it('returns exact points when count is 2 or fewer', () => {
    expect(ramerDouglasPeucker([], 1.0)).toEqual([])

    const single = [createPoint(10, 20)]
    expect(ramerDouglasPeucker(single, 1.0)).toEqual(single)

    const twoPoints = [createPoint(0, 0), createPoint(100, 100)]
    expect(ramerDouglasPeucker(twoPoints, 1.0)).toEqual(twoPoints)
  })

  it('decimates colinear intermediate points on a straight line', () => {
    const line: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(25, 0),
      createPoint(50, 0),
      createPoint(75, 0),
      createPoint(100, 0),
    ]

    const decimated = ramerDouglasPeucker(line, 1.0)
    expect(decimated.length).toBe(2)
    expect(decimated[0]).toBe(line[0])
    expect(decimated[1]).toBe(line[4])
  })

  it('keeps sharp peak when distance exceeds epsilon', () => {
    const triangle: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(25, 14), // 線分 (0,0)-(50,30) に近い点（垂直距離は約 0.86）
      createPoint(50, 30), // ピーク（線分 (0,0)-(100,0) からの垂直距離は 30）
      createPoint(75, 14), // 線分 (50,30)-(100,0) に近い点（垂直距離は約 0.86）
      createPoint(100, 0),
    ]

    // epsilon = 5 の場合、ピーク(50, 30)は残り、(25, 14)と(75, 14)は間引かれる
    const result1 = ramerDouglasPeucker(triangle, 5.0)
    expect(result1.length).toBe(3)
    expect(result1.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [50, 30],
      [100, 0],
    ])

    // epsilon = 35 の場合、すべての内部点が間引かれる
    const result2 = ramerDouglasPeucker(triangle, 35.0)
    expect(result2.length).toBe(2)
    expect(result2.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [100, 0],
    ])
  })

  it('preserves point attributes such as pressure and timestamp', () => {
    const points: PointerRawPoint[] = [
      createPoint(0, 0, 0.2, 100),
      createPoint(50, 40, 0.8, 150),
      createPoint(100, 0, 0.4, 200),
    ]

    const result = ramerDouglasPeucker(points, 2.0)
    expect(result.length).toBe(3)
    expect(result[1].pressure).toBe(0.8)
    expect(result[1].timestamp).toBe(150)
    expect(result[1].pointerType).toBe('pen')
  })

  it('handles coincident start and end points (closed loop)', () => {
    const loop: PointerRawPoint[] = [
      createPoint(0, 0),
      createPoint(50, 0),
      createPoint(50, 50),
      createPoint(0, 50),
      createPoint(0, 0), // 始点と同座標
    ]

    const result = ramerDouglasPeucker(loop, 2.0)
    expect(result.length).toBe(5)
  })
})

describe('RamerDouglasPeuckerPreprocessor', () => {
  it('implements StrokePreprocessor interface', () => {
    const processor: StrokePreprocessor = new RamerDouglasPeuckerPreprocessor({
      epsilon: 3.0,
    })

    expect(processor.id).toBe('ramer-douglas-peucker')
    expect(processor.name).toBe('Ramer–Douglas–Peucker')

    const points = [
      createPoint(0, 0),
      createPoint(20, 0.5),
      createPoint(40, 0),
    ]
    const decimated = processor.process(points)
    expect(decimated.length).toBe(2)
  })
})
