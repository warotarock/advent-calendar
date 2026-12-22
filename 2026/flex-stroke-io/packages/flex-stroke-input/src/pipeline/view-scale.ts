import { getBaseUnitPx } from '../common/scale'
import {
  ArcFivePointCornerOptions,
  DEFAULT_ARC_FIVE_POINT_LOCAL_CENTROID_RADIUS,
  StrokeSplitOptions,
} from '../geometry/types'
import { DEFAULT_INTERPOLATION_STEP_LENGTH } from '../interpolate/catmull-rom'
import {
  DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_RADIUS,
  DEFAULT_SG_AUTO_TUNE_REALTIME_QUANTIZE_STEP,
  DEFAULT_SG_MAX_DISPLACEMENT,
  DEFAULT_SG_WINDOW_RADIUS,
} from '../interpolate/savitzky-golay'
import {
  CatmullRomInterpolationOptions,
  SavitzkyGolayAutoTuneOptions,
  SavitzkyGolayOptions,
} from '../interpolate/types'
import { DEFAULT_BILATERAL_SPATIAL_SIGMA } from '../pressure/bilateral-filter'
import { BilateralPressureFilterOptions } from '../pressure/types'
import {
  DEFAULT_SMOOTHING_MAX_DISPLACEMENT,
  DEFAULT_SMOOTHING_SPATIAL_SIGMA,
} from '../smoothing/arc-length-smoother'
import { StrokeSmoothingCornerProtectionOptions, StrokeSmoothingOptions } from '../smoothing/types'
import {
  ApplyOpacityOptions,
  ApplyWidthOptions,
  PlateauPressureOptions,
} from '../styling/types'
import {
  DEFAULT_COMMIT_WINDOW_LENGTH,
  DEFAULT_INCREMENTAL_RDP_EPSILON,
  DEFAULT_MIN_COMMIT_STEP_RATIO,
  MIN_COMMIT_STEP_DISTANCE_LOWER_BOUND,
  StrokeInterpolationSpacingMode,
  StrokePipelineIncrementalOptions,
  StrokePipelineOptions,
} from './types'

/** ビューのズーム倍率除算における安全下限 */
export const DEFAULT_MIN_VIEW_SCALE = 0.05

/**
 * 画面空間の距離パラメータをワールド座標へ換算する際の既定下限値（ピクセル）
 */
export const DEFAULT_VIEW_SCALE_LOWER_BOUNDS = {
  smoothingSpatialSigma: 0.02,
  smoothingMaxDisplacement: 0.01,
  rdpEpsilon: 0.005,
  commitWindowLength: 0.5,
  minCommitStepDistance: 0.2,
  cornerBaseUnitPx: 0.1,
  arcFivePointSampleDistance: 0.05,
  arcFivePointLocalCentroidRadius: 0.0,
  bilateralSpatialSigma: 0.05,
  interpolationStepLength: 0.02,
  savitzkyGolayWindowRadius: 0.1,
  savitzkyGolaySampleSpacing: 0.02,
  savitzkyGolayMaxDisplacement: 0.01,
  savitzkyGolayAutoTuneMaxWindowRadius: 0.1,
  savitzkyGolayAutoTuneRealtimeQuantizeStep: 0.05,
} as const

export type ResolvedStrokeViewScaleLowerBounds = Record<
  keyof typeof DEFAULT_VIEW_SCALE_LOWER_BOUNDS,
  number
>

export type StrokeViewScaleLowerBounds = Partial<ResolvedStrokeViewScaleLowerBounds>

/**
 * ビューのズーム倍率を反映すべき「画面基準（スクリーン px）」の距離パラメータ群。
 * 新しい画面空間パラメータを追加する際は本型および scaleStrokePipelineOptions へ集約する。
 */
