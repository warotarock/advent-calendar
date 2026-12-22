import { describe, expect, it } from 'vitest'
import {
  applySavitzkyGolayFilter,
  createStrokePipelineState,
  estimateAutoTunedSavitzkyGolayParams,
  finishStrokePipeline,
  interpolateCatmullRom,
  PointerRawPoint,
  pushStrokePipeline,
  resolveSavitzkyGolayParams,
  runStrokePipeline,
} from '../src'

function createPoint(x: number, y: number, idx: number, pressure = 0.6): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp: 1000 + idx * 16,
    pointerType: 'pen',
  }
}

function computeMaxCurvatureJump(points: readonly PointerRawPoint[]): number {
  let maxJump = 0
  let prevTurn: number | null = null
  for (let i = 1; i < points.length - 1; i++) {
    const a1 = Math.atan2(points[i].y - points[i - 1].y, points[i].x - points[i - 1].x)
    const a2 = Math.atan2(points[i + 1].y - points[i].y, points[i + 1].x - points[i].x)
    let turn = a2 - a1
    while (turn > Math.PI) turn -= Math.PI * 2
    while (turn < -Math.PI) turn += Math.PI * 2
    if (prevTurn !== null) {
      maxJump = Math.max(maxJump, Math.abs(turn - prevTurn))
    }
    prevTurn = turn
  }
  return maxJump
}

