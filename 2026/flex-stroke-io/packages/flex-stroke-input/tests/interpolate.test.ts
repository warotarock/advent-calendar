import { describe, expect, it } from 'vitest'
import { buildCatmullRomArcTable, interpolateCatmullRom, PointerRawPoint } from '../src'

function createPoint(x: number, y: number, pressure = 0.5, idx = 0): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp: 1000 + idx * 10,
    pointerType: 'pen',
  }
}

describe('interpolateCatmullRom', () => {
  it('handles 0, 1, and 2 points safely', () => {
    expect(interpolateCatmullRom([])).toEqual([])

    const single = [createPoint(10, 20, 0.4)]
    expect(interpolateCatmullRom(single)).toEqual(single)

    const two = [createPoint(0, 0, 0.2, 0), createPoint(20, 0, 0.8, 1)]
    const resTwo = interpolateCatmullRom(two, { stepLength: 5.0 })
    expect(resTwo.length).toBe(5) // 0, 5, 10, 15, 20
    expect(resTwo[0].x).toBeCloseTo(0)
    expect(resTwo[2].x).toBeCloseTo(10)
    expect(resTwo[2].pressure).toBeCloseTo(0.5)
    expect(resTwo[4].x).toBeCloseTo(20)
  })

  it('produces evenly spaced points along a curved stroke', () => {
    // 粗密のある曲線点列
    const curve: PointerRawPoint[] = [
      createPoint(0, 0, 0.2, 0),
      createPoint(40, 60, 0.5, 1),
      createPoint(120, 80, 0.8, 2),
      createPoint(200, 20, 0.4, 3),
    ]

    const stepLength = 6.0
    const res = interpolateCatmullRom(curve, {
      stepLength,
      curveType: 'centripetal',
      subdivisionsPerSegment: 16,
    })

    // 始点と終点が保持されていること
    expect(res[0].x).toBe(0)
    expect(res[0].y).toBe(0)
    expect(res[res.length - 1].x).toBe(200)
    expect(res[res.length - 1].y).toBe(20)

    // 隣接点間距離がほぼ stepLength 付近に揃っていること
    const distances: number[] = []
    for (let i = 1; i < res.length; i++) {
      const d = Math.hypot(res[i].x - res[i - 1].x, res[i].y - res[i - 1].y)
      distances.push(d)
    }

    const avgDist = distances.reduce((a, b) => a + b, 0) / distances.length
    expect(Math.abs(avgDist - stepLength)).toBeLessThan(0.5)
    for (const d of distances) {
      expect(Math.abs(d - avgDist)).toBeLessThan(0.8)
    }
  })

  it('passes near intermediate control points and interpolates pressure smoothly', () => {
    const mid = createPoint(100, 50, 0.9, 1)
    const pts: PointerRawPoint[] = [
      createPoint(0, 0, 0.1, 0),
      mid,
      createPoint(200, 0, 0.1, 2),
    ]

    const res = interpolateCatmullRom(pts, { stepLength: 4.0 })

    // 中間制御点 (100, 50) のごく近傍を少なくとも1点が通過していること
    let minDistToMid = Infinity
    let closestPressure = 0
    for (const p of res) {
      const d = Math.hypot(p.x - mid.x, p.y - mid.y)
      if (d < minDistToMid) {
        minDistToMid = d
        closestPressure = p.pressure
      }
    }

    expect(minDistToMid).toBeLessThan(2.5)
    expect(closestPressure).toBeGreaterThan(0.85)
  })

  it('handles duplicate consecutive points without producing NaN', () => {
    const pts: PointerRawPoint[] = [
      createPoint(0, 0, 0.3, 0),
      createPoint(0, 0, 0.3, 1), // 重複点
      createPoint(50, 50, 0.7, 2),
      createPoint(50, 50, 0.7, 3), // 重複点
      createPoint(100, 0, 0.5, 4),
    ]

    const res = interpolateCatmullRom(pts, { stepLength: 5.0 })
    expect(res.length).toBeGreaterThan(5)
    for (const p of res) {
      expect(Number.isNaN(p.x)).toBe(false)
      expect(Number.isNaN(p.y)).toBe(false)
      expect(Number.isNaN(p.pressure)).toBe(false)
    }
  })

  it('guarantees minimum steps only when enableMinSteps is true (default is false)', () => {
    const shortPts: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(10, 0, 0.5, 1), // 全長 10px
    ]

    // デフォルト (enableMinSteps: false) で stepLength = 15 -> 1分割 (2点)
    const defaultRes = interpolateCatmullRom(shortPts, { stepLength: 15.0 })
    expect(defaultRes.length).toBe(2)

    // enableMinSteps: true, minSteps: 10 -> 10分割 (11点)
    const minStepsRes = interpolateCatmullRom(shortPts, {
      stepLength: 15.0,
      enableMinSteps: true,
      minSteps: 10,
    })
    expect(minStepsRes.length).toBe(11)
  })

  it('uses adaptive min steps by default when enableMinSteps is true (1x -> 3pts, 2x -> 5pts, monotonic above 2x)', () => {
    const stepLength = 15.0

    // 2点直線: 1倍以下 (10px <= 15px) -> 2分割 (3点)
    const res1x = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(10, 0, 0.5, 1)],
      { stepLength, enableMinSteps: true }
    )
    expect(res1x.length).toBe(3)

    // 2点直線: 1倍超〜2倍以下 (25px) -> 4分割 (5点)
    const res2x = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(25, 0, 0.5, 1)],
      { stepLength, enableMinSteps: true }
    )
    expect(res2x.length).toBe(5)

    // 2点直線: 2倍超の境界付近 (32px, round=2) -> 下限キープで 4分割 (5点) を維持し逆転しない
    const resAbove2x = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(32, 0, 0.5, 1)],
      { stepLength, enableMinSteps: true }
    )
    expect(resAbove2x.length).toBe(5)

    // 2点直線: 十分長い線 (100px, round=7) -> 通常計算 (8点)
    const resLong = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(100, 0, 0.5, 1)],
      { stepLength, enableMinSteps: true }
    )
    expect(resLong.length).toBe(8)

    // 3点以上の曲線: 1倍以下 (約10px) -> 3点
    const curve1x = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(5, 0, 0.5, 1), createPoint(10, 0, 0.5, 2)],
      { stepLength, enableMinSteps: true }
    )
    expect(curve1x.length).toBe(3)

    // 3点以上の曲線: 1倍超〜2倍以下 (約25px) -> 5点
    const curve2x = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(12.5, 0, 0.5, 1), createPoint(25, 0, 0.5, 2)],
      { stepLength, enableMinSteps: true }
    )
    expect(curve2x.length).toBe(5)

    // 適応サンプリング (maxAnglePerStepDeg > 0) でも短い線で最小点数が保証される
    const angle1x = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(5, 0, 0.5, 1), createPoint(10, 0, 0.5, 2)],
      { stepLength, enableMinSteps: true, maxAnglePerStepDeg: 20 }
    )
    expect(angle1x.length).toBeGreaterThanOrEqual(3)

    const angle2x = interpolateCatmullRom(
      [createPoint(0, 0, 0.5, 0), createPoint(12.5, 0, 0.5, 1), createPoint(25, 0, 0.5, 2)],
      { stepLength, enableMinSteps: true, maxAnglePerStepDeg: 20 }
    )
    expect(angle2x.length).toBeGreaterThanOrEqual(5)
  })

  it('samples small arcs densely while keeping straight parts sparse when maxAnglePerStepDeg is set', () => {
    // 長い直線 (0 -> 100) + 小さな半円弧 (半径 8px, x: 100..116) + 長い直線 (116 -> 216)
    const pts: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(50, 0, 0.5, 1),
      createPoint(100, 0, 0.5, 2),
    ]
    for (let i = 1; i <= 8; i++) {
      const angle = Math.PI * (1 - i / 8)
      pts.push(createPoint(108 - Math.cos(angle) * 8, Math.sin(angle) * 8, 0.5, 2 + i))
    }
    pts.push(createPoint(166, 0, 0.5, 11))
    pts.push(createPoint(216, 0, 0.5, 12))

    // 従来の等間隔 (stepLength = 25) では円弧部分 (x: 100..116) にほとんど点が入らない
    const uniformRes = interpolateCatmullRom(pts, { stepLength: 25.0 })
    const uniformArcPoints = uniformRes.filter((p) => p.x >= 99 && p.x <= 117)

    // 適応サンプリング (maxAnglePerStepDeg = 20) では円弧部分に十分な点が入る
    const adaptiveRes = interpolateCatmullRom(pts, {
      stepLength: 25.0,
      maxAnglePerStepDeg: 20.0,
    })
    const adaptiveArcPoints = adaptiveRes.filter((p) => p.x >= 99 && p.x <= 117)
    const adaptiveLeftLinePoints = adaptiveRes.filter((p) => p.x < 95)

    expect(adaptiveArcPoints.length).toBeGreaterThan(uniformArcPoints.length + 4)
    // 直線区間 (0..95) は stepLength = 25 に応じた疎な点数のまま
    expect(adaptiveLeftLinePoints.length).toBeLessThanOrEqual(5)
  })

  it('smoothly connects segments when leadInPoint and leadOutPoint are provided', () => {
    // ひとつの大きな滑らかな弧を前後に分割する
    // 全体: (0, 0) -> (50, 20) -> (100, 30) -> (150, 20) -> (200, 0)
    // 前半 seg1: (0, 0), (50, 20), (100, 30)
    // 後半 seg2: (100, 30), (150, 20), (200, 0)
    const seg1Pts: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(50, 20, 0.5, 1),
      createPoint(100, 30, 0.5, 2),
    ]
    const seg2Pts: PointerRawPoint[] = [
      createPoint(100, 30, 0.5, 2),
      createPoint(150, 20, 0.5, 3),
      createPoint(200, 0, 0.5, 4),
    ]

    // leadInPoint として seg1 の直前点 (50, 20) を seg2 に与える
    const resSeg2 = interpolateCatmullRom(seg2Pts, {
      stepLength: 5.0,
      leadInPoint: { x: 50, y: 20 },
    })

    // leadInPoint なしの単独 seg2 補間
    const resSeg2Default = interpolateCatmullRom(seg2Pts, {
      stepLength: 5.0,
    })

    // 始点 (100, 30) の直後の点 (resSeg2[1]) の傾きを比較
    // seg1 からの連続性を持つ場合、(50, 20) -> (100, 30) の進入ベクトルが反映され、
    // 境界直後での傾き（dy/dx）が正しく緩やかになる
    expect(resSeg2[0].x).toBe(100)
    expect(resSeg2[0].y).toBe(30)
    expect(resSeg2[1].y).not.toBe(resSeg2Default[1].y)
  })

  it('suppresses tiny trailing segments during adaptive sampling via minEndStepRatio', () => {
    const stepLength = 5.0
    const straightWithTinyTail: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(10, 0, 0.5, 1),
      createPoint(20.4, 0, 0.5, 2),
    ]

    // minEndStepRatio = 0 では stepLength (20.0) の直後に 0.4px の微小な末尾セグメントが生じる
    const resWithoutSuppression = interpolateCatmullRom(straightWithTinyTail, {
      stepLength,
      maxAnglePerStepDeg: 30.0,
      minEndStepRatio: 0,
    })
    const tailWithout = Math.hypot(
      resWithoutSuppression[resWithoutSuppression.length - 1].x -
        resWithoutSuppression[resWithoutSuppression.length - 2].x,
      resWithoutSuppression[resWithoutSuppression.length - 1].y -
        resWithoutSuppression[resWithoutSuppression.length - 2].y
    )
    expect(tailWithout).toBeLessThan(1.0)

    // デフォルトの minEndStepRatio (0.5) では 2.5px 未満の末尾手前点が抑止され、終点座標を保ったまま安全な末尾長になる
    const resDefault = interpolateCatmullRom(straightWithTinyTail, {
      stepLength,
      maxAnglePerStepDeg: 30.0,
    })
    const lastDefault = resDefault[resDefault.length - 1]
    const prevDefault = resDefault[resDefault.length - 2]
    const tailDefault = Math.hypot(lastDefault.x - prevDefault.x, lastDefault.y - prevDefault.y)
    expect(lastDefault.x).toBe(20.4)
    expect(lastDefault.y).toBe(0)
    expect(tailDefault).toBeGreaterThanOrEqual(stepLength * 0.5)

    // 曲線入力でも同様に終点座標を維持しつつ、末尾距離が stepLength * minEndStepRatio 以上に保たれる
    const curvedWithTinyTail: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(10, 5, 0.5, 1),
      createPoint(20.3, 6, 0.5, 2),
    ]
    const resCurved = interpolateCatmullRom(curvedWithTinyTail, {
      stepLength,
      maxAnglePerStepDeg: 30.0,
      minEndStepRatio: 0.5,
    })
    const lastCurved = resCurved[resCurved.length - 1]
    const prevCurved = resCurved[resCurved.length - 2]
    expect(lastCurved.x).toBe(20.3)
    expect(lastCurved.y).toBe(6)
    expect(Math.hypot(lastCurved.x - prevCurved.x, lastCurved.y - prevCurved.y)).toBeGreaterThanOrEqual(
      stepLength * 0.5
    )
  })

  it('adjusts subdivision count per segment in adaptive mode and falls back to subdivisionsPerSegment', () => {
    const mixedPts: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(4, 0, 0.5, 1), // 短区間 4px
      createPoint(204, 10, 0.5, 2), // 長区間 約200px
    ]

    const arcTable = buildCatmullRomArcTable(mixedPts, {
      subdivisionMode: 'adaptive',
      subdivisionsPerSegment: 6,
      maxSubdivisionLength: 4.0,
    })

    const seg0Count = arcTable.table.filter((s) => s.segIdx === 0 && s.u > 0).length
    const seg1Count = arcTable.table.filter((s) => s.segIdx === 1).length
    expect(seg0Count).toBe(6)
    expect(seg1Count).toBe(Math.ceil(Math.hypot(200, 10) / 4.0))

    // 2点直線でも adaptive 指定時は高速パスを迂回して細分化テーブルが構築される
    const straightTable = buildCatmullRomArcTable(
      [createPoint(0, 0, 0.2, 0), createPoint(120, 0, 0.8, 1)],
      {
        subdivisionMode: 'adaptive',
        subdivisionsPerSegment: 4,
        maxSubdivisionLength: 3.0,
      }
    )
    expect(straightTable.table.length).toBe(41)
  })

  it('resamples dynamically with cumulative phase integration and equal-phase redistribution', () => {
    const linePts: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(100, 0, 0.5, 1),
    ]

    const res = interpolateCatmullRom(linePts, {
      subdivisionMode: 'adaptive',
      maxSubdivisionLength: 1.0,
      stepLengthResolver: ({ segmentArcLength }) => (segmentArcLength < 50 ? 10.0 : 2.0),
    })

    expect(res[0].x).toBe(0)
    expect(res[res.length - 1].x).toBe(100)

    const earlyDists: number[] = []
    const lateDists: number[] = []
    for (let i = 1; i < res.length; i++) {
      const dx = res[i].x - res[i - 1].x
      if (res[i].x <= 40) {
        earlyDists.push(dx)
      } else if (res[i - 1].x >= 60) {
        lateDists.push(dx)
      }
    }

    const avgEarly = earlyDists.reduce((a, b) => a + b, 0) / earlyDists.length
    const avgLate = lateDists.reduce((a, b) => a + b, 0) / lateDists.length
    expect(avgEarly).toBeGreaterThan(avgLate * 3.5)

    // 方式B（等位相再配分）により末尾ステップも終盤ステップと同等で極端な飛び・くびれが起きない
    const tailDist = res[res.length - 1].x - res[res.length - 2].x
    expect(Math.abs(tailDist - avgLate)).toBeLessThan(0.5)
  })
})
