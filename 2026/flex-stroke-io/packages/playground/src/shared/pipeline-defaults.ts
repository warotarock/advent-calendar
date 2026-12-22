import {
  ArcFivePointCornerOptions,
  BilateralPressureFilterOptions,
  CatmullRomInterpolationOptions,
  CornerDetectionMode,
  DEFAULT_ARC_FIVE_POINT_LINEAR_TO_CORNER_RATIO,
  DEFAULT_ARC_FIVE_POINT_LOCAL_CENTROID_RADIUS,
  DEFAULT_ARC_FIVE_POINT_MAX_LINEAR_DEVIATION_DEG,
  DEFAULT_ARC_FIVE_POINT_PROTECT_FULL_ANGLE_DEG,
  DEFAULT_ARC_FIVE_POINT_PROTECT_START_ANGLE_DEG,
  DEFAULT_COMMIT_WINDOW_LENGTH,
  DEFAULT_CONSTANT_PRESSURE,
  DEFAULT_CURVE_TYPE,
  DEFAULT_EMULATION_SEED,
  DEFAULT_MIN_COMMIT_STEP_RATIO,
  DEFAULT_MIN_END_STEP_RATIO,
  DEFAULT_MIN_TURN_ANGLE_FOR_ACCUMULATION_DEG,
  DEFAULT_MIN_WIDTH_ADAPTIVE_STEP_LENGTH,
  DEFAULT_PLATEAU_PERCENTILE,
  DEFAULT_PLATEAU_STRENGTH,
  DEFAULT_SG_AUTO_TUNE_CURVATURE_PERCENTILE,
  DEFAULT_SG_AUTO_TUNE_CURVATURE_RADIUS_RATIO,
  DEFAULT_SG_AUTO_TUNE_MAX_ITERATIONS,
  DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_ARC_LENGTH_RATIO,
  DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_RADIUS,
  DEFAULT_SG_AUTO_TUNE_MODE,
  DEFAULT_SG_AUTO_TUNE_REALTIME_QUANTIZE_STEP,
  DEFAULT_SG_ENABLE_TURN_GUARD,
  DEFAULT_SG_FULL_APPLY_MAX_TURN_DEG,
  DEFAULT_SG_ITERATIONS,
  DEFAULT_SG_MAX_DISPLACEMENT,
  DEFAULT_SG_MIN_ARC_LENGTH_WINDOW_RATIO,
  DEFAULT_SG_POLY_ORDER,
  DEFAULT_SG_SKIP_MIN_TURN_DEG,
  DEFAULT_SG_WINDOW_RADIUS,
  DEFAULT_SMOOTHING_ITERATIONS,
  SavitzkyGolayAutoTuneMode,
  DEFAULT_SMOOTHING_MAX_DISPLACEMENT,
  DEFAULT_SMOOTHING_SPATIAL_SIGMA,
  DEFAULT_SMOOTHING_TAUBIN_LAMBDA,
  DEFAULT_SMOOTHING_TAUBIN_MU,
  DEFAULT_SPIKE_PROBABILITY,
  DEFAULT_TAPER_IN_LENGTH,
  DEFAULT_TAPER_IN_RATIO,
  DEFAULT_TAPER_IN_START_PRESSURE,
  DEFAULT_TAPER_OUT_LENGTH,
  DEFAULT_TAPER_OUT_RATIO,
  DEFAULT_TAPER_OUT_END_PRESSURE,
  DEFAULT_WIDTH_STEP_RATIO,
  PlateauPressureOptions,
  PressureEmulationOptions,
  StrokeInterpolationSpacingMode,
  StrokeSplitOptions,
} from 'flex-stroke-input'

/**
 * プレイグラウンド（GPUストローク入力／ストローク入力パイプライン）で共有する
 * 各処理モジュールのパラメータデフォルト値型定義
 */