describe('Savitzky-Golay filter (Stage 4)', () => {
  it('reduces mid-frequency wobble while keeping endpoints locked and attributes intact', () => {
    const points: PointerRawPoint[] = []
    const count = 80
    for (let i = 0; i < count; i++) {
      const x = i * 4
      const baseCurve = 0.0005 * x * x
      const wobble = 3.0 * Math.sin((2 * Math.PI * x) / 60)
      points.push(createPoint(x, baseCurve + wobble, i, 0.2 + (i / (count - 1)) * 0.6))
    }

    const smoothed = applySavitzkyGolayFilter(points, {
      enabled: true,
      windowRadius: 40,
      polyOrder: 3,
      sampleSpacing: 4,
      iterations: 2,
      lockEndpoints: true,
    })

    expect(smoothed.length).toBe(points.length)
    expect(smoothed[0]).toEqual(points[0])
    expect(smoothed[count - 1]).toEqual(points[count - 1])

    let rawErr = 0
    let smoothErr = 0
    for (let i = 10; i < count - 10; i++) {
      const targetY = 0.0005 * points[i].x * points[i].x
      rawErr += (points[i].y - targetY) ** 2
      smoothErr += (smoothed[i].y - targetY) ** 2
      expect(smoothed[i].pressure).toBe(points[i].pressure)
      expect(smoothed[i].timestamp).toBe(points[i].timestamp)
    }
    expect(Math.sqrt(smoothErr)).toBeLessThan(Math.sqrt(rawErr) * 0.5)
  })

  it('preserves polynomial curves up to the selected order without shrinkage', () => {
    const points: PointerRawPoint[] = []
    for (let i = 0; i < 40; i++) {
      const x = i * 4
      const y = 0.00001 * x * x * x - 0.002 * x * x + 0.1 * x
      points.push(createPoint(x, y, i))
    }

    const smoothed = applySavitzkyGolayFilter(points, {
      enabled: true,
      windowRadius: 24,
      polyOrder: 3,
      sampleSpacing: 4,
      iterations: 1,
      lockEndpoints: true,
    })

    for (let i = 0; i < points.length; i++) {
      expect(smoothed[i].x).toBeCloseTo(points[i].x, 6)
      expect(smoothed[i].y).toBeCloseTo(points[i].y, 6)
    }
  })

  it('clamps displacement when maxDisplacement is positive', () => {
    const points: PointerRawPoint[] = []
    for (let i = 0; i < 40; i++) {
      const x = i * 4
      const y = 8.0 * Math.sin((2 * Math.PI * x) / 32)
      points.push(createPoint(x, y, i))
    }

    const maxDisplacement = 1.5
    const smoothed = applySavitzkyGolayFilter(points, {
      enabled: true,
      windowRadius: 20,
      polyOrder: 2,
      sampleSpacing: 4,
      iterations: 2,
      maxDisplacement,
    })

    for (let i = 0; i < points.length; i++) {
      const dist = Math.hypot(smoothed[i].x - points[i].x, smoothed[i].y - points[i].y)
      expect(dist).toBeLessThanOrEqual(maxDisplacement + 1e-6)
    }
  })

  it('returns cloned points unchanged for very short inputs', () => {
    const shortPoints = [createPoint(0, 0, 0), createPoint(10, 5, 1), createPoint(20, 0, 2)]
    const smoothed = applySavitzkyGolayFilter(shortPoints, {
      enabled: true,
      windowRadius: 24,
      polyOrder: 3,
    })
    expect(smoothed).toEqual(shortPoints)
    expect(smoothed[0]).not.toBe(shortPoints[0])
  })

  it('smooths interpolateCatmullRom output when savitzkyGolay is enabled', () => {
    const points: PointerRawPoint[] = []
    for (let i = 0; i < 30; i++) {
      const x = i * 12
      const base = 0.0008 * x * x
      const wobble = 2.5 * Math.sin((2 * Math.PI * x) / 48)
      points.push(createPoint(x, base + wobble, i))
    }

    const rawInterp = interpolateCatmullRom(points, {
      stepLength: 6,
      maxAnglePerStepDeg: 30,
    })
    const sgInterp = interpolateCatmullRom(points, {
      stepLength: 6,
      maxAnglePerStepDeg: 30,
      savitzkyGolay: {
        enabled: true,
        windowRadius: 28,
        polyOrder: 3,
        iterations: 2,
      },
    })

    expect(sgInterp[0].x).toBeCloseTo(rawInterp[0].x, 6)
    expect(sgInterp[0].y).toBeCloseTo(rawInterp[0].y, 6)
    expect(sgInterp[sgInterp.length - 1].x).toBeCloseTo(rawInterp[rawInterp.length - 1].x, 6)
    expect(sgInterp[sgInterp.length - 1].y).toBeCloseTo(rawInterp[rawInterp.length - 1].y, 6)
    expect(computeMaxCurvatureJump(sgInterp)).toBeLessThan(computeMaxCurvatureJump(rawInterp))
  })

  it('integrates with runStrokePipeline in both fixed and width-adaptive spacing modes', () => {
    const points: PointerRawPoint[] = []
    for (let i = 0; i < 60; i++) {
      const x = i * 5
      const base = 0.0006 * x * x
      const wobble = 2.8 * Math.sin((2 * Math.PI * x) / 50)
      points.push(createPoint(x, base + wobble, i, 0.3 + 0.5 * Math.sin((Math.PI * i) / 59)))
    }

    const fixedRaw = runStrokePipeline(points, {
      smoothing: { enabled: false },
      rdp: { enabled: true, epsilon: 1.0, incremental: { enabled: false } },
      interpolate: { enabled: true, spacingMode: 'fixed', stepLength: 6, maxAnglePerStepDeg: 30 },
    })
    const fixedSg = runStrokePipeline(points, {
      smoothing: { enabled: false },
      rdp: { enabled: true, epsilon: 1.0, incremental: { enabled: false } },
      interpolate: {
        enabled: true,
        spacingMode: 'fixed',
        stepLength: 6,
        maxAnglePerStepDeg: 30,
        savitzkyGolay: { enabled: true, windowRadius: 24, polyOrder: 3, iterations: 2 },
      },
    })

    expect(fixedSg.strokes.length).toBe(fixedRaw.strokes.length)
    expect(computeMaxCurvatureJump(fixedSg.strokes[0])).toBeLessThan(
      computeMaxCurvatureJump(fixedRaw.strokes[0])
    )

    const adaptiveRaw = runStrokePipeline(points, {
      smoothing: { enabled: false },
      rdp: { enabled: true, epsilon: 1.0, incremental: { enabled: false } },
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.25,
        minStepLength: 2.0,
      },
      width: { enabled: true, baseLineWidth: 20.0, useProfileFactor: false },
    })
    const adaptiveSg = runStrokePipeline(points, {
      smoothing: { enabled: false },
      rdp: { enabled: true, epsilon: 1.0, incremental: { enabled: false } },
      interpolate: {
        enabled: true,
        spacingMode: 'width-adaptive',
        widthStepRatio: 0.25,
        minStepLength: 2.0,
        savitzkyGolay: { enabled: true, windowRadius: 24, polyOrder: 3, iterations: 2 },
      },
      width: { enabled: true, baseLineWidth: 20.0, useProfileFactor: false },
    })

    expect(adaptiveSg.strokes.length).toBe(adaptiveRaw.strokes.length)
    expect(adaptiveSg.strokes[0].length).toBeGreaterThan(2)
    expect(computeMaxCurvatureJump(adaptiveSg.strokes[0])).toBeLessThan(
      computeMaxCurvatureJump(adaptiveRaw.strokes[0])
    )
    // 始点・終点は完全保持される
    expect(adaptiveSg.strokes[0][0].x).toBeCloseTo(adaptiveRaw.strokes[0][0].x, 6)
    expect(adaptiveSg.strokes[0][0].y).toBeCloseTo(adaptiveRaw.strokes[0][0].y, 6)
    const lastIdxRaw = adaptiveRaw.strokes[0].length - 1
    const lastIdxSg = adaptiveSg.strokes[0].length - 1
    expect(adaptiveSg.strokes[0][lastIdxSg].x).toBeCloseTo(adaptiveRaw.strokes[0][lastIdxRaw].x, 6)
    expect(adaptiveSg.strokes[0][lastIdxSg].y).toBeCloseTo(adaptiveRaw.strokes[0][lastIdxRaw].y, 6)
  })

  it('protects tight circular loops from collapsing when turn guard is enabled', () => {
    const loopPoints: PointerRawPoint[] = []
    const radius = 12
    const stepArc = 4
    const count = 40
    for (let i = 0; i < count; i++) {
      const theta = (i * stepArc) / radius
      loopPoints.push(createPoint(radius * Math.cos(theta), radius * Math.sin(theta), i))
    }

    const unguarded = applySavitzkyGolayFilter(loopPoints, {
      enabled: true,
      windowRadius: 36,
      polyOrder: 3,
      sampleSpacing: 4,
      iterations: 2,
      enableTurnGuard: false,
    })
    const guarded = applySavitzkyGolayFilter(loopPoints, {
      enabled: true,
      windowRadius: 36,
      polyOrder: 3,
      sampleSpacing: 4,
      iterations: 2,
      enableTurnGuard: true,
      fullApplyMaxTurnDeg: 45,
      skipMinTurnDeg: 90,
    })

    let maxUnguardedDisp = 0
    let maxGuardedDisp = 0
    for (let i = 0; i < count; i++) {
      maxUnguardedDisp = Math.max(
        maxUnguardedDisp,
        Math.hypot(unguarded[i].x - loopPoints[i].x, unguarded[i].y - loopPoints[i].y)
      )
      maxGuardedDisp = Math.max(
        maxGuardedDisp,
        Math.hypot(guarded[i].x - loopPoints[i].x, guarded[i].y - loopPoints[i].y)
      )
    }

    expect(maxUnguardedDisp).toBeGreaterThan(5.0)
    expect(maxGuardedDisp).toBeLessThan(1e-6)
  })

  it('protects a loop segment while still smoothing a gentle tail within the same stroke', () => {
    const mixedPoints: PointerRawPoint[] = []
    const radius = 12
    const stepArc = 4
    let idx = 0
    // 前半: 小さいループ
    const loopSteps = 22
    for (let i = 0; i < loopSteps; i++) {
      const theta = (i * stepArc) / radius
      mixedPoints.push(createPoint(radius * Math.cos(theta), radius * Math.sin(theta), idx++))
    }
    const lastLoop = mixedPoints[mixedPoints.length - 1]
    // 後半: なだらかなうねり付きの長めの払い
    const tailSteps = 45
    for (let i = 1; i <= tailSteps; i++) {
      const x = lastLoop.x + i * stepArc
      const wobble = 2.5 * Math.sin((2 * Math.PI * (i * stepArc)) / 36)
      mixedPoints.push(createPoint(x, lastLoop.y + wobble, idx++))
    }

    const guarded = applySavitzkyGolayFilter(mixedPoints, {
      enabled: true,
      windowRadius: 24,
      polyOrder: 3,
      sampleSpacing: 4,
      iterations: 2,
      enableTurnGuard: true,
      fullApplyMaxTurnDeg: 45,
      skipMinTurnDeg: 90,
    })

    // 前半のループ領域は元形状がほぼそのまま保たれる
    let maxLoopDisp = 0
    for (let i = 0; i < loopSteps; i++) {
      maxLoopDisp = Math.max(
        maxLoopDisp,
        Math.hypot(guarded[i].x - mixedPoints[i].x, guarded[i].y - mixedPoints[i].y)
      )
    }
    expect(maxLoopDisp).toBeLessThan(1e-6)

    // 後半のなだらかな区間は SG でうねりがしっかり減衰する
    let rawTailErr = 0
    let smoothTailErr = 0
    for (let i = loopSteps + 12; i < mixedPoints.length - 10; i++) {
      rawTailErr += (mixedPoints[i].y - lastLoop.y) ** 2
      smoothTailErr += (guarded[i].y - lastLoop.y) ** 2
    }
    expect(Math.sqrt(smoothTailErr)).toBeLessThan(Math.sqrt(rawTailErr) * 0.5)
  })

  it('skips Savitzky-Golay smoothing for short segments below minArcLengthWindowRatio', () => {
    const shortArc: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      const x = i * 5
      const y = 3 * Math.sin((Math.PI * i) / 10)
      shortArc.push(createPoint(x, y, i))
    }

    const baseline = interpolateCatmullRom(shortArc, {
      stepLength: 5,
      maxAnglePerStepDeg: 0,
    })
    const skipped = interpolateCatmullRom(shortArc, {
      stepLength: 5,
      maxAnglePerStepDeg: 0,
      savitzkyGolay: {
        enabled: true,
        windowRadius: 40,
        polyOrder: 3,
        minArcLengthWindowRatio: 2.0,
      },
    })

    expect(skipped.length).toBe(baseline.length)
    for (let i = 0; i < baseline.length; i++) {
      expect(skipped[i].x).toBeCloseTo(baseline[i].x, 6)
      expect(skipped[i].y).toBeCloseTo(baseline[i].y, 6)
    }
  })

  it('auto-tunes larger windowRadius and iterations for gentle waves than tight waves', () => {
    const gentleWave: PointerRawPoint[] = []
    const tightWave: PointerRawPoint[] = []
    const step = 4
    const count = 140
    for (let i = 0; i < count; i++) {
      const x = i * step
      gentleWave.push(createPoint(x, 22 * Math.sin((2 * Math.PI * x) / 360), i))
      tightWave.push(createPoint(x, 22 * Math.sin((2 * Math.PI * x) / 90), i))
    }

    const baseParams = resolveSavitzkyGolayParams({
      enabled: true,
      windowRadius: 20,
      iterations: 1,
    })
    const autoTuneOpts = {
      mode: 'on-finish' as const,
      maxWindowRadius: 100,
      maxIterations: 4,
      curvatureRadiusRatio: 0.4,
      curvaturePercentile: 0.85,
      maxWindowArcLengthRatio: 0.25,
    }

    const gentleTuned = estimateAutoTunedSavitzkyGolayParams(
      gentleWave,
      step,
      (count - 1) * step,
      baseParams,
      autoTuneOpts,
      false
    )
    const tightTuned = estimateAutoTunedSavitzkyGolayParams(
      tightWave,
      step,
      (count - 1) * step,
      baseParams,
      autoTuneOpts,
      false
    )

    expect(gentleTuned.windowRadius).toBeGreaterThan(tightTuned.windowRadius)
    expect(gentleTuned.iterations).toBeGreaterThanOrEqual(tightTuned.iterations)
    expect(gentleTuned.windowRadius).toBeLessThanOrEqual(100)
    expect(tightTuned.windowRadius).toBeGreaterThanOrEqual(20)
  })

  it('respects on-finish vs realtime auto-tune modes during pushStrokePipeline and finishStrokePipeline', () => {
    const wave: PointerRawPoint[] = []
    for (let i = 0; i < 120; i++) {
      const x = i * 5
      wave.push(createPoint(x, 15 * Math.sin((2 * Math.PI * x) / 400), i))
    }

    const makeOpts = (mode: 'on-finish' | 'realtime') => ({
      smoothing: { enabled: false },
      rdp: { enabled: false },
      split: { enabled: false },
      interpolate: {
        enabled: true,
        spacingMode: 'fixed' as const,
        stepLength: 8,
        savitzkyGolay: {
          enabled: true,
          windowRadius: 20,
          polyOrder: 3,
          iterations: 1,
          autoTune: {
            mode,
            maxWindowRadius: 100,
            maxIterations: 4,
            curvatureRadiusRatio: 0.4,
            realtimeQuantizeStep: 8,
          },
        },
      },
    })

    // on-finish: 描画中は基準値（autoTuned=false）、確定時に自動調整適用（autoTuned=true）
    const finishState = createStrokePipelineState()
    let lastOnFinishPush
    for (let i = 0; i < wave.length; i++) {
      lastOnFinishPush = pushStrokePipeline(finishState, [wave[i]], makeOpts('on-finish'))
    }
    const pushMetricsFinishMode = lastOnFinishPush!.savitzkyGolayMetrics![0]
    expect(pushMetricsFinishMode.applied).toBe(true)
    expect(pushMetricsFinishMode.autoTuned).toBe(false)
    expect(pushMetricsFinishMode.windowRadius).toBeCloseTo(20, 5)
    expect(pushMetricsFinishMode.iterations).toBe(1)

    const finishFinal = finishStrokePipeline(finishState, makeOpts('on-finish'))
    const finalMetricsFinishMode = finishFinal.savitzkyGolayMetrics![0]
    expect(finalMetricsFinishMode.applied).toBe(true)
    expect(finalMetricsFinishMode.autoTuned).toBe(true)
    expect(finalMetricsFinishMode.windowRadius).toBeGreaterThan(20)

    // realtime: 描画中から autoTuned=true で追従
    const realtimeState = createStrokePipelineState()
    let lastRealtimePush
    for (let i = 0; i < wave.length; i++) {
      lastRealtimePush = pushStrokePipeline(realtimeState, [wave[i]], makeOpts('realtime'))
    }
    const pushMetricsRealtime = lastRealtimePush!.savitzkyGolayMetrics![0]
    expect(pushMetricsRealtime.applied).toBe(true)
    expect(pushMetricsRealtime.autoTuned).toBe(true)
    expect(pushMetricsRealtime.windowRadius).toBeGreaterThan(20)
    finishStrokePipeline(realtimeState, makeOpts('realtime'))
  })
})