export interface ScreenSpaceStrokePipelineOptions {
  /** 座標スムージングの空間影響半径（画面 px） */
  smoothingSpatialSigma?: number
  /** 座標スムージングの最大許容変位（画面 px） */
  smoothingMaxDisplacement?: number
  /** RDP 許容誤差 ε（画面 px） */
  rdpEpsilon?: number
  /** インクリメンタル確定ウィンドウ長（画面 px） */
  commitWindowLength?: number
  /** 最小前進ステップ距離（画面 px） */
  minCommitStepDistance?: number
  /** デバイススケール基準単位長（画面 px） */
  cornerBaseUnitPx?: number
  /** 5点幾何モデルのサンプル距離 d（画面 px） */
  arcFivePointSampleDistance?: number
  /** 5点幾何モデルの局所重心半径（画面 px） */
  arcFivePointLocalCentroidRadius?: number
  /** バイラテラル筆圧平滑化の空間影響半径（画面 px） */
  bilateralSpatialSigma?: number
  /** 'fixed' モード時の補間サンプリング間隔（画面 px） */
  interpolationStepLength?: number
  /** Stage 4 Savitzky-Golay フィルタの片側窓長（画面 px） */
  savitzkyGolayWindowRadius?: number
  /** Stage 4 Savitzky-Golay フィルタの内部等間隔サンプル距離（画面 px） */
  savitzkyGolaySampleSpacing?: number
  /** Stage 4 Savitzky-Golay フィルタの最大許容変位（画面 px） */
  savitzkyGolayMaxDisplacement?: number
  /** Stage 4 Savitzky-Golay 自動調整時の最大半窓長（画面 px） */
  savitzkyGolayAutoTuneMaxWindowRadius?: number
  /** Stage 4 Savitzky-Golay リアルタイム自動調整の半窓長量子化ステップ（画面 px） */
  savitzkyGolayAutoTuneRealtimeQuantizeStep?: number
}

/**
 * ビューのズーム倍率に依存しない「キャンバス基準・不変量」のパラメータ群。
 * （太さ連動サンプリング、入り抜き、角度閾値、無次元比率、反復回数など）
 */
export interface CanvasSpaceStrokePipelineOptions {
  smoothing?: Omit<
    StrokeSmoothingOptions,
    'spatialSigma' | 'maxDisplacement' | 'deviceScaleOptions' | 'cornerProtection'
  > & {
    cornerProtection?: Omit<StrokeSmoothingCornerProtectionOptions, 'arcFivePoint'> & {
      arcFivePoint?: Omit<ArcFivePointCornerOptions, 'sampleDistance' | 'localCentroidRadius'>
    }
  }
  rdp?: {
    enabled?: boolean
    incremental?: Omit<
      StrokePipelineIncrementalOptions,
      'commitWindowLength' | 'minCommitStepDistance' | 'deviceScaleOptions'
    >
  }
  split?: Omit<StrokeSplitOptions, 'deviceScaleOptions' | 'arcFivePoint'> & {
    enabled?: boolean
    arcFivePoint?: Omit<ArcFivePointCornerOptions, 'sampleDistance' | 'localCentroidRadius'>
  }
  bilateral?: Omit<BilateralPressureFilterOptions, 'spatialSigma'> & { enabled?: boolean }
  interpolate?: Omit<CatmullRomInterpolationOptions, 'stepLength' | 'savitzkyGolay'> & {
    enabled?: boolean
    spacingMode?: StrokeInterpolationSpacingMode
    widthStepRatio?: number
    minStepLength?: number
    savitzkyGolay?: Omit<
      SavitzkyGolayOptions,
      'windowRadius' | 'sampleSpacing' | 'maxDisplacement' | 'autoTune'
    > & {
      autoTune?: Omit<
        SavitzkyGolayAutoTuneOptions,
        'maxWindowRadius' | 'realtimeQuantizeStep'
      >
    }
  }
  taper?: PlateauPressureOptions & {
    applyUnit?: 'group' | 'segment'
  }
  width?: ApplyWidthOptions
  opacity?: ApplyOpacityOptions
}

/**
 * 画面空間（スクリーン px）の距離値を、ビューのズーム倍率に応じてワールド座標へ換算し下限でクランプする
 */
export function scaleViewDistance(
  screenValue: number,
  viewScale: number,
  minWorldValue: number,
  minViewScale = DEFAULT_MIN_VIEW_SCALE
): number {
  const invScale = 1 / Math.max(viewScale, minViewScale)
  return Math.max(minWorldValue, screenValue * invScale)
}

function scaleOptionalPositiveDistance(
  screenValue: number | undefined,
  viewScale: number,
  minWorldValue: number
): number | undefined {
  if (screenValue === undefined) {
    return undefined
  }
  if (screenValue <= 0) {
    return 0
  }
  return scaleViewDistance(screenValue, viewScale, minWorldValue)
}

function scaleArcFivePointOptions(
  arcFivePoint: ArcFivePointCornerOptions | undefined,
  viewScale: number,
  bounds: ResolvedStrokeViewScaleLowerBounds
): ArcFivePointCornerOptions {
  const rawCentroidRadius =
    arcFivePoint?.localCentroidRadius ?? DEFAULT_ARC_FIVE_POINT_LOCAL_CENTROID_RADIUS
  return {
    ...arcFivePoint,
    sampleDistance: scaleOptionalPositiveDistance(
      arcFivePoint?.sampleDistance,
      viewScale,
      bounds.arcFivePointSampleDistance
    ),
    localCentroidRadius:
      rawCentroidRadius > 0
        ? scaleViewDistance(rawCentroidRadius, viewScale, bounds.arcFivePointLocalCentroidRadius)
        : 0,
  }
}

