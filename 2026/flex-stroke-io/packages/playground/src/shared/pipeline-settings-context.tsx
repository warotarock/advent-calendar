import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  ApplyOpacityOptions,
  ApplyWidthOptions,
  BezierTaperPreset,
  CatmullRomCurveType,
  CornerDetectionMode,
  createViewScaledStrokePipelineOptions,
  getBaseUnitPx,
  SavitzkyGolayAutoTuneMode,
  StrokeInterpolationSpacingMode,
  StrokePipelineOptions,
  StrokeProfileMode,
} from 'flex-stroke-input'
import { DEFAULT_PIPELINE_PARAMS } from './pipeline-defaults'

const STORAGE_KEY = 'flex-stroke-io:playground:pipeline-settings:v2'
const LEGACY_STORAGE_KEY_V1 = 'flex-stroke-io:playground:pipeline-settings:v1'

export interface SharedPipelineSettings {
  // 座標スムージング
  smoothingEnabled: boolean
  smoothingSpatialSigma: number
  smoothingMaxDisplacement: number
  smoothingIterations: number
  smoothingCornerProtectionEnabled: boolean
  smoothingBlockAcrossBarriers: boolean
  smoothingProtectStartAngleDeg: number
  smoothingProtectFullAngleDeg: number

  // 頂点間引き (RDP) & インクリメンタル確定
  rdpEnabled: boolean
  rdpEpsilon: number
  enableIncrementalCommit: boolean
  commitWindowLength: number
  enableCornerCommit: boolean
  enableWindowCommit: boolean

  // ストローク分割
  enableCornerSplit: boolean
  cornerDetectionMode: CornerDetectionMode
  minCornerAngleDeg: number
  maxCornerVertexCount: number
  minTurnAngleForAccumulationDeg: number
  arcFivePointSampleDistance: number
  arcFivePointLocalCentroidRadius: number
  arcFivePointMaxLinearDeviationDeg: number
  arcFivePointEnableShortScale: boolean
  arcFivePointEnableIntersectionFitting: boolean

  // 筆圧平滑化（バイラテラル）
  bilateralEnabled: boolean
  spatialSigma: number
  rangeSigma: number

  // 曲線補間・リサンプリング (Catmull-Rom)
  interpolateEnabled: boolean
  interpolationStepLength: number
  maxAnglePerStepDeg: number
  enableMinSteps: boolean
  curveType: CatmullRomCurveType
  subdivisionsPerSegment: number
  spacingMode: StrokeInterpolationSpacingMode
  widthStepRatio: number
  minStepLength: number
  sgEnabled: boolean
  sgWindowRadius: number
  sgPolyOrder: number
  sgIterations: number
  sgMaxDisplacement: number
  sgEnableTurnGuard: boolean
  sgFullApplyMaxTurnDeg: number
  sgSkipMinTurnDeg: number
  sgMinArcLengthWindowRatio: number
  sgAutoTuneMode: SavitzkyGolayAutoTuneMode
  sgAutoTuneMaxWindowRadius: number
  sgAutoTuneMaxIterations: number
  sgAutoTuneCurvatureRadiusRatio: number

  // 入り抜きプロファイル正規化
  taperEnabled: boolean
  profileMode: StrokeProfileMode
  bezierPreset: BezierTaperPreset
  taperApplyUnit: 'group' | 'segment'
  taperLengthUnit: 'px' | 'ratio'
  taperInLength: number
  taperInRatio: number
  taperInStartPressure: number
  taperOutLength: number
  taperOutRatio: number
  taperOutEndPressure: number
  plateauStrength: number
  plateauPercentile: number
}

