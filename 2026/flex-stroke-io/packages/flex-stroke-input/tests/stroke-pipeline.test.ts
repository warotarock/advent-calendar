import { describe, expect, it } from 'vitest'
import {
  createStrokePipelineState,
  finishStrokePipeline,
  PointerRawPoint,
  pushStrokePipeline,
  ramerDouglasPeucker,
  resetStrokePipelineState,
  runStrokePipeline,
  StrokePipelineOptions,
} from '../src'

function createPoint(x: number, y: number, idx = 0, pressure = 0.5): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp: 1000 + idx * 16,
    pointerType: 'pen',
  }
}

describe('Unified Stroke Pipeline', () => {
  it('creates and resets pipeline state cleanly', () => {
    const state = createStrokePipelineState()
    expect(state.rawPoints).toEqual([])
    expect(state.activeStartIndex).toBe(0)
    expect(state.fixedKeyPoints).toEqual([])
    expect(state.committedCorners).toEqual([])

    pushStrokePipeline(state, [createPoint(0, 0, 0), createPoint(50, 0, 1)])
    expect(state.rawPoints.length).toBe(2)

    resetStrokePipelineState(state)
    expect(state.rawPoints).toEqual([])
    expect(state.activeStartIndex).toBe(0)
    expect(state.fixedKeyPoints).toEqual([])
    expect(state.committedCorners).toEqual([])
  })

  it('locks corners in incremental mode and prevents shift when stroke extends', () => {
    const state = createStrokePipelineState()
    const options: StrokePipelineOptions = {
      rdp: {
        epsilon: 2.0,
        incremental: {
          enabled: true,
          commitWindowLength: 100.0,
        },
      },
      interpolate: { stepLength: 10.0 },
    }

    const initialPoints: PointerRawPoint[] = [
      createPoint(0, 0, 0),
      createPoint(0, 30, 1),
      createPoint(0, 60, 2),
      createPoint(0, 100, 3), // 直角コーナー
      createPoint(15, 100, 4),
      createPoint(30, 100, 5),
      createPoint(45, 100, 6),
    ]

    const res1 = pushStrokePipeline(state, initialPoints, options)
    expect(res1.activeStartIndex).toBeGreaterThanOrEqual(3)
    expect(res1.lastAnchorPoint).not.toBeNull()
    expect(res1.lastAnchorPoint!.x).toBeCloseTo(0, 1)
    expect(res1.lastAnchorPoint!.y).toBeCloseTo(100, 1)
    expect(res1.strokes.length).toBeGreaterThanOrEqual(2) // 角で分割されていること

    const extendedPoints: PointerRawPoint[] = [
      createPoint(100, 100, 7),
      createPoint(200, 100, 8),
      createPoint(350, 100, 9),
      createPoint(500, 100, 10),
    ]

    const res2 = pushStrokePipeline(state, extendedPoints, options)
    const foundCorner = res2.simplifiedPoints.find(
      (p) => Math.abs(p.x - 0) < 0.1 && Math.abs(p.y - 100) < 0.1
    )
    expect(foundCorner).toBeDefined()

    const finalRes = finishStrokePipeline(state, options)
    expect(finalRes.strokes.length).toBeGreaterThanOrEqual(2)
    expect(state.rawPoints).toEqual([])
  })

  it('advances activeStartIndex along a straight line using virtual anchor', () => {
    const state = createStrokePipelineState()
    const options: StrokePipelineOptions = {
      rdp: {
        epsilon: 2.0,
        incremental: {
          enabled: true,
          commitWindowLength: 40.0,
          minCommitStepRatio: 0.4,
        },
      },
    }

    let lastRes
    for (let i = 0; i <= 40; i++) {
      lastRes = pushStrokePipeline(state, [createPoint(i * 5, 50, i)], options)
    }

    expect(lastRes!.activeStartIndex).toBeGreaterThan(0)
    expect(lastRes!.lastAnchorPoint).not.toBeNull()
    expect(lastRes!.lastAnchorPoint!.x).toBeGreaterThanOrEqual(140)
    expect(lastRes!.lastAnchorPoint!.x).toBeLessThanOrEqual(160)
    expect(lastRes!.lastAnchorPoint!.y).toBe(50)

    for (const pt of lastRes!.simplifiedPoints) {
      expect(pt.y).toBe(50)
    }
  })

  it('seamlessly runs batch full-RDP through the same push/finish API when incremental is disabled', () => {
    const state = createStrokePipelineState()
    const options: StrokePipelineOptions = {
      rdp: {
        epsilon: 2.0,
        incremental: {
          enabled: false,
        },
      },
    }

    const pts: PointerRawPoint[] = [
      createPoint(0, 0, 0),
      createPoint(0, 50, 1),
      createPoint(0, 100, 2),
      createPoint(50, 100, 3),
      createPoint(200, 100, 4),
    ]

    const res1 = pushStrokePipeline(state, pts.slice(0, 3), options)
    expect(res1.activeStartIndex).toBe(0)
    expect(res1.lastAnchorPoint).toBeNull()

    const res2 = pushStrokePipeline(state, pts.slice(3), options)
    expect(res2.activeStartIndex).toBe(0)
    expect(res2.lastAnchorPoint).toBeNull()
    expect(res2.simplifiedPoints).toEqual(ramerDouglasPeucker(pts, 2.0))

    const finalRes = finishStrokePipeline(state, options)
    expect(finalRes.strokes.length).toBeGreaterThanOrEqual(2)
  })

  it('executes all stages consistently in runStrokePipeline (including styling and simulateIncremental)', () => {
    const raw: PointerRawPoint[] = []
    for (let i = 0; i <= 30; i++) {
      raw.push(createPoint(i * 10, Math.sin(i * 0.2) * 30, i, 0.7))
    }

    const batchRes = runStrokePipeline(raw, {
      rdp: { enabled: true, epsilon: 1.5 },
      split: { enabled: true, minCornerAngleDeg: 70 },
      bilateral: { enabled: true },
      interpolate: { enabled: true, stepLength: 5.0 },
      taper: { enabled: true, profileMode: 'taper', applyUnit: 'group' },
      width: { enabled: true, baseLineWidth: 10 },
      opacity: { enabled: true, baseOpacity: 0.8 },
    })

    expect(batchRes.smoothedPoints.length).toBe(raw.length)
    expect(batchRes.smoothedPoints[0].pressure).toBeCloseTo(0.7, 2)
    expect(batchRes.strokes.length).toBeGreaterThan(0)
    expect(batchRes.strokes[0][0].lineWidth).toBeDefined()
    expect(batchRes.strokes[0][0].opacity).toBeDefined()

    const simRes = runStrokePipeline(raw, {
      rdp: {
        enabled: true,
        epsilon: 1.5,
        incremental: { enabled: true, commitWindowLength: 60 },
      },
      simulateIncremental: true,
    })
    expect(simRes.activeStartIndex).toBeGreaterThan(0)
    expect(simRes.strokes.length).toBeGreaterThan(0)
  })

  it('dynamically adjusts stamp spacing in width-adaptive mode reflecting taper and widthStepRatio', () => {
    const raw: PointerRawPoint[] = [
      createPoint(0, 0, 0, 1.0),
      createPoint(100, 0, 1, 1.0),
      createPoint(200, 0, 2, 1.0),
    ]

    const res15 = runStrokePipeline(raw, {
      rdp: { enabled: true, epsilon: 1.0, incremental: { enabled: false } },
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.15,
        minStepLength: 0.5,
        subdivisionsPerSegment: 4,
      },
      taper: {
        enabled: true,
        profileMode: 'taper',
        taperLengthUnit: 'px',
        taperInLength: 40,
        taperOutLength: 40,
        taperInStartPressure: 0.1,
        taperOutEndPressure: 0.1,
        plateauStrength: 1.0,
      },
      width: { enabled: true, baseLineWidth: 40, useProfileFactor: false },
    })

    expect(res15.strokes.length).toBe(1)
    const pts15 = res15.strokes[0]
    expect(pts15[0].x).toBe(0)
    expect(pts15[pts15.length - 1].x).toBe(200)

    const midSpacings: number[] = []
    const tipSpacings: number[] = []
    for (let i = 1; i < pts15.length; i++) {
      const dist = Math.hypot(pts15[i].x - pts15[i - 1].x, pts15[i].y - pts15[i - 1].y)
      expect(dist).toBeGreaterThanOrEqual(0.45)
      if (pts15[i - 1].x >= 70 && pts15[i].x <= 130) {
        midSpacings.push(dist)
      } else if (pts15[i].x <= 15) {
        tipSpacings.push(dist)
      }
    }

    const avgMid = midSpacings.reduce((a, b) => a + b, 0) / midSpacings.length
    const avgTip = tipSpacings.reduce((a, b) => a + b, 0) / tipSpacings.length
    // 中盤は直径 40px の 15% = 約 6.0px、入り抜き端では細さに連動して間隔が狭まること
    expect(Math.abs(avgMid - 6.0)).toBeLessThan(0.6)
    expect(avgTip).toBeLessThan(avgMid * 0.5)

    // widthStepRatio を 0.30 に広げるとステップが広がり頂点数が減ること
    const res30 = runStrokePipeline(raw, {
      rdp: { enabled: true, epsilon: 1.0, incremental: { enabled: false } },
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.3,
        minStepLength: 0.5,
        subdivisionsPerSegment: 4,
      },
      taper: {
        enabled: true,
        profileMode: 'taper',
        taperLengthUnit: 'px',
        taperInLength: 40,
        taperOutLength: 40,
        taperInStartPressure: 0.1,
        taperOutEndPressure: 0.1,
        plateauStrength: 1.0,
      },
      width: { enabled: true, baseLineWidth: 40, useProfileFactor: false },
    })
    expect(res30.strokes[0].length).toBeLessThan(pts15.length)
  })

  it('respects short-stroke scaling, taper disabled, and segment applyUnit in width-adaptive mode', () => {
    // 全長 40px < baseLineWidth(40) * 3 = 120px のため短線スケーリングが効くケース
    const shortPts: PointerRawPoint[] = [
      createPoint(0, 0, 0, 1.0),
      createPoint(40, 0, 1, 1.0),
    ]
    const shortRes = runStrokePipeline(shortPts, {
      rdp: { enabled: false },
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.15,
        minStepLength: 0.5,
      },
      taper: { enabled: false },
      width: { enabled: true, baseLineWidth: 40, enableShortStrokeScaling: true },
    })

    const sPts = shortRes.strokes[0]
    // shortStrokeScale = 40/120 = 1/3 → 実効線幅 約13.33px → 目標間隔 約2.0px → 約20分割前後
    expect(sPts.length).toBeGreaterThanOrEqual(15)
    expect(sPts[0].lineWidth!).toBeCloseTo(40 / 3, 1)

    // 角分割 + segment 単位テーパーでも各セグメントが正しく再配分されること
    const cornerPts: PointerRawPoint[] = [
      createPoint(0, 0, 0, 0.8),
      createPoint(100, 0, 1, 0.8),
      createPoint(100, 100, 2, 0.8),
    ]
    const cornerRes = runStrokePipeline(cornerPts, {
      rdp: { enabled: false },
      split: { enabled: true, minCornerAngleDeg: 70 },
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.15,
        minStepLength: 0.5,
      },
      taper: { enabled: true, applyUnit: 'segment' },
      width: { enabled: true, baseLineWidth: 20, useProfileFactor: false },
    })
    expect(cornerRes.strokes.length).toBe(2)
    expect(cornerRes.strokes[0][cornerRes.strokes[0].length - 1].x).toBe(100)
    expect(cornerRes.strokes[1][0].x).toBe(100)

    // 呼び出し側からズーム換算した固定 stepLength が渡されても width-adaptive の点間隔に影響しないこと
    const shortBaseline = runStrokePipeline(
      [createPoint(0, 0, 0, 1.0), createPoint(12, 0, 1, 1.0)],
      {
        rdp: { enabled: false },
        interpolate: {
          enabled: true,
          spacingMode: 'width-adaptive',
          widthStepRatio: 0.15,
          minStepLength: 0.5,
          stepLength: 5.0,
          enableMinSteps: true,
        },
        taper: { enabled: false },
        width: { enabled: true, baseLineWidth: 20, enableShortStrokeScaling: false },
      }
    )
    const shortZoomedOutStep = runStrokePipeline(
      [createPoint(0, 0, 0, 1.0), createPoint(12, 0, 1, 1.0)],
      {
        rdp: { enabled: false },
        interpolate: {
          enabled: true,
          spacingMode: 'width-adaptive',
          widthStepRatio: 0.15,
          minStepLength: 0.5,
          stepLength: 100.0,
          enableMinSteps: true,
        },
        taper: { enabled: false },
        width: { enabled: true, baseLineWidth: 20, enableShortStrokeScaling: false },
      }
    )
    expect(shortZoomedOutStep.strokes[0].length).toBe(shortBaseline.strokes[0].length)
  })

  it('smooths jitter while preserving corners in both batch and incremental modes with arc-five-point', () => {
    // 縦線(ジッター付き) -> (50, 120) 90°角 -> 横線(ジッター付き)
    const raw: PointerRawPoint[] = []
    for (let i = 0; i < 20; i++) {
      const jitter = i === 0 ? 0 : i % 2 === 0 ? 1.4 : -1.4
      raw.push(createPoint(50 + jitter, i * 6, i, 0.7))
    }
    raw.push(createPoint(50, 120, 20, 0.8))
    for (let i = 1; i <= 25; i++) {
      const jitter = i === 25 ? 0 : i % 2 === 0 ? 1.4 : -1.4
      raw.push(createPoint(50 + i * 6, 120 + jitter, 20 + i, 0.7))
    }

    const opts: StrokePipelineOptions = {
      smoothing: {
        enabled: true,
        spatialSigma: 6.0,
        iterations: 3,
        maxDisplacement: 2.5,
      },
      rdp: {
        enabled: true,
        epsilon: 1.5,
        incremental: { enabled: true, commitWindowLength: 60.0 },
      },
      split: {
        enabled: true,
        detectionMode: 'arc-five-point',
        minCornerAngleDeg: 75.0,
        arcFivePoint: {
          sampleDistance: 12.0,
          localCentroidRadius: 1.0,
          enableIntersectionFitting: true,
        },
      },
      interpolate: { enabled: true, stepLength: 8.0 },
    }

    const batchRes = runStrokePipeline(raw, { ...opts, simulateIncremental: false })
    const incRes = runStrokePipeline(raw, { ...opts, simulateIncremental: true })

    expect(batchRes.corners.length).toBe(1)
    expect(batchRes.strokes.length).toBe(2)
    expect(batchRes.cornerProtectionClusters.length).toBeGreaterThanOrEqual(1)

    // 角頂点位置 (50, 120) が丸められずに保たれていること
    expect(batchRes.corners[0].cornerPoint.x).toBeCloseTo(50, 0)
    expect(batchRes.corners[0].cornerPoint.y).toBeCloseTo(120, 0)

    // 平滑化後の直線部分のジッターが元より低減されていること
    const rawDev =
      raw.slice(2, 18).reduce((acc, p) => acc + Math.abs(p.x - 50), 0) / 16
    const smoothDev =
      batchRes.smoothedPoints.slice(2, 18).reduce((acc, p) => acc + Math.abs(p.x - 50), 0) / 16
    expect(smoothDev).toBeLessThan(rawDev * 0.5)

    // インクリメンタル再現でも同じ角数・分割数に収束すること
    expect(incRes.corners.length).toBe(1)
    expect(incRes.strokes.length).toBe(2)
    expect(incRes.corners[0].cornerPoint.x).toBeCloseTo(50, 0)
    expect(incRes.corners[0].cornerPoint.y).toBeCloseTo(120, 0)
  })

  it('integrates smoothing and arc-five-point cleanly with width-adaptive resampling', () => {
    const raw: PointerRawPoint[] = []
    for (let i = 0; i <= 30; i++) {
      const jitter = i === 0 || i === 30 ? 0 : i % 2 === 0 ? 1.2 : -1.2
      raw.push(createPoint(i * 4, 40 + jitter, i, 0.8))
    }

    const res = runStrokePipeline(raw, {
      smoothing: {
        enabled: true,
        spatialSigma: 6.0,
        iterations: 2,
      },
      rdp: { enabled: true, epsilon: 1.0 },
      split: { enabled: true, detectionMode: 'arc-five-point' },
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.15,
        minStepLength: 0.5,
      },
      width: { enabled: true, baseLineWidth: 20, useProfileFactor: false },
    })

    expect(res.strokes.length).toBe(1)
    expect(res.strokes[0].length).toBeGreaterThan(10)
    expect(res.strokes[0][0].lineWidth).toBeGreaterThan(0)
  })

  it('produces identical vertex-by-vertex results between incremental cursor push/finish and runStrokePipeline', () => {
    const wave: PointerRawPoint[] = []
    for (let i = 0; i < 200; i++) {
      wave.push(createPoint(i * 4, Math.sin(i * 0.08) * 35, i, 0.4 + 0.4 * Math.sin(i * 0.03)))
    }

    const fixedOpts: StrokePipelineOptions = {
      smoothing: { enabled: true, spatialSigma: 6.0, iterations: 2 },
      rdp: { enabled: true, epsilon: 1.2, incremental: { enabled: true, commitWindowLength: 80 } },
      split: { enabled: true, detectionMode: 'arc-five-point', minCornerAngleDeg: 75 },
      bilateral: { enabled: true, spatialSigma: 12, rangeSigma: 0.15 },
      interpolate: {
        enabled: true,
        spacingMode: 'fixed',
        stepLength: 8,
        maxAnglePerStepDeg: 30,
        savitzkyGolay: {
          enabled: true,
          windowRadius: 24,
          polyOrder: 3,
          iterations: 1,
          enableTurnGuard: true,
        },
      },
      taper: { enabled: true, applyUnit: 'group' },
    }

    const state = createStrokePipelineState()
    for (let i = 0; i < wave.length; i++) {
      const stepRes = pushStrokePipeline(state, [wave[i]], fixedOpts)
      const seg = stepRes.strokes[0]
      for (let j = 0; j < seg.length; j++) {
        expect(Number.isFinite(seg[j].x)).toBe(true)
        expect(Number.isFinite(seg[j].y)).toBe(true)
      }
    }
    const pushedFinal = finishStrokePipeline(state, fixedOpts)
    const simFinal = runStrokePipeline(wave, { ...fixedOpts, simulateIncremental: true })
    expect(pushedFinal.strokes.length).toBe(simFinal.strokes.length)
    expect(pushedFinal.strokes[0].length).toBe(simFinal.strokes[0].length)
    for (let j = 0; j < pushedFinal.strokes[0].length; j++) {
      expect(pushedFinal.strokes[0][j].x).toBeCloseTo(simFinal.strokes[0][j].x, 10)
      expect(pushedFinal.strokes[0][j].y).toBeCloseTo(simFinal.strokes[0][j].y, 10)
      expect(pushedFinal.strokes[0][j].pressure).toBeCloseTo(simFinal.strokes[0][j].pressure, 10)
    }

    // 複数コーナーを含む長ストロークで確定セグメント昇格が発生しても全セグメント・全頂点が厳密一致すること
    const zigzag: PointerRawPoint[] = []
    let idx = 0
    for (let i = 0; i <= 25; i++) zigzag.push(createPoint(i * 6, 0, idx++, 0.7))
    for (let i = 1; i <= 25; i++) zigzag.push(createPoint(150, i * 6, idx++, 0.7))
    for (let i = 1; i <= 25; i++) zigzag.push(createPoint(150 + i * 6, 150, idx++, 0.7))
    for (let i = 1; i <= 25; i++) zigzag.push(createPoint(300, 150 + i * 6, idx++, 0.7))

    const zigState = createStrokePipelineState()
    let zigLastPush
    for (let i = 0; i < zigzag.length; i++) {
      zigLastPush = pushStrokePipeline(zigState, [zigzag[i]], fixedOpts)
    }
    expect(zigLastPush!.corners.length).toBe(3)
    expect(zigLastPush!.strokes.length).toBe(4)
    const zigFinal = finishStrokePipeline(zigState, fixedOpts)
    const zigSim = runStrokePipeline(zigzag, { ...fixedOpts, simulateIncremental: true })
    expect(zigFinal.corners.length).toBe(3)
    expect(zigFinal.strokes.length).toBe(4)
    for (let s = 0; s < zigFinal.strokes.length; s++) {
      expect(zigFinal.strokes[s].length).toBe(zigSim.strokes[s].length)
      for (let j = 0; j < zigFinal.strokes[s].length; j++) {
        expect(zigFinal.strokes[s][j].x).toBeCloseTo(zigSim.strokes[s][j].x, 10)
        expect(zigFinal.strokes[s][j].y).toBeCloseTo(zigSim.strokes[s][j].y, 10)
        expect(zigFinal.strokes[s][j].pressure).toBeCloseTo(zigSim.strokes[s][j].pressure, 10)
      }
    }

    // width-adaptive + SG でも確定カーソル前進が全頂点レベルで厳密一致すること
    const adaptiveOpts: StrokePipelineOptions = {
      ...fixedOpts,
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.25,
        minStepLength: 2.0,
        savitzkyGolay: {
          enabled: true,
          windowRadius: 24,
          polyOrder: 3,
          iterations: 1,
          enableTurnGuard: true,
        },
      },
      width: { enabled: true, baseLineWidth: 20, useProfileFactor: false },
    }
    const adaptiveState = createStrokePipelineState()
    for (let i = 0; i < wave.length; i++) {
      const res = pushStrokePipeline(adaptiveState, [wave[i]], adaptiveOpts)
      expect(res.strokes.length).toBeGreaterThan(0)
    }
    const adaptiveFinal = finishStrokePipeline(adaptiveState, adaptiveOpts)
    const adaptiveSim = runStrokePipeline(wave, { ...adaptiveOpts, simulateIncremental: true })
    expect(adaptiveFinal.strokes.length).toBe(adaptiveSim.strokes.length)
    expect(adaptiveFinal.strokes[0].length).toBe(adaptiveSim.strokes[0].length)
    for (let j = 0; j < adaptiveFinal.strokes[0].length; j++) {
      expect(adaptiveFinal.strokes[0][j].x).toBeCloseTo(adaptiveSim.strokes[0][j].x, 10)
      expect(adaptiveFinal.strokes[0][j].y).toBeCloseTo(adaptiveSim.strokes[0][j].y, 10)
      expect(adaptiveFinal.strokes[0][j].lineWidth!).toBeCloseTo(
        adaptiveSim.strokes[0][j].lineWidth!,
        10
      )
    }
  })
})