export interface PlaygroundPipelineDefaults {
  input: {
    baseMoveThreshold: number
  }
  pressureEmulation: Required<
    Pick<PressureEmulationOptions, 'pattern' | 'seed' | 'constantPressure' | 'spikeProbability'>
  > & {
    noiseLevel: number | undefined
  }
  smoothing: {
    enabled: boolean
    spatialSigma: number
    maxDisplacement: number
    iterations: number
    taubinLambda: number
    taubinMu: number
    cornerProtectionEnabled: boolean
    blockAcrossBarriers: boolean
    protectStartAngleDeg: number
    protectFullAngleDeg: number
  }
  rdp: {
    epsilon: number
  }
  incremental: {
    enabled: boolean
    commitWindowLength: number
    minCommitStepRatio: number
    enableCornerCommit: boolean
    enableWindowCommit: boolean
  }
  split: Required<
    Pick<
      StrokeSplitOptions,
      'detectionMode' | 'minCornerAngleDeg' | 'maxCornerVertexCount' | 'minTurnAngleForAccumulationDeg'
    >
  > & {
    arcFivePoint: Required<
      Pick<
        ArcFivePointCornerOptions,
        | 'sampleDistance'
        | 'localCentroidRadius'
        | 'maxLinearDeviationDeg'
        | 'linearToCornerAngleRatio'
        | 'enableShortScaleFallback'
        | 'enableIntersectionFitting'
      >
    >
  }
  bilateral: Required<
    Pick<BilateralPressureFilterOptions, 'spatialSigma' | 'rangeSigma'>
  >
  interpolate: Required<
    Pick<
      CatmullRomInterpolationOptions,
      | 'stepLength'
      | 'minEndStepRatio'
      | 'maxAnglePerStepDeg'
      | 'enableMinSteps'
      | 'curveType'
      | 'subdivisionsPerSegment'
    >
  > & {
    spacingMode: StrokeInterpolationSpacingMode
    widthStepRatio: number
    minStepLength: number
    savitzkyGolay: {
      enabled: boolean
      windowRadius: number
      polyOrder: number
      iterations: number
      maxDisplacement: number
      enableTurnGuard: boolean
      fullApplyMaxTurnDeg: number
      skipMinTurnDeg: number
      minArcLengthWindowRatio: number
      autoTune: {
        mode: SavitzkyGolayAutoTuneMode
        maxWindowRadius: number
        maxIterations: number
        curvatureRadiusRatio: number
        curvaturePercentile: number
        maxWindowArcLengthRatio: number
        realtimeQuantizeStep: number
      }
    }
  }
  taper: Required<
    Pick<
      PlateauPressureOptions,
      | 'profileMode'
      | 'bezierPreset'
      | 'taperLengthUnit'
      | 'taperInLength'
      | 'taperInRatio'
      | 'taperInStartPressure'
      | 'taperOutLength'
      | 'taperOutRatio'
      | 'taperOutEndPressure'
      | 'plateauStrength'
      | 'plateauPercentile'
    >
  > & {
    taperApplyUnit: 'group' | 'segment'
  }
}

/**
 * リサンプリング間隔に対して、レンダラ側の端点隣接頂点吸収上限を連携させる倍率（>= 1.0）。
 */
export const DEFAULT_ENDPOINT_COLLAPSE_STEP_MULTIPLIER = 1.2

/**
 * パイプライン確認ページで太さ連動サンプリングをプレビューする際の基準線幅（直径 px）。
 */
export const DEFAULT_STAMP_PREVIEW_LINE_WIDTH = 24.0

/**
 * プレイグラウンド共通の各処理パラメータデフォルト値
 */