function scaleSavitzkyGolayOptions(
  sg: SavitzkyGolayOptions | undefined,
  viewScale: number,
  bounds: ResolvedStrokeViewScaleLowerBounds
): SavitzkyGolayOptions | undefined {
  if (sg === undefined) {
    return undefined
  }
  const rawMaxDisp = sg.maxDisplacement ?? DEFAULT_SG_MAX_DISPLACEMENT
  const scaledAutoTune =
    sg.autoTune !== undefined
      ? {
          ...sg.autoTune,
          maxWindowRadius: scaleViewDistance(
            sg.autoTune.maxWindowRadius ?? DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_RADIUS,
            viewScale,
            bounds.savitzkyGolayAutoTuneMaxWindowRadius
          ),
          realtimeQuantizeStep: scaleOptionalPositiveDistance(
            sg.autoTune.realtimeQuantizeStep ?? DEFAULT_SG_AUTO_TUNE_REALTIME_QUANTIZE_STEP,
            viewScale,
            bounds.savitzkyGolayAutoTuneRealtimeQuantizeStep
          ),
        }
      : undefined

  return {
    ...sg,
    windowRadius: scaleViewDistance(
      sg.windowRadius ?? DEFAULT_SG_WINDOW_RADIUS,
      viewScale,
      bounds.savitzkyGolayWindowRadius
    ),
    sampleSpacing: scaleOptionalPositiveDistance(
      sg.sampleSpacing,
      viewScale,
      bounds.savitzkyGolaySampleSpacing
    ),
    maxDisplacement:
      rawMaxDisp > 0
        ? scaleViewDistance(rawMaxDisp, viewScale, bounds.savitzkyGolayMaxDisplacement)
        : rawMaxDisp,
    ...(scaledAutoTune !== undefined ? { autoTune: scaledAutoTune } : {}),
  }
}

/**
 * 画面基準（スクリーン px）で記述された StrokePipelineOptions を受け取り、
 * ズーム倍率を反映すべき距離パラメータのみをワールド座標系へ一括換算した新しいオプションを返す。
 *
 * `'width-adaptive'` の `widthStepRatio` / `minStepLength`、`taper`、`width`、角度、無次元比率は換算しない。
 */