export const DEFAULT_SHARED_PIPELINE_SETTINGS: SharedPipelineSettings = {
  smoothingEnabled: DEFAULT_PIPELINE_PARAMS.smoothing.enabled,
  smoothingSpatialSigma: DEFAULT_PIPELINE_PARAMS.smoothing.spatialSigma,
  smoothingMaxDisplacement: DEFAULT_PIPELINE_PARAMS.smoothing.maxDisplacement,
  smoothingIterations: DEFAULT_PIPELINE_PARAMS.smoothing.iterations,
  smoothingCornerProtectionEnabled: DEFAULT_PIPELINE_PARAMS.smoothing.cornerProtectionEnabled,
  smoothingBlockAcrossBarriers: DEFAULT_PIPELINE_PARAMS.smoothing.blockAcrossBarriers,
  smoothingProtectStartAngleDeg: DEFAULT_PIPELINE_PARAMS.smoothing.protectStartAngleDeg,
  smoothingProtectFullAngleDeg: DEFAULT_PIPELINE_PARAMS.smoothing.protectFullAngleDeg,

  rdpEnabled: true,
  rdpEpsilon: DEFAULT_PIPELINE_PARAMS.rdp.epsilon,
  enableIncrementalCommit: DEFAULT_PIPELINE_PARAMS.incremental.enabled,
  commitWindowLength: DEFAULT_PIPELINE_PARAMS.incremental.commitWindowLength,
  enableCornerCommit: DEFAULT_PIPELINE_PARAMS.incremental.enableCornerCommit,
  enableWindowCommit: DEFAULT_PIPELINE_PARAMS.incremental.enableWindowCommit,

  enableCornerSplit: true,
  cornerDetectionMode: DEFAULT_PIPELINE_PARAMS.split.detectionMode,
  minCornerAngleDeg: DEFAULT_PIPELINE_PARAMS.split.minCornerAngleDeg,
  maxCornerVertexCount: DEFAULT_PIPELINE_PARAMS.split.maxCornerVertexCount,
  minTurnAngleForAccumulationDeg: DEFAULT_PIPELINE_PARAMS.split.minTurnAngleForAccumulationDeg,
  arcFivePointSampleDistance: DEFAULT_PIPELINE_PARAMS.split.arcFivePoint.sampleDistance,
  arcFivePointLocalCentroidRadius: DEFAULT_PIPELINE_PARAMS.split.arcFivePoint.localCentroidRadius,
  arcFivePointMaxLinearDeviationDeg:
    DEFAULT_PIPELINE_PARAMS.split.arcFivePoint.maxLinearDeviationDeg,
  arcFivePointEnableShortScale: DEFAULT_PIPELINE_PARAMS.split.arcFivePoint.enableShortScaleFallback,
  arcFivePointEnableIntersectionFitting:
    DEFAULT_PIPELINE_PARAMS.split.arcFivePoint.enableIntersectionFitting,

  bilateralEnabled: true,
  spatialSigma: DEFAULT_PIPELINE_PARAMS.bilateral.spatialSigma,
  rangeSigma: DEFAULT_PIPELINE_PARAMS.bilateral.rangeSigma,

  interpolateEnabled: true,
  interpolationStepLength: DEFAULT_PIPELINE_PARAMS.interpolate.stepLength,
  maxAnglePerStepDeg: DEFAULT_PIPELINE_PARAMS.interpolate.maxAnglePerStepDeg,
  enableMinSteps: DEFAULT_PIPELINE_PARAMS.interpolate.enableMinSteps,
  curveType: DEFAULT_PIPELINE_PARAMS.interpolate.curveType,
  subdivisionsPerSegment: DEFAULT_PIPELINE_PARAMS.interpolate.subdivisionsPerSegment,
  spacingMode: DEFAULT_PIPELINE_PARAMS.interpolate.spacingMode,
  widthStepRatio: DEFAULT_PIPELINE_PARAMS.interpolate.widthStepRatio,
  minStepLength: DEFAULT_PIPELINE_PARAMS.interpolate.minStepLength,
  sgEnabled: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.enabled,
  sgWindowRadius: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.windowRadius,
  sgPolyOrder: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.polyOrder,
  sgIterations: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.iterations,
  sgMaxDisplacement: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.maxDisplacement,
  sgEnableTurnGuard: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.enableTurnGuard,
  sgFullApplyMaxTurnDeg: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.fullApplyMaxTurnDeg,
  sgSkipMinTurnDeg: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.skipMinTurnDeg,
  sgMinArcLengthWindowRatio:
    DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.minArcLengthWindowRatio,
  sgAutoTuneMode: DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.autoTune.mode,
  sgAutoTuneMaxWindowRadius:
    DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.autoTune.maxWindowRadius,
  sgAutoTuneMaxIterations:
    DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.autoTune.maxIterations,
  sgAutoTuneCurvatureRadiusRatio:
    DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.autoTune.curvatureRadiusRatio,

  taperEnabled: true,
  profileMode: DEFAULT_PIPELINE_PARAMS.taper.profileMode,
  bezierPreset: DEFAULT_PIPELINE_PARAMS.taper.bezierPreset,
  taperApplyUnit: DEFAULT_PIPELINE_PARAMS.taper.taperApplyUnit,
  taperLengthUnit: DEFAULT_PIPELINE_PARAMS.taper.taperLengthUnit,
  taperInLength: DEFAULT_PIPELINE_PARAMS.taper.taperInLength,
  taperInRatio: DEFAULT_PIPELINE_PARAMS.taper.taperInRatio,
  taperInStartPressure: DEFAULT_PIPELINE_PARAMS.taper.taperInStartPressure,
  taperOutLength: DEFAULT_PIPELINE_PARAMS.taper.taperOutLength,
  taperOutRatio: DEFAULT_PIPELINE_PARAMS.taper.taperOutRatio,
  taperOutEndPressure: DEFAULT_PIPELINE_PARAMS.taper.taperOutEndPressure,
  plateauStrength: DEFAULT_PIPELINE_PARAMS.taper.plateauStrength,
  plateauPercentile: DEFAULT_PIPELINE_PARAMS.taper.plateauPercentile,
}