export const DEFAULT_PIPELINE_PARAMS = {
  input: {
    baseMoveThreshold: 1.5,
  },
  pressureEmulation: {
    pattern: 'raw',
    seed: DEFAULT_EMULATION_SEED,
    constantPressure: DEFAULT_CONSTANT_PRESSURE,
    noiseLevel: undefined,
    spikeProbability: DEFAULT_SPIKE_PROBABILITY,
  },
  smoothing: {
    enabled: true,
    spatialSigma: DEFAULT_SMOOTHING_SPATIAL_SIGMA,
    maxDisplacement: DEFAULT_SMOOTHING_MAX_DISPLACEMENT,
    iterations: DEFAULT_SMOOTHING_ITERATIONS,
    taubinLambda: DEFAULT_SMOOTHING_TAUBIN_LAMBDA,
    taubinMu: DEFAULT_SMOOTHING_TAUBIN_MU,
    cornerProtectionEnabled: true,
    blockAcrossBarriers: true,
    protectStartAngleDeg: DEFAULT_ARC_FIVE_POINT_PROTECT_START_ANGLE_DEG,
    protectFullAngleDeg: DEFAULT_ARC_FIVE_POINT_PROTECT_FULL_ANGLE_DEG,
  },
  rdp: {
    epsilon: 1.5,
  },
  incremental: {
    enabled: true,
    commitWindowLength: DEFAULT_COMMIT_WINDOW_LENGTH,
    minCommitStepRatio: DEFAULT_MIN_COMMIT_STEP_RATIO,
    enableCornerCommit: true,
    enableWindowCommit: true,
  },
  split: {
    detectionMode: 'arc-five-point' as CornerDetectionMode,
    minCornerAngleDeg: 70.0,
    maxCornerVertexCount: 1,
    minTurnAngleForAccumulationDeg: DEFAULT_MIN_TURN_ANGLE_FOR_ACCUMULATION_DEG,
    arcFivePoint: {
      sampleDistance: 12.0,
      localCentroidRadius: DEFAULT_ARC_FIVE_POINT_LOCAL_CENTROID_RADIUS,
      maxLinearDeviationDeg: DEFAULT_ARC_FIVE_POINT_MAX_LINEAR_DEVIATION_DEG,
      linearToCornerAngleRatio: DEFAULT_ARC_FIVE_POINT_LINEAR_TO_CORNER_RATIO,
      enableShortScaleFallback: true,
      enableIntersectionFitting: true,
    },
  },
  bilateral: {
    spatialSigma: 12.0,
    rangeSigma: 0.15,
  },
  interpolate: {
    stepLength: 8.0,
    minEndStepRatio: DEFAULT_MIN_END_STEP_RATIO,
    maxAnglePerStepDeg: 30.0,
    enableMinSteps: true,
    curveType: DEFAULT_CURVE_TYPE,
    subdivisionsPerSegment: 4,
    spacingMode: 'fixed' as StrokeInterpolationSpacingMode,
    widthStepRatio: DEFAULT_WIDTH_STEP_RATIO,
    minStepLength: DEFAULT_MIN_WIDTH_ADAPTIVE_STEP_LENGTH,
    savitzkyGolay: {
      enabled: true,
      windowRadius: DEFAULT_SG_WINDOW_RADIUS,
      polyOrder: DEFAULT_SG_POLY_ORDER,
      iterations: DEFAULT_SG_ITERATIONS,
      maxDisplacement: DEFAULT_SG_MAX_DISPLACEMENT,
      enableTurnGuard: DEFAULT_SG_ENABLE_TURN_GUARD,
      fullApplyMaxTurnDeg: DEFAULT_SG_FULL_APPLY_MAX_TURN_DEG,
      skipMinTurnDeg: DEFAULT_SG_SKIP_MIN_TURN_DEG,
      minArcLengthWindowRatio: DEFAULT_SG_MIN_ARC_LENGTH_WINDOW_RATIO,
      autoTune: {
        mode: DEFAULT_SG_AUTO_TUNE_MODE,
        maxWindowRadius: DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_RADIUS,
        maxIterations: DEFAULT_SG_AUTO_TUNE_MAX_ITERATIONS,
        curvatureRadiusRatio: DEFAULT_SG_AUTO_TUNE_CURVATURE_RADIUS_RATIO,
        curvaturePercentile: DEFAULT_SG_AUTO_TUNE_CURVATURE_PERCENTILE,
        maxWindowArcLengthRatio: DEFAULT_SG_AUTO_TUNE_MAX_WINDOW_ARC_LENGTH_RATIO,
        realtimeQuantizeStep: DEFAULT_SG_AUTO_TUNE_REALTIME_QUANTIZE_STEP,
      },
    },
  },
  taper: {
    profileMode: 'bezier',
    bezierPreset: 'fatten_middle',
    taperApplyUnit: 'group',
    taperLengthUnit: 'ratio',
    taperInLength: DEFAULT_TAPER_IN_LENGTH,
    taperInRatio: DEFAULT_TAPER_IN_RATIO,
    taperInStartPressure: DEFAULT_TAPER_IN_START_PRESSURE,
    taperOutLength: DEFAULT_TAPER_OUT_LENGTH,
    taperOutRatio: DEFAULT_TAPER_OUT_RATIO,
    taperOutEndPressure: DEFAULT_TAPER_OUT_END_PRESSURE,
    plateauStrength: DEFAULT_PLATEAU_STRENGTH,
    plateauPercentile: DEFAULT_PLATEAU_PERCENTILE,
  },
} as const satisfies PlaygroundPipelineDefaults