export function scaleStrokePipelineOptions(
  options: StrokePipelineOptions,
  viewScale: number,
  lowerBounds?: StrokeViewScaleLowerBounds
): StrokePipelineOptions {
  const bounds: ResolvedStrokeViewScaleLowerBounds = {
    ...DEFAULT_VIEW_SCALE_LOWER_BOUNDS,
    ...lowerBounds,
  }
  const defaultScreenBaseUnitPx = getBaseUnitPx()

  const result: StrokePipelineOptions = {
    ...options,
  }

  // Stage 1（前段）: 座標スムージング（設定が存在する場合のみ換算）
  if (options.smoothing !== undefined) {
    const sm = options.smoothing
    const rawMaxDisp = sm.maxDisplacement ?? DEFAULT_SMOOTHING_MAX_DISPLACEMENT
    const smBaseUnit = sm.deviceScaleOptions?.baseUnitPx ?? defaultScreenBaseUnitPx
    result.smoothing = {
      ...sm,
      spatialSigma: scaleViewDistance(
        sm.spatialSigma ?? DEFAULT_SMOOTHING_SPATIAL_SIGMA,
        viewScale,
        bounds.smoothingSpatialSigma
      ),
      maxDisplacement:
        rawMaxDisp > 0
          ? scaleViewDistance(rawMaxDisp, viewScale, bounds.smoothingMaxDisplacement)
          : rawMaxDisp,
      deviceScaleOptions: {
        ...sm.deviceScaleOptions,
        baseUnitPx: scaleViewDistance(smBaseUnit, viewScale, bounds.cornerBaseUnitPx),
      },
      cornerProtection: {
        ...sm.cornerProtection,
        arcFivePoint: scaleArcFivePointOptions(
          sm.cornerProtection?.arcFivePoint,
          viewScale,
          bounds
        ),
      },
    }
  }

  // Stage 1: RDP およびインクリメンタル確定
  const rdpEnabled = options.rdp?.enabled ?? true
  if (rdpEnabled) {
    const inc = options.rdp?.incremental
    const incBaseUnit =
      inc?.deviceScaleOptions?.baseUnitPx ??
      options.split?.deviceScaleOptions?.baseUnitPx ??
      defaultScreenBaseUnitPx
    const scaledCommitWindow = scaleViewDistance(
      inc?.commitWindowLength ?? DEFAULT_COMMIT_WINDOW_LENGTH,
      viewScale,
      bounds.commitWindowLength
    )
    const minCommitRatio = inc?.minCommitStepRatio ?? DEFAULT_MIN_COMMIT_STEP_RATIO
    const scaledMinCommitStep =
      inc?.minCommitStepDistance !== undefined
        ? scaleViewDistance(inc.minCommitStepDistance, viewScale, bounds.minCommitStepDistance)
        : Math.max(MIN_COMMIT_STEP_DISTANCE_LOWER_BOUND, scaledCommitWindow * minCommitRatio)

    result.rdp = {
      ...options.rdp,
      epsilon: scaleViewDistance(
        options.rdp?.epsilon ?? DEFAULT_INCREMENTAL_RDP_EPSILON,
        viewScale,
        bounds.rdpEpsilon
      ),
      incremental: {
        ...inc,
        commitWindowLength: scaledCommitWindow,
        minCommitStepDistance: scaledMinCommitStep,
        deviceScaleOptions: {
          ...inc?.deviceScaleOptions,
          baseUnitPx: scaleViewDistance(incBaseUnit, viewScale, bounds.cornerBaseUnitPx),
        },
      },
    }
  }

  // Stage 2: ストローク分割（角検出・分割）
  const splitEnabled = options.split?.enabled ?? true
  if (splitEnabled) {
    const splitBaseUnit = options.split?.deviceScaleOptions?.baseUnitPx ?? defaultScreenBaseUnitPx
    result.split = {
      ...options.split,
      deviceScaleOptions: {
        ...options.split?.deviceScaleOptions,
        baseUnitPx: scaleViewDistance(splitBaseUnit, viewScale, bounds.cornerBaseUnitPx),
      },
      arcFivePoint: scaleArcFivePointOptions(options.split?.arcFivePoint, viewScale, bounds),
    }
  }

  // Stage 3: 属性値平滑化（バイラテラル筆圧平滑化）
  const bilateralEnabled = options.bilateral?.enabled ?? true
  if (bilateralEnabled) {
    result.bilateral = {
      ...options.bilateral,
      spatialSigma: scaleViewDistance(
        options.bilateral?.spatialSigma ?? DEFAULT_BILATERAL_SPATIAL_SIGMA,
        viewScale,
        bounds.bilateralSpatialSigma
      ),
    }
  }

  // Stage 4: 曲線生成（'fixed' モード時の stepLength のみズーム換算、Savitzky-Golay の距離パラメータは両モードで換算）
  const interpEnabled = options.interpolate?.enabled ?? true
  if (interpEnabled) {
    const scaledSg = scaleSavitzkyGolayOptions(
      options.interpolate?.savitzkyGolay,
      viewScale,
      bounds
    )
    const shouldScaleStep = options.interpolate?.spacingMode !== 'width-adaptive'
    if (shouldScaleStep || scaledSg !== undefined) {
      result.interpolate = {
        ...options.interpolate,
        ...(shouldScaleStep
          ? {
              stepLength: scaleViewDistance(
                options.interpolate?.stepLength ?? DEFAULT_INTERPOLATION_STEP_LENGTH,
                viewScale,
                bounds.interpolationStepLength
              ),
            }
          : {}),
        ...(scaledSg !== undefined ? { savitzkyGolay: scaledSg } : {}),
      }
    }
  }

  return result
}

/**
 * 画面基準パラメータ群とキャンバス基準パラメータ群を明確に分離して受け取り、
 * 指定ビューズーム倍率に応じた StrokePipelineOptions を生成するファクトリ関数。
 */