interface LegacyV1Settings extends Partial<SharedPipelineSettings> {
  selectedAlgorithms?: Record<string, string>
}

function migrateLegacyV1Settings(parsed: LegacyV1Settings): SharedPipelineSettings {
  const alg = parsed.selectedAlgorithms
  const { selectedAlgorithms: _dropped, ...rest } = parsed
  return {
    ...DEFAULT_SHARED_PIPELINE_SETTINGS,
    ...rest,
    ...(alg
      ? {
          smoothingEnabled:
            alg['stage-0_5'] !== undefined
              ? alg['stage-0_5'] === 'arc-length-taubin'
              : DEFAULT_SHARED_PIPELINE_SETTINGS.smoothingEnabled,
          rdpEnabled:
            alg['stage-1'] !== undefined
              ? alg['stage-1'] === 'ramer-douglas-peucker'
              : DEFAULT_SHARED_PIPELINE_SETTINGS.rdpEnabled,
          bilateralEnabled:
            alg['stage-2'] !== undefined
              ? alg['stage-2'] === 'bilateral-pressure'
              : DEFAULT_SHARED_PIPELINE_SETTINGS.bilateralEnabled,
          interpolateEnabled:
            alg['stage-3'] !== undefined
              ? alg['stage-3'] === 'catmull-rom'
              : DEFAULT_SHARED_PIPELINE_SETTINGS.interpolateEnabled,
          taperEnabled:
            alg['stage-4'] !== undefined
              ? alg['stage-4'] !== 'off'
              : DEFAULT_SHARED_PIPELINE_SETTINGS.taperEnabled,
        }
      : {}),
  }
}

function loadInitialSettings(): SharedPipelineSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_SHARED_PIPELINE_SETTINGS
  }
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY)
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<SharedPipelineSettings>
      if (parsed && typeof parsed === 'object') {
        return {
          ...DEFAULT_SHARED_PIPELINE_SETTINGS,
          ...parsed,
        }
      }
    }

    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY_V1)
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as LegacyV1Settings
      if (parsedV1 && typeof parsedV1 === 'object') {
        return migrateLegacyV1Settings(parsedV1)
      }
    }

    return DEFAULT_SHARED_PIPELINE_SETTINGS
  } catch {
    return DEFAULT_SHARED_PIPELINE_SETTINGS
  }
}

