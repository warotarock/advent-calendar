import { describe, expect, it } from 'vitest'
import {
  createViewScaledStrokePipelineOptions,
  DEFAULT_VIEW_SCALE_LOWER_BOUNDS,
  PointerRawPoint,
  runStrokePipeline,
  scaleStrokePipelineOptions,
} from '../src'

function createPoint(x: number, y: number, idx = 0, pressure = 0.7): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp: 1000 + idx * 16,
    pointerType: 'pen',
  }
}

describe('view-scale pipeline options helper', () => {
  it('scales screen-space distance options while preserving canvas-space and invariant options', () => {
    const scaled = createViewScaledStrokePipelineOptions(
      {
        smoothingSpatialSigma: 6.0,
        smoothingMaxDisplacement: 2.5,
        rdpEpsilon: 2.0,
        commitWindowLength: 100.0,
        cornerBaseUnitPx: 16.0,
        arcFivePointSampleDistance: 12.0,
        arcFivePointLocalCentroidRadius: 1.5,
        bilateralSpatialSigma: 12.0,
        interpolationStepLength: 8.0,
        savitzkyGolayWindowRadius: 24.0,
        savitzkyGolaySampleSpacing: 4.0,
        savitzkyGolayMaxDisplacement: 6.0,
        savitzkyGolayAutoTuneMaxWindowRadius: 100.0,
        savitzkyGolayAutoTuneRealtimeQuantizeStep: 8.0,
      },
      {
        smoothing: { enabled: true, iterations: 2 },
        rdp: { enabled: true },
        split: {
          enabled: true,
          detectionMode: 'arc-five-point',
          minCornerAngleDeg: 75.0,
        },
        bilateral: { enabled: true, rangeSigma: 0.15 },
        interpolate: {
          enabled: true,
          spacingMode: 'fixed',
          maxAnglePerStepDeg: 30.0,
          savitzkyGolay: {
            enabled: true,
            polyOrder: 3,
            iterations: 2,
          },
        },
        taper: { enabled: true, taperInLength: 40.0, taperInRatio: 0.2 },
        width: { enabled: true, baseLineWidth: 24.0 },
      },
      4.0
    )

    // ズーム換算される項目 (1 / 4)
    expect(scaled.smoothing?.spatialSigma).toBeCloseTo(1.5, 5)
    expect(scaled.smoothing?.maxDisplacement).toBeCloseTo(0.625, 5)
    expect(scaled.smoothing?.deviceScaleOptions?.baseUnitPx).toBeCloseTo(4.0, 5)
    expect(scaled.smoothing?.cornerProtection?.arcFivePoint?.sampleDistance).toBeCloseTo(3.0, 5)
    expect(scaled.smoothing?.cornerProtection?.arcFivePoint?.localCentroidRadius).toBeCloseTo(0.375, 5)
    expect(scaled.rdp?.epsilon).toBeCloseTo(0.5, 5)
    expect(scaled.rdp?.incremental?.commitWindowLength).toBeCloseTo(25.0, 5)
    expect(scaled.split?.deviceScaleOptions?.baseUnitPx).toBeCloseTo(4.0, 5)
    expect(scaled.split?.arcFivePoint?.sampleDistance).toBeCloseTo(3.0, 5)
    expect(scaled.bilateral?.spatialSigma).toBeCloseTo(3.0, 5)
    expect(scaled.interpolate?.stepLength).toBeCloseTo(2.0, 5)
    expect(scaled.interpolate?.savitzkyGolay?.windowRadius).toBeCloseTo(6.0, 5)
    expect(scaled.interpolate?.savitzkyGolay?.sampleSpacing).toBeCloseTo(1.0, 5)
    expect(scaled.interpolate?.savitzkyGolay?.maxDisplacement).toBeCloseTo(1.5, 5)
    expect(scaled.interpolate?.savitzkyGolay?.autoTune?.maxWindowRadius).toBeCloseTo(25.0, 5)
    expect(scaled.interpolate?.savitzkyGolay?.autoTune?.realtimeQuantizeStep).toBeCloseTo(2.0, 5)

    // ズーム換算されない項目
    expect(scaled.smoothing?.iterations).toBe(2)
    expect(scaled.split?.minCornerAngleDeg).toBe(75.0)
    expect(scaled.bilateral?.rangeSigma).toBe(0.15)
    expect(scaled.interpolate?.maxAnglePerStepDeg).toBe(30.0)
    expect(scaled.interpolate?.savitzkyGolay?.polyOrder).toBe(3)
    expect(scaled.interpolate?.savitzkyGolay?.iterations).toBe(2)
    expect(scaled.taper?.taperInLength).toBe(40.0)
    expect(scaled.taper?.taperInRatio).toBe(0.2)
    expect(scaled.width?.baseLineWidth).toBe(24.0)
  })

  it('does not scale width-adaptive parameters and enforces world lower bounds at extreme zoom', () => {
    const scaled = scaleStrokePipelineOptions(
      {
        rdp: { enabled: true, epsilon: 1.5 },
        interpolate: {
          enabled: true,
          spacingMode: 'width-adaptive',
          widthStepRatio: 0.15,
          minStepLength: 5.0,
          stepLength: 8.0,
          savitzkyGolay: {
            enabled: true,
            windowRadius: 24.0,
          },
        },
        width: { enabled: true, baseLineWidth: 24.0 },
      },
      1000.0
    )

    expect(scaled.rdp?.epsilon).toBe(DEFAULT_VIEW_SCALE_LOWER_BOUNDS.rdpEpsilon)
    expect(scaled.interpolate?.widthStepRatio).toBe(0.15)
    expect(scaled.interpolate?.minStepLength).toBe(5.0)
    expect(scaled.interpolate?.stepLength).toBe(8.0)
    expect(scaled.interpolate?.savitzkyGolay?.windowRadius).toBe(
      DEFAULT_VIEW_SCALE_LOWER_BOUNDS.savitzkyGolayWindowRadius
    )
    expect(scaled.width?.baseLineWidth).toBe(24.0)
  })

  it('produces zoom-invariant geometry across 1x and 4x view scales for identical screen-space strokes', () => {
    // 画面上で同じ見え方の「円弧 + 90°角 + 直線」ストロークを scale=1 と scale=4 で生成
    const rawScale1: PointerRawPoint[] = []
    for (let i = 0; i <= 24; i++) {
      const t = (i / 24) * (Math.PI * 0.5)
      const jitter = i === 0 ? 0 : i % 2 === 0 ? 0.8 : -0.8
      rawScale1.push(
        createPoint(100 + Math.cos(Math.PI - t) * 80 + jitter, 100 - Math.sin(Math.PI - t) * 80, i)
      )
    }
    const cornerIdx = rawScale1.length - 1
    const cornerPt = rawScale1[cornerIdx]
    for (let i = 1; i <= 15; i++) {
      const jitter = i === 15 ? 0 : i % 2 === 0 ? 0.8 : -0.8
      rawScale1.push(createPoint(cornerPt.x + jitter, cornerPt.y + i * 8, cornerIdx + i))
    }

    const zoom = 4.0
    const rawScale4 = rawScale1.map((p) => ({
      ...p,
      x: p.x / zoom,
      y: p.y / zoom,
    }))

    const buildBase = (scale: number) =>
      createViewScaledStrokePipelineOptions(
        {
          smoothingSpatialSigma: 6.0,
          smoothingMaxDisplacement: 2.5,
          rdpEpsilon: 1.5,
          commitWindowLength: 100.0,
          cornerBaseUnitPx: 16.0,
          arcFivePointSampleDistance: 12.0,
          arcFivePointLocalCentroidRadius: 1.5,
          bilateralSpatialSigma: 12.0,
          interpolationStepLength: 8.0,
        },
        {
          smoothing: { enabled: true, iterations: 2 },
          rdp: { enabled: true, incremental: { enabled: true } },
          split: { enabled: true, detectionMode: 'arc-five-point', minCornerAngleDeg: 70.0 },
          bilateral: { enabled: true },
          interpolate: { enabled: true, spacingMode: 'fixed', maxAnglePerStepDeg: 30.0 },
        },
        scale
      )

    const res1 = runStrokePipeline(rawScale1, { ...buildBase(1.0), simulateIncremental: true })
    const res4 = runStrokePipeline(rawScale4, { ...buildBase(zoom), simulateIncremental: true })

    // 分割数・角検出数・単純化頂点数が一致すること（円弧が2頂点化せず保持されること）
    expect(res1.corners.length).toBe(1)
    expect(res4.corners.length).toBe(1)
    expect(res1.strokes.length).toBe(2)
    expect(res4.strokes.length).toBe(2)
    expect(res1.simplifiedPoints.length).toBeGreaterThan(5)
    expect(Math.abs(res1.simplifiedPoints.length - res4.simplifiedPoints.length)).toBeLessThanOrEqual(1)
    expect(Math.abs(res1.strokes[0].length - res4.strokes[0].length)).toBeLessThanOrEqual(1)

    // 4x の角位置を画面座標に戻すと 1x の角位置とほぼ一致すること
    expect(res4.corners[0].cornerPoint.x * zoom).toBeCloseTo(res1.corners[0].cornerPoint.x, 1)
    expect(res4.corners[0].cornerPoint.y * zoom).toBeCloseTo(res1.corners[0].cornerPoint.y, 1)
  })

  it('maintains zoom-invariant geometry up to 50x zoom including Savitzky-Golay and incremental cursors', () => {
    const rawScale1: PointerRawPoint[] = []
    for (let i = 0; i <= 40; i++) {
      const x = i * 6
      const y = 100 + Math.sin(i * 0.12) * 30 + (i % 2 === 0 ? 1.0 : -1.0)
      rawScale1.push(createPoint(x, y, i, 0.5 + 0.3 * Math.sin(i * 0.05)))
    }
    const cornerIdx = rawScale1.length - 1
    const cornerPt = rawScale1[cornerIdx]
    for (let i = 1; i <= 20; i++) {
      rawScale1.push(createPoint(cornerPt.x, cornerPt.y + i * 8, cornerIdx + i, 0.7))
    }

    const zoom = 50.0
    const rawScale50 = rawScale1.map((p) => ({
      ...p,
      x: p.x / zoom,
      y: p.y / zoom,
    }))

    const buildOpts = (scale: number) =>
      createViewScaledStrokePipelineOptions(
        {
          smoothingSpatialSigma: 6.0,
          smoothingMaxDisplacement: 2.5,
          rdpEpsilon: 1.5,
          commitWindowLength: 100.0,
          cornerBaseUnitPx: 16.0,
          arcFivePointSampleDistance: 12.0,
          arcFivePointLocalCentroidRadius: 1.5,
          bilateralSpatialSigma: 12.0,
          interpolationStepLength: 8.0,
          savitzkyGolayWindowRadius: 24.0,
        },
        {
          smoothing: { enabled: true, iterations: 2 },
          rdp: { enabled: true, incremental: { enabled: true } },
          split: { enabled: true, detectionMode: 'arc-five-point', minCornerAngleDeg: 70.0 },
          bilateral: { enabled: true },
          interpolate: {
            enabled: true,
            spacingMode: 'fixed',
            maxAnglePerStepDeg: 30.0,
            savitzkyGolay: {
              enabled: true,
              polyOrder: 3,
              iterations: 1,
              enableTurnGuard: true,
            },
          },
        },
        scale
      )

    const res1 = runStrokePipeline(rawScale1, { ...buildOpts(1.0), simulateIncremental: true })
    const res50 = runStrokePipeline(rawScale50, { ...buildOpts(zoom), simulateIncremental: true })

    expect(res1.corners.length).toBe(1)
    expect(res50.corners.length).toBe(1)
    expect(res1.strokes.length).toBe(2)
    expect(res50.strokes.length).toBe(2)
    expect(Math.abs(res1.strokes[0].length - res50.strokes[0].length)).toBeLessThanOrEqual(1)
    expect(Math.abs(res1.strokes[1].length - res50.strokes[1].length)).toBeLessThanOrEqual(1)

    // 50x の角位置・中間点座標を画面座標へ戻すと 1x と一致すること
    expect(res50.corners[0].cornerPoint.x * zoom).toBeCloseTo(res1.corners[0].cornerPoint.x, 1)
    expect(res50.corners[0].cornerPoint.y * zoom).toBeCloseTo(res1.corners[0].cornerPoint.y, 1)

    const midIdx = Math.floor(Math.min(res1.strokes[0].length, res50.strokes[0].length) / 2)
    expect(res50.strokes[0][midIdx].x * zoom).toBeCloseTo(res1.strokes[0][midIdx].x, 1)
    expect(res50.strokes[0][midIdx].y * zoom).toBeCloseTo(res1.strokes[0][midIdx].y, 1)

    // autoTune の画面基準距離パラメータも 50x で正確に 1/50 換算されること
    const autoScaled50 = createViewScaledStrokePipelineOptions(
      {
        savitzkyGolayWindowRadius: 24.0,
        savitzkyGolayAutoTuneMaxWindowRadius: 100.0,
        savitzkyGolayAutoTuneRealtimeQuantizeStep: 8.0,
      },
      {
        interpolate: {
          enabled: true,
          savitzkyGolay: {
            enabled: true,
            autoTune: { mode: 'realtime', maxIterations: 4, curvatureRadiusRatio: 0.4 },
          },
        },
      },
      50.0
    )
    expect(autoScaled50.interpolate?.savitzkyGolay?.autoTune?.maxWindowRadius).toBeCloseTo(2.0, 5)
    expect(autoScaled50.interpolate?.savitzkyGolay?.autoTune?.realtimeQuantizeStep).toBeCloseTo(
      0.16,
      5
    )
  })
})