export function createViewScaledStrokePipelineOptions(
  screenOptions: ScreenSpaceStrokePipelineOptions,
  canvasOptions: CanvasSpaceStrokePipelineOptions,
  viewScale: number,
  lowerBounds?: StrokeViewScaleLowerBounds
): StrokePipelineOptions {
  const sharedBaseUnit =
    screenOptions.cornerBaseUnitPx !== undefined
      ? { baseUnitPx: screenOptions.cornerBaseUnitPx }
      : undefined
  const sharedArcFivePoint = {
    ...(screenOptions.arcFivePointSampleDistance !== undefined
      ? { sampleDistance: screenOptions.arcFivePointSampleDistance }
      : {}),
    ...(screenOptions.arcFivePointLocalCentroidRadius !== undefined
      ? { localCentroidRadius: screenOptions.arcFivePointLocalCentroidRadius }
      : {}),
  }

  const unscaled: StrokePipelineOptions = {
    smoothing: canvasOptions.smoothing
      ? {
          ...canvasOptions.smoothing,
          ...(screenOptions.smoothingSpatialSigma !== undefined
            ? { spatialSigma: screenOptions.smoothingSpatialSigma }
            : {}),
          ...(screenOptions.smoothingMaxDisplacement !== undefined
            ? { maxDisplacement: screenOptions.smoothingMaxDisplacement }
            : {}),
          ...(sharedBaseUnit ? { deviceScaleOptions: sharedBaseUnit } : {}),
          cornerProtection: {
            ...canvasOptions.smoothing.cornerProtection,
            arcFivePoint: {
              ...canvasOptions.smoothing.cornerProtection?.arcFivePoint,
              ...sharedArcFivePoint,
            },
          },
        }
      : undefined,
    rdp: {
      ...canvasOptions.rdp,
      ...(screenOptions.rdpEpsilon !== undefined ? { epsilon: screenOptions.rdpEpsilon } : {}),
      incremental: {
        ...canvasOptions.rdp?.incremental,
        ...(screenOptions.commitWindowLength !== undefined
          ? { commitWindowLength: screenOptions.commitWindowLength }
          : {}),
        ...(screenOptions.minCommitStepDistance !== undefined
          ? { minCommitStepDistance: screenOptions.minCommitStepDistance }
          : {}),
        ...(sharedBaseUnit ? { deviceScaleOptions: sharedBaseUnit } : {}),
      },
    },
    split: {
      ...canvasOptions.split,
      ...(sharedBaseUnit ? { deviceScaleOptions: sharedBaseUnit } : {}),
      arcFivePoint: {
        ...canvasOptions.split?.arcFivePoint,
        ...sharedArcFivePoint,
      },
    },
    bilateral: {
      ...canvasOptions.bilateral,
      ...(screenOptions.bilateralSpatialSigma !== undefined
        ? { spatialSigma: screenOptions.bilateralSpatialSigma }
        : {}),
    },
    interpolate: {
      ...canvasOptions.interpolate,
      ...(screenOptions.interpolationStepLength !== undefined
        ? { stepLength: screenOptions.interpolationStepLength }
        : {}),
      ...(canvasOptions.interpolate?.savitzkyGolay !== undefined ||
      screenOptions.savitzkyGolayWindowRadius !== undefined ||
      screenOptions.savitzkyGolaySampleSpacing !== undefined ||
      screenOptions.savitzkyGolayMaxDisplacement !== undefined ||
      screenOptions.savitzkyGolayAutoTuneMaxWindowRadius !== undefined ||
      screenOptions.savitzkyGolayAutoTuneRealtimeQuantizeStep !== undefined
        ? {
            savitzkyGolay: {
              ...canvasOptions.interpolate?.savitzkyGolay,
              ...(screenOptions.savitzkyGolayWindowRadius !== undefined
                ? { windowRadius: screenOptions.savitzkyGolayWindowRadius }
                : {}),
              ...(screenOptions.savitzkyGolaySampleSpacing !== undefined
                ? { sampleSpacing: screenOptions.savitzkyGolaySampleSpacing }
                : {}),
              ...(screenOptions.savitzkyGolayMaxDisplacement !== undefined
                ? { maxDisplacement: screenOptions.savitzkyGolayMaxDisplacement }
                : {}),
              ...(canvasOptions.interpolate?.savitzkyGolay?.autoTune !== undefined ||
              screenOptions.savitzkyGolayAutoTuneMaxWindowRadius !== undefined ||
              screenOptions.savitzkyGolayAutoTuneRealtimeQuantizeStep !== undefined
                ? {
                    autoTune: {
                      ...canvasOptions.interpolate?.savitzkyGolay?.autoTune,
                      ...(screenOptions.savitzkyGolayAutoTuneMaxWindowRadius !== undefined
                        ? { maxWindowRadius: screenOptions.savitzkyGolayAutoTuneMaxWindowRadius }
                        : {}),
                      ...(screenOptions.savitzkyGolayAutoTuneRealtimeQuantizeStep !== undefined
                        ? {
                            realtimeQuantizeStep:
                              screenOptions.savitzkyGolayAutoTuneRealtimeQuantizeStep,
                          }
                        : {}),
                    },
                  }
                : {}),
            },
          }
        : {}),
    },
    taper: canvasOptions.taper,
    width: canvasOptions.width,
    opacity: canvasOptions.opacity,
  }

  return scaleStrokePipelineOptions(unscaled, viewScale, lowerBounds)
}