export interface BuildSharedPipelineOptionsExtras {
  taperEnabled?: boolean
  width?: ApplyWidthOptions
  opacity?: ApplyOpacityOptions
  minAdaptiveStepWorld?: number
}

/**
 * 共有設定および指定ズーム倍率から、統合パイプラインのオプションを生成する共通ビルダー
 */
export function buildSharedStrokePipelineOptions(
  settings: SharedPipelineSettings,
  viewScale: number,
  extras?: BuildSharedPipelineOptionsExtras
): StrokePipelineOptions {
  const minAdaptiveStepWorld = extras?.minAdaptiveStepWorld ?? 0.05
  const sharedArcFivePoint = {
    maxLinearDeviationDeg: settings.arcFivePointMaxLinearDeviationDeg,
    linearToCornerAngleRatio: DEFAULT_PIPELINE_PARAMS.split.arcFivePoint.linearToCornerAngleRatio,
    enableShortScaleFallback: settings.arcFivePointEnableShortScale,
    enableIntersectionFitting: settings.arcFivePointEnableIntersectionFitting,
  }

  return createViewScaledStrokePipelineOptions(
    {
      smoothingSpatialSigma: settings.smoothingSpatialSigma,
      smoothingMaxDisplacement: settings.smoothingMaxDisplacement,
      rdpEpsilon: settings.rdpEpsilon,
      commitWindowLength: settings.commitWindowLength,
      cornerBaseUnitPx: getBaseUnitPx(),
      arcFivePointSampleDistance: settings.arcFivePointSampleDistance,
      arcFivePointLocalCentroidRadius: settings.arcFivePointLocalCentroidRadius,
      bilateralSpatialSigma: settings.spatialSigma,
      interpolationStepLength: settings.interpolationStepLength,
      savitzkyGolayWindowRadius: settings.sgWindowRadius,
      savitzkyGolayMaxDisplacement: settings.sgMaxDisplacement,
      savitzkyGolayAutoTuneMaxWindowRadius: settings.sgAutoTuneMaxWindowRadius,
      savitzkyGolayAutoTuneRealtimeQuantizeStep:
        DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.autoTune.realtimeQuantizeStep,
    },
    {
      smoothing: {
        enabled: settings.smoothingEnabled,
        iterations: settings.smoothingIterations,
        taubinLambda: DEFAULT_PIPELINE_PARAMS.smoothing.taubinLambda,
        taubinMu: DEFAULT_PIPELINE_PARAMS.smoothing.taubinMu,
        cornerProtection: {
          enabled: settings.smoothingCornerProtectionEnabled,
          blockAcrossBarriers: settings.smoothingBlockAcrossBarriers,
          protectStartAngleDeg: settings.smoothingProtectStartAngleDeg,
          protectFullAngleDeg: settings.smoothingProtectFullAngleDeg,
          minCornerAngleDeg: settings.minCornerAngleDeg,
          arcFivePoint: sharedArcFivePoint,
        },
      },
      rdp: {
        enabled: settings.rdpEnabled,
        incremental: {
          enabled: settings.enableIncrementalCommit,
          minCommitStepRatio: DEFAULT_PIPELINE_PARAMS.incremental.minCommitStepRatio,
          enableCornerCommit: settings.enableCornerCommit,
          enableWindowCommit: settings.enableWindowCommit,
        },
      },
      split: {
        enabled: settings.enableCornerSplit,
        detectionMode: settings.cornerDetectionMode,
        minCornerAngleDeg: settings.minCornerAngleDeg,
        maxCornerVertexCount: settings.maxCornerVertexCount,
        minTurnAngleForAccumulationDeg: settings.minTurnAngleForAccumulationDeg,
        arcFivePoint: sharedArcFivePoint,
      },
      bilateral: {
        enabled: settings.bilateralEnabled,
        rangeSigma: settings.rangeSigma,
      },
      interpolate: {
        enabled: settings.interpolateEnabled,
        maxAnglePerStepDeg: settings.maxAnglePerStepDeg,
        enableMinSteps: settings.enableMinSteps,
        curveType: settings.curveType,
        subdivisionsPerSegment: settings.subdivisionsPerSegment,
        spacingMode: settings.spacingMode,
        widthStepRatio: settings.widthStepRatio,
        minStepLength: Math.max(minAdaptiveStepWorld, settings.minStepLength),
        savitzkyGolay: {
          enabled: settings.sgEnabled,
          polyOrder: settings.sgPolyOrder,
          iterations: settings.sgIterations,
          lockEndpoints: true,
          enableTurnGuard: settings.sgEnableTurnGuard,
          fullApplyMaxTurnDeg: settings.sgFullApplyMaxTurnDeg,
          skipMinTurnDeg: settings.sgSkipMinTurnDeg,
          minArcLengthWindowRatio: settings.sgMinArcLengthWindowRatio,
          autoTune: {
            mode: settings.sgAutoTuneMode,
            maxIterations: settings.sgAutoTuneMaxIterations,
            curvatureRadiusRatio: settings.sgAutoTuneCurvatureRadiusRatio,
            curvaturePercentile:
              DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.autoTune.curvaturePercentile,
            maxWindowArcLengthRatio:
              DEFAULT_PIPELINE_PARAMS.interpolate.savitzkyGolay.autoTune.maxWindowArcLengthRatio,
          },
        },
      },
      taper: {
        enabled: extras?.taperEnabled ?? settings.taperEnabled,
        profileMode: settings.profileMode,
        bezierPreset: settings.bezierPreset,
        applyUnit: settings.taperApplyUnit,
        taperLengthUnit: settings.taperLengthUnit,
        taperInLength: settings.taperInLength,
        taperInRatio: settings.taperInRatio,
        taperInStartPressure: settings.taperInStartPressure,
        taperOutLength: settings.taperOutLength,
        taperOutRatio: settings.taperOutRatio,
        taperOutEndPressure: settings.taperOutEndPressure,
        plateauStrength: settings.plateauStrength,
        plateauPercentile: settings.plateauPercentile,
      },
      width: extras?.width,
      opacity: extras?.opacity,
    },
    viewScale
  )
}

interface PipelineSettingsContextValue {
  settings: SharedPipelineSettings
  updateSetting: <K extends keyof SharedPipelineSettings>(
    key: K,
    value: SharedPipelineSettings[K]
  ) => void
  resetSettings: () => void
}

const PipelineSettingsContext = createContext<PipelineSettingsContextValue | null>(null)

export const PipelineSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<SharedPipelineSettings>(loadInitialSettings)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // ignore storage quota errors
    }
  }, [settings])

  const updateSetting = useCallback(
    <K extends keyof SharedPipelineSettings>(key: K, value: SharedPipelineSettings[K]) => {
      setSettings((prev) => ({
        ...prev,
        [key]: value,
      }))
    },
    []
  )

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SHARED_PIPELINE_SETTINGS)
    try {
      window.localStorage.removeItem(STORAGE_KEY)
      window.localStorage.removeItem(LEGACY_STORAGE_KEY_V1)
    } catch {
      // ignore
    }
  }, [])

  const value = useMemo(
    () => ({
      settings,
      updateSetting,
      resetSettings,
    }),
    [settings, updateSetting, resetSettings]
  )

  return (
    <PipelineSettingsContext.Provider value={value}>
      {children}
    </PipelineSettingsContext.Provider>
  )
}

export function usePipelineSettings(): PipelineSettingsContextValue {
  const ctx = useContext(PipelineSettingsContext)
  if (!ctx) {
    throw new Error('usePipelineSettings must be used within PipelineSettingsProvider')
  }
  return ctx
}
