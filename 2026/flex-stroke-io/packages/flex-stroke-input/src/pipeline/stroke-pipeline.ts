import { getDeviceScale } from '../common/scale'
import { computeCumulativeArcLengths } from '../geometry/arc-length'
import { detectCorners } from '../geometry/corner-detector'
import {
  DEFAULT_ARC_FIVE_POINT_SAMPLE_DISTANCE_SCALE,
  DetectedCorner,
  GeometricCornerCluster,
  MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE,
} from '../geometry/types'
import {
  buildCatmullRomArcTable,
  DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH,
  DEFAULT_INTERPOLATION_STEP_LENGTH,
  interpolateCatmullRom,
  resampleCatmullRomArcTableWithArcLengths,
  sampleCatmullRomUniformPressures,
} from '../interpolate/catmull-rom'
import { CatmullRomInterpolationOptions } from '../interpolate/types'
import { filterPressureBilateral } from '../pressure/bilateral-filter'
import { emulateStrokePressure } from '../pressure/pressure-emulator'
import { ramerDouglasPeucker, ramerDouglasPeuckerIndices } from '../simplify/ramer-douglas-peucker'
import {
  DEFAULT_SMOOTHING_CUTOFF_SIGMA_MULTIPLIER,
  DEFAULT_SMOOTHING_SPATIAL_SIGMA,
  smoothStrokePointsWithAnalysis,
} from '../smoothing/arc-length-smoother'
import { StrokeSmoothingOptions } from '../smoothing/types'
import { splitStrokeAtCorners } from '../split/stroke-splitter'
import {
  applyOpacityToStrokeGroup,
  applyWidthToStrokeGroup,
  computeShortStrokeScale,
  createStrokeGroupTaperEvaluator,
  normalizePressurePlateau,
  normalizeStrokeGroupPressurePlateau,
  StrokeGroupTaperEvaluator,
} from '../styling/plateau-normalizer'
import { ApplyWidthOptions, StrokeStyledPoint } from '../styling/types'
import { PointerRawPoint } from '../types'
import {
  DEFAULT_COMMIT_WINDOW_LENGTH,
  DEFAULT_INCREMENTAL_RDP_EPSILON,
  DEFAULT_MIN_COMMIT_STEP_RATIO,
  DEFAULT_MIN_WIDTH_ADAPTIVE_STEP_LENGTH,
  DEFAULT_WIDTH_STEP_RATIO,
  MIN_COMMIT_STEP_DISTANCE_LOWER_BOUND,
  RunStrokePipelineOptions,
  StrokePipelineIncrementalOptions,
  StrokePipelineOptions,
  StrokePipelineResult,
  StrokePipelineState,
} from './types'

const MIN_WIDTH_STEP_RATIO_LOWER_BOUND = 0.01
const MAX_WIDTH_STEP_RATIO_UPPER_BOUND = 2.0
const MIN_WIDTH_ADAPTIVE_STEP_LOWER_BOUND = 0.05
const SMOOTHING_CONTEXT_OVERLAP_MULTIPLIER = 1.5

/**
 * ストロークパイプラインの初期状態オブジェクトを生成する
 */
export function createStrokePipelineState(): StrokePipelineState {
  return {
    rawPoints: [],
    activeStartIndex: 0,
    fixedKeyPoints: [],
    committedCorners: [],
    committedSmoothedPoints: [],
    committedProtectionClusters: [],
  }
}

/**
 * 既存のパイプライン状態オブジェクトを初期状態へリセットする
 */
export function resetStrokePipelineState(state: StrokePipelineState): void {
  state.rawPoints = []
  state.activeStartIndex = 0
  state.fixedKeyPoints = []
  state.committedCorners = []
  state.committedSmoothedPoints = []
  state.committedProtectionClusters = []
}

function buildLocalForcedKeepIndices(
  globalForcedKeepIndices: ReadonlySet<number> | undefined,
  startIndex: number,
  pointCount: number
): ReadonlySet<number> | undefined {
  if (!globalForcedKeepIndices || globalForcedKeepIndices.size === 0) {
    return undefined
  }
  const local = new Set<number>()
  for (const idx of globalForcedKeepIndices) {
    const shifted = idx - startIndex
    if (shifted > 0 && shifted < pointCount - 1) {
      local.add(shifted)
    }
  }
  return local.size > 0 ? local : undefined
}

function syncCommittedSmoothingCache(
  state: StrokePipelineState,
  sourcePoints: readonly PointerRawPoint[],
  nextRawStartIndex: number,
  overrideAnchorAtEnd?: PointerRawPoint,
  activeClusters?: readonly GeometricCornerCluster[]
): void {
  if (!state.committedSmoothedPoints) {
    state.committedSmoothedPoints = []
  }
  for (let i = state.committedSmoothedPoints.length; i <= nextRawStartIndex && i < sourcePoints.length; i++) {
    state.committedSmoothedPoints.push({ ...sourcePoints[i] })
  }
  if (overrideAnchorAtEnd && nextRawStartIndex < state.committedSmoothedPoints.length) {
    state.committedSmoothedPoints[nextRawStartIndex] = { ...overrideAnchorAtEnd }
  }
  if (activeClusters && activeClusters.length > 0) {
    if (!state.committedProtectionClusters) {
      state.committedProtectionClusters = []
    }
    for (const cluster of activeClusters) {
      if (cluster.endIndex <= nextRawStartIndex) {
        const alreadyStored = state.committedProtectionClusters.some(
          (c) => c.peakIndex === cluster.peakIndex && c.startIndex === cluster.startIndex
        )
        if (!alreadyStored) {
          state.committedProtectionClusters.push(cluster)
        }
      }
    }
  }
}

function advanceActiveStart(
  state: StrokePipelineState,
  sourcePoints: readonly PointerRawPoint[],
  prefixKeys: readonly PointerRawPoint[],
  newAnchorPoint: PointerRawPoint,
  nextRawStartIndex: number,
  epsilon: number,
  globalForcedKeepIndices?: ReadonlySet<number>,
  overrideAnchorAtEnd?: PointerRawPoint,
  activeClusters?: readonly GeometricCornerCluster[]
): {
  activeRawPoints: PointerRawPoint[]
  activeIndices: number[]
  activeKeyPoints: PointerRawPoint[]
} {
  if (state.fixedKeyPoints.length === 0) {
    state.fixedKeyPoints = [...prefixKeys, newAnchorPoint]
  } else {
    state.fixedKeyPoints.push(...prefixKeys.slice(1), newAnchorPoint)
  }

  syncCommittedSmoothingCache(
    state,
    sourcePoints,
    nextRawStartIndex,
    overrideAnchorAtEnd,
    activeClusters
  )

  state.activeStartIndex = nextRawStartIndex

  const activeRawPoints = sourcePoints.slice(state.activeStartIndex)
  const localForced = buildLocalForcedKeepIndices(
    globalForcedKeepIndices,
    state.activeStartIndex,
    activeRawPoints.length
  )
  const activeIndices = ramerDouglasPeuckerIndices(activeRawPoints, epsilon, localForced)
  const activeKeyPoints = activeIndices.map((idx) => activeRawPoints[idx])

  return { activeRawPoints, activeIndices, activeKeyPoints }
}

function resolveEffectiveMinCommitStepDistance(
  commitWindowLength: number,
  incOptions?: StrokePipelineIncrementalOptions
): number {
  if (incOptions?.minCommitStepDistance !== undefined) {
    return Math.max(MIN_COMMIT_STEP_DISTANCE_LOWER_BOUND, incOptions.minCommitStepDistance)
  }
  const ratio = incOptions?.minCommitStepRatio ?? DEFAULT_MIN_COMMIT_STEP_RATIO
  return Math.max(MIN_COMMIT_STEP_DISTANCE_LOWER_BOUND, commitWindowLength * ratio)
}

function buildCombinedSimplifiedPoints(
  state: StrokePipelineState,
  activeKeyPoints: readonly PointerRawPoint[]
): PointerRawPoint[] {
  if (state.fixedKeyPoints.length === 0) {
    return [...activeKeyPoints]
  }
  return [...state.fixedKeyPoints, ...activeKeyPoints.slice(1)]
}

/**
 * Stage 1（座標整形・単純化）: 平滑化済み点列に対してインクリメンタル確定または一括 RDP 処理を行い、単純化点列を得る
 */
function executeSimplification(
  state: StrokePipelineState,
  sourcePoints: readonly PointerRawPoint[],
  options: StrokePipelineOptions,
  isFinish: boolean,
  globalForcedKeepIndices?: ReadonlySet<number>,
  smoothingLookaheadRadius = 0,
  protectionClusters?: readonly GeometricCornerCluster[]
): PointerRawPoint[] {
  const rdpEnabled = options.rdp?.enabled ?? true
  if (!rdpEnabled || sourcePoints.length < 2) {
    return [...sourcePoints]
  }

  const epsilon = options.rdp?.epsilon ?? DEFAULT_INCREMENTAL_RDP_EPSILON
  const incOptions = options.rdp?.incremental
  const incEnabled = incOptions?.enabled ?? true

  if (!incEnabled) {
    return ramerDouglasPeucker(sourcePoints, epsilon, globalForcedKeepIndices)
  }

  let activeRawPoints = sourcePoints.slice(state.activeStartIndex)
  let activeIndices = ramerDouglasPeuckerIndices(
    activeRawPoints,
    epsilon,
    buildLocalForcedKeepIndices(globalForcedKeepIndices, state.activeStartIndex, activeRawPoints.length)
  )
  let activeKeyPoints = activeIndices.map((idx) => activeRawPoints[idx])

  // 完了時は残余区間の最終RDPを結合して返す
  if (isFinish) {
    return buildCombinedSimplifiedPoints(state, activeKeyPoints)
  }

  const baseCommitWindowLength = incOptions?.commitWindowLength ?? DEFAULT_COMMIT_WINDOW_LENGTH
  const commitWindowLength = Math.max(baseCommitWindowLength, smoothingLookaheadRadius)
  const effectiveMinStep = resolveEffectiveMinCommitStepDistance(commitWindowLength, incOptions)
  const enableCornerCommit = incOptions?.enableCornerCommit ?? true
  const enableWindowCommit = incOptions?.enableWindowCommit ?? true
  const cornerOptions = options.split
  const deviceScaleOptions = incOptions?.deviceScaleOptions ?? options.split?.deviceScaleOptions
  const pointerType = sourcePoints[0]?.pointerType
  const baseScale = getDeviceScale(pointerType, deviceScaleOptions)

  let shouldCheckAdvance = true
  while (shouldCheckAdvance && activeKeyPoints.length >= 2) {
    shouldCheckAdvance = false
    const activeArcLengths =
      enableWindowCommit || smoothingLookaheadRadius > 0
        ? computeCumulativeArcLengths(activeRawPoints)
        : null
    const totalActiveLength = activeArcLengths ? activeArcLengths[activeArcLengths.length - 1] : 0

    // 第1優先: 角（コーナー）検出による確定・前進
    if (enableCornerCommit && activeKeyPoints.length >= 3) {
      const corners = detectCorners(activeKeyPoints, baseScale, cornerOptions)
      const eligibleCorner = corners.find((c) => {
        if (c.endIndex >= activeKeyPoints.length - 1) {
          return false
        }
        if (smoothingLookaheadRadius > 0 && activeArcLengths) {
          const endLocalRawIdx = activeIndices[c.endIndex]
          if (totalActiveLength - activeArcLengths[endLocalRawIdx] < smoothingLookaheadRadius) {
            return false
          }
        }
        return true
      })

      if (eligibleCorner) {
        if (eligibleCorner.cornerType === 'single-vertex') {
          const cornerKeyIdx = eligibleCorner.startIndex
          const rawGlobalIdx = state.activeStartIndex + activeIndices[cornerKeyIdx]

          state.committedCorners.push(eligibleCorner)
          const nextState = advanceActiveStart(
            state,
            sourcePoints,
            activeKeyPoints.slice(0, cornerKeyIdx),
            activeKeyPoints[cornerKeyIdx],
            rawGlobalIdx,
            epsilon,
            globalForcedKeepIndices,
            undefined,
            protectionClusters
          )
          activeRawPoints = nextState.activeRawPoints
          activeIndices = nextState.activeIndices
          activeKeyPoints = nextState.activeKeyPoints
          shouldCheckAdvance = true
          continue
        } else {
          // 複数頂点角: 推定交点に統合して確定
          const startKeyIdx = eligibleCorner.startIndex
          const endKeyIdx = eligibleCorner.endIndex
          const rawGlobalEndIdx = state.activeStartIndex + activeIndices[endKeyIdx]

          state.committedCorners.push(eligibleCorner)
          if (sourcePoints === state.rawPoints) {
            state.rawPoints[rawGlobalEndIdx] = eligibleCorner.cornerPoint
          }

          const nextState = advanceActiveStart(
            state,
            sourcePoints,
            activeKeyPoints.slice(0, startKeyIdx),
            eligibleCorner.cornerPoint,
            rawGlobalEndIdx,
            epsilon,
            globalForcedKeepIndices,
            eligibleCorner.cornerPoint,
            protectionClusters
          )
          activeRawPoints = nextState.activeRawPoints
          activeIndices = nextState.activeIndices
          activeKeyPoints = nextState.activeKeyPoints
          shouldCheckAdvance = true
          continue
        }
      }
    }

    // 第2優先: 空間的遅延ウィンドウ（アーク長）による確定・前進
    if (enableWindowCommit && activeArcLengths) {
      if (totalActiveLength > commitWindowLength + effectiveMinStep) {
        const thresholdLength = totalActiveLength - commitWindowLength

        // 第1候補: 安定領域内の RDP キーポイントから最も先端側のものを探索
        let candidateKeyIdx = -1
        for (let k = 1; k < activeKeyPoints.length - 1; k++) {
          const distFromStart = activeArcLengths[activeIndices[k]]
          if (distFromStart >= effectiveMinStep && distFromStart <= thresholdLength) {
            candidateKeyIdx = k
          } else if (distFromStart > thresholdLength) {
            break
          }
        }

        if (candidateKeyIdx > 0) {
          const rawGlobalIdx = state.activeStartIndex + activeIndices[candidateKeyIdx]
          const nextState = advanceActiveStart(
            state,
            sourcePoints,
            activeKeyPoints.slice(0, candidateKeyIdx),
            activeKeyPoints[candidateKeyIdx],
            rawGlobalIdx,
            epsilon,
            globalForcedKeepIndices,
            undefined,
            protectionClusters
          )
          activeRawPoints = nextState.activeRawPoints
          activeIndices = nextState.activeIndices
          activeKeyPoints = nextState.activeKeyPoints
          shouldCheckAdvance = true
          continue
        } else {
          // 第2候補: 直線や緩やかな円弧で中間にキーポイントがない場合、生点を仮想アンカーとして前進
          let rawLocalSplitIdx = -1
          for (let r = 1; r < activeRawPoints.length - 1; r++) {
            const distFromStart = activeArcLengths[r]
            if (distFromStart >= effectiveMinStep && distFromStart <= thresholdLength) {
              rawLocalSplitIdx = r
            } else if (distFromStart > thresholdLength) {
              break
            }
          }

          if (rawLocalSplitIdx > 0) {
            const rawGlobalIdx = state.activeStartIndex + rawLocalSplitIdx
            const prefixRawPoints = activeRawPoints.slice(0, rawLocalSplitIdx + 1)
            const prefixSimplified = ramerDouglasPeucker(
              prefixRawPoints,
              epsilon,
              buildLocalForcedKeepIndices(
                globalForcedKeepIndices,
                state.activeStartIndex,
                prefixRawPoints.length
              )
            )
            const prefixKeys = prefixSimplified.slice(0, -1)
            const anchorPoint = activeRawPoints[rawLocalSplitIdx]

            const nextState = advanceActiveStart(
              state,
              sourcePoints,
              prefixKeys,
              anchorPoint,
              rawGlobalIdx,
              epsilon,
              globalForcedKeepIndices,
              undefined,
              protectionClusters
            )
            activeRawPoints = nextState.activeRawPoints
            activeIndices = nextState.activeIndices
            activeKeyPoints = nextState.activeKeyPoints
            shouldCheckAdvance = true
            continue
          }
        }
      }
    }
  }

  return buildCombinedSimplifiedPoints(state, activeKeyPoints)
}

/**
 * Stage 2 〜 Stage 5（ストローク分割・属性値平滑化・曲線生成・スタイル確定）の共通実行
 */
function executeSplitThroughStylingStages(
  emulatedPoints: PointerRawPoint[],
  smoothedPoints: PointerRawPoint[],
  cornerProtectionClusters: GeometricCornerCluster[],
  simplifiedPoints: PointerRawPoint[],
  state: StrokePipelineState,
  options: StrokePipelineOptions
): StrokePipelineResult {
  const lastAnchorPoint =
    state.fixedKeyPoints.length > 0
      ? state.fixedKeyPoints[state.fixedKeyPoints.length - 1]
      : null

  if (simplifiedPoints.length === 0) {
    return {
      emulatedPoints,
      smoothedPoints,
      cornerProtectionClusters,
      simplifiedPoints,
      splitStrokes: [],
      strokes: [],
      corners: [],
      lastAnchorPoint,
      activeStartIndex: state.activeStartIndex,
    }
  }

  // Stage 2: ストローク分割
  const splitEnabled = options.split?.enabled ?? true
  let splitStrokes: PointerRawPoint[][]
  let corners: DetectedCorner[]

  if (splitEnabled && simplifiedPoints.length >= 3) {
    const splitRes = splitStrokeAtCorners(simplifiedPoints, options.split)
    splitStrokes = splitRes.strokes
    corners = splitRes.corners
  } else {
    splitStrokes = [simplifiedPoints]
    corners = []
  }

  // Stage 3: 属性値平滑化（バイラテラル筆圧平滑化）
  const bilateralEnabled = options.bilateral?.enabled ?? true
  const interpolateEnabled = options.interpolate?.enabled ?? true
  const taperEnabled = options.taper?.enabled ?? true
  const applyUnit = options.taper?.applyUnit ?? 'group'
  const spacingMode = options.interpolate?.spacingMode ?? 'fixed'

  const bilateralStrokes = splitStrokes.map((seg) =>
    bilateralEnabled ? filterPressureBilateral(seg, options.bilateral) : [...seg]
  )

  let taperedStrokes: StrokeStyledPoint[][]
  let groupShortStrokeScaleOverride: number | undefined

  if (interpolateEnabled && spacingMode === 'width-adaptive') {
    const rawWidthStepRatio = options.interpolate?.widthStepRatio ?? DEFAULT_WIDTH_STEP_RATIO
    const widthStepRatio = Math.max(
      MIN_WIDTH_STEP_RATIO_LOWER_BOUND,
      Math.min(MAX_WIDTH_STEP_RATIO_UPPER_BOUND, rawWidthStepRatio)
    )
    const minStepLength = Math.max(
      MIN_WIDTH_ADAPTIVE_STEP_LOWER_BOUND,
      options.interpolate?.minStepLength ?? DEFAULT_MIN_WIDTH_ADAPTIVE_STEP_LENGTH
    )
    const effectiveWidthOptions: ApplyWidthOptions = options.width ?? {
      enabled: true,
      baseLineWidth: options.interpolate?.stepLength ?? DEFAULT_INTERPOLATION_STEP_LENGTH,
      useProfileFactor: false,
    }
    const effectiveTaperOptions = taperEnabled ? options.taper : { enabled: false }
    const defaultSubdivLength = Math.max(
      minStepLength,
      Math.min(effectiveWidthOptions.baseLineWidth * widthStepRatio, DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH)
    )
    const arcTableOptions: CatmullRomInterpolationOptions = {
      ...options.interpolate,
      subdivisionMode: 'adaptive',
      maxSubdivisionLength: options.interpolate?.maxSubdivisionLength ?? defaultSubdivLength,
    }

    // Stage 4（前段）: グループ全体の総弧長とセグメント開始オフセットを確定するため、先に適応弧長テーブルを構築
    const arcTables = bilateralStrokes.map((seg) => buildCatmullRomArcTable(seg, arcTableOptions))
    const segOffsets: number[] = new Array(arcTables.length)
    let totalGroupLength = 0
    for (let k = 0; k < arcTables.length; k++) {
      segOffsets[k] = totalGroupLength
      totalGroupLength += arcTables[k].totalArcLength
    }

    const groupShortStrokeScale = computeShortStrokeScale(totalGroupLength, effectiveWidthOptions)
    groupShortStrokeScaleOverride = groupShortStrokeScale
    const pressureSampleSpacing = Math.max(minStepLength, DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH)

    // Stage 4（評価器構築）: 動的サンプリング前の均等弧長サンプルから代表筆圧と太さ評価コンテキストを確定
    let segmentEvaluators: StrokeGroupTaperEvaluator[]
    let evalOffsets: number[]

    if (applyUnit === 'group') {
      const groupPressures: number[] = []
      for (const arcTable of arcTables) {
        groupPressures.push(...sampleCatmullRomUniformPressures(arcTable, pressureSampleSpacing))
      }
      const groupEvaluator = createStrokeGroupTaperEvaluator(
        totalGroupLength,
        groupPressures,
        effectiveTaperOptions,
        effectiveWidthOptions,
        groupShortStrokeScale
      )
      segmentEvaluators = arcTables.map(() => groupEvaluator)
      evalOffsets = segOffsets
    } else {
      segmentEvaluators = arcTables.map((arcTable) =>
        createStrokeGroupTaperEvaluator(
          arcTable.totalArcLength,
          sampleCatmullRomUniformPressures(arcTable, pressureSampleSpacing),
          effectiveTaperOptions,
          effectiveWidthOptions,
          groupShortStrokeScale
        )
      )
      evalOffsets = arcTables.map(() => 0)
    }

    // Stage 4（再配分・入り抜き適用）: 累積位相 Φ(s) ＋等位相再配分でスタンプ点を生成し、同一コンテキストで最終筆圧を確定
    const referenceAdaptiveStep = Math.max(
      minStepLength,
      effectiveWidthOptions.baseLineWidth * widthStepRatio
    )
    taperedStrokes = arcTables.map((arcTable, k) => {
      const evaluator = segmentEvaluators[k]
      const offset = evalOffsets[k]
      const resampled = resampleCatmullRomArcTableWithArcLengths(arcTable, {
        ...arcTableOptions,
        stepLength: referenceAdaptiveStep,
        stepLengthResolver: ({ point, segmentArcLength }) =>
          Math.max(
            minStepLength,
            evaluator.evaluateLineWidth(offset + segmentArcLength, point.pressure) * widthStepRatio
          ),
      })

      if (!taperEnabled || !evaluator.applied) {
        return resampled.points
      }
      return resampled.points.map((pt, idx) => ({
        ...pt,
        pressure: evaluator.evaluatePressure(offset + resampled.arcLengths[idx], pt.pressure),
      }))
    })
  } else {
    // Stage 4: 曲線補間・入り抜きプロファイル正規化
    const interpolatedStrokes = bilateralStrokes.map((seg) =>
      interpolateEnabled ? interpolateCatmullRom(seg, options.interpolate) : seg
    )

    if (taperEnabled) {
      if (applyUnit === 'group') {
        taperedStrokes = normalizeStrokeGroupPressurePlateau(interpolatedStrokes, options.taper).strokes
      } else {
        taperedStrokes = interpolatedStrokes.map(
          (seg) => normalizePressurePlateau(seg, options.taper).points
        )
      }
    } else {
      taperedStrokes = interpolatedStrokes
    }
  }

  // Stage 5: スタイル確定（太さ・不透明度反映）
  let styledStrokes = taperedStrokes
  if (options.width) {
    styledStrokes = applyWidthToStrokeGroup(styledStrokes, options.width, groupShortStrokeScaleOverride)
  }
  if (options.opacity) {
    styledStrokes = applyOpacityToStrokeGroup(styledStrokes, options.opacity)
  }

  return {
    emulatedPoints,
    smoothedPoints,
    cornerProtectionClusters,
    simplifiedPoints,
    splitStrokes,
    strokes: styledStrokes,
    corners,
    lastAnchorPoint,
    activeStartIndex: state.activeStartIndex,
  }
}

function resolveEmulatedPoints(
  rawPoints: readonly PointerRawPoint[],
  options: StrokePipelineOptions
): PointerRawPoint[] {
  const emulation = options.emulation
  if (emulation && emulation.enabled !== false && emulation.pattern !== 'raw') {
    return emulateStrokePressure(rawPoints, emulation)
  }
  return rawPoints as PointerRawPoint[]
}

function buildEffectiveSmoothingOptions(options: StrokePipelineOptions): StrokeSmoothingOptions {
  const smoothing = options.smoothing ?? {}
  const cornerProtection = smoothing.cornerProtection ?? {}
  return {
    ...smoothing,
    deviceScaleOptions: smoothing.deviceScaleOptions ?? options.split?.deviceScaleOptions,
    cornerProtection: {
      ...cornerProtection,
      minCornerAngleDeg: cornerProtection.minCornerAngleDeg ?? options.split?.minCornerAngleDeg,
      arcFivePoint: cornerProtection.arcFivePoint ?? options.split?.arcFivePoint,
    },
  }
}

function findContextSliceStartIndex(
  points: readonly PointerRawPoint[],
  anchorIndex: number,
  contextDistance: number
): number {
  let acc = 0
  for (let i = anchorIndex; i > 0; i--) {
    acc += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    if (acc >= contextDistance) {
      return i - 1
    }
  }
  return 0
}

function resolveSmoothedPoints(
  state: StrokePipelineState,
  emulatedPoints: PointerRawPoint[],
  options: StrokePipelineOptions
): {
  smoothedPoints: PointerRawPoint[]
  cornerProtectionClusters: GeometricCornerCluster[]
  forcedKeepIndices?: ReadonlySet<number>
  lookaheadRadius: number
} {
  if (!options.smoothing?.enabled || emulatedPoints.length === 0) {
    return {
      smoothedPoints: emulatedPoints.map((p) => ({ ...p })),
      cornerProtectionClusters: [],
      lookaheadRadius: 0,
    }
  }

  const effectiveOptions = buildEffectiveSmoothingOptions(options)
  const spatialSigma = Math.max(0.2, effectiveOptions.spatialSigma ?? DEFAULT_SMOOTHING_SPATIAL_SIGMA)
  const cutoffMultiplier = Math.max(
    1.0,
    effectiveOptions.cutoffSigmaMultiplier ?? DEFAULT_SMOOTHING_CUTOFF_SIGMA_MULTIPLIER
  )
  const smoothMaxDist = spatialSigma * cutoffMultiplier
  const pointerType = emulatedPoints[0]?.pointerType
  const baseScale = getDeviceScale(pointerType, effectiveOptions.deviceScaleOptions)
  const arcOpts = effectiveOptions.cornerProtection?.arcFivePoint
  const sampleDistance = Math.max(
    MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE,
    arcOpts?.sampleDistance ??
      baseScale * (arcOpts?.sampleDistanceScale ?? DEFAULT_ARC_FIVE_POINT_SAMPLE_DISTANCE_SCALE)
  )
  const lookaheadRadius = Math.max(smoothMaxDist, 2 * sampleDistance)

  const committedPrefix = state.committedSmoothedPoints
  const hasCommittedCache =
    state.activeStartIndex > 0 &&
    committedPrefix !== undefined &&
    committedPrefix.length > state.activeStartIndex

  if (!hasCommittedCache) {
    const res = smoothStrokePointsWithAnalysis(emulatedPoints, effectiveOptions)
    const forced = new Set<number>()
    for (const c of res.splitClusters) {
      forced.add(c.peakIndex)
    }
    return {
      smoothedPoints: res.points,
      cornerProtectionClusters: res.protectionClusters,
      forcedKeepIndices: forced.size > 0 ? forced : undefined,
      lookaheadRadius,
    }
  }

  const sliceStart = findContextSliceStartIndex(
    emulatedPoints,
    state.activeStartIndex,
    lookaheadRadius * SMOOTHING_CONTEXT_OVERLAP_MULTIPLIER
  )
  const localAnchorIndex = state.activeStartIndex - sliceStart
  const sliceInput: PointerRawPoint[] = new Array(emulatedPoints.length - sliceStart)
  const lockedIndices = new Set<number>(effectiveOptions.lockedIndices)

  for (let i = sliceStart; i < emulatedPoints.length; i++) {
    const localIdx = i - sliceStart
    if (i <= state.activeStartIndex) {
      sliceInput[localIdx] = committedPrefix[i]
      lockedIndices.add(localIdx)
    } else {
      sliceInput[localIdx] = emulatedPoints[i]
    }
  }

  const sliceRes = smoothStrokePointsWithAnalysis(sliceInput, {
    ...effectiveOptions,
    lockedIndices,
  })

  const smoothedPoints: PointerRawPoint[] = new Array(emulatedPoints.length)
  for (let i = 0; i <= state.activeStartIndex; i++) {
    smoothedPoints[i] = { ...committedPrefix[i] }
  }
  for (let i = localAnchorIndex + 1; i < sliceRes.points.length; i++) {
    smoothedPoints[sliceStart + i] = sliceRes.points[i]
  }

  const forced = new Set<number>()
  for (const c of sliceRes.splitClusters) {
    const globalPeak = sliceStart + c.peakIndex
    if (globalPeak > state.activeStartIndex) {
      forced.add(globalPeak)
    }
  }

  const mergedClusters: GeometricCornerCluster[] = [
    ...(state.committedProtectionClusters ?? []),
  ]
  for (const c of sliceRes.protectionClusters) {
    const shifted: GeometricCornerCluster = {
      ...c,
      startIndex: sliceStart + c.startIndex,
      endIndex: sliceStart + c.endIndex,
      peakIndex: sliceStart + c.peakIndex,
    }
    if (shifted.endIndex > state.activeStartIndex) {
      const duplicate = mergedClusters.some(
        (prev) => prev.peakIndex === shifted.peakIndex && prev.startIndex === shifted.startIndex
      )
      if (!duplicate) {
        mergedClusters.push(shifted)
      }
    }
  }

  return {
    smoothedPoints,
    cornerProtectionClusters: mergedClusters,
    forcedKeepIndices: forced.size > 0 ? forced : undefined,
    lookaheadRadius,
  }
}

/**
 * リアルタイム入力用: 新しいポインタ点群を状態に追記し、全ステージのパイプライン処理を実行する
 */
export function pushStrokePipeline(
  state: StrokePipelineState,
  newPoints: readonly PointerRawPoint[],
  options: StrokePipelineOptions = {}
): StrokePipelineResult {
  for (let i = 0; i < newPoints.length; i++) {
    state.rawPoints.push(newPoints[i])
  }

  const emulatedPoints = resolveEmulatedPoints(state.rawPoints, options)
  const { smoothedPoints, cornerProtectionClusters, forcedKeepIndices, lookaheadRadius } =
    resolveSmoothedPoints(state, emulatedPoints, options)
  const simplifiedPoints = executeSimplification(
    state,
    smoothedPoints,
    options,
    false,
    forcedKeepIndices,
    lookaheadRadius,
    cornerProtectionClusters
  )

  return executeSplitThroughStylingStages(
    emulatedPoints,
    smoothedPoints,
    cornerProtectionClusters,
    simplifiedPoints,
    state,
    options
  )
}

/**
 * リアルタイム入力完了用: 残余区間の最終処理を実行し、全ステージの結果を返却して状態をリセットする
 */
export function finishStrokePipeline(
  state: StrokePipelineState,
  options: StrokePipelineOptions = {}
): StrokePipelineResult {
  const emulatedPoints = resolveEmulatedPoints(state.rawPoints, options)
  const { smoothedPoints, cornerProtectionClusters, forcedKeepIndices, lookaheadRadius } =
    resolveSmoothedPoints(state, emulatedPoints, options)
  const simplifiedPoints = executeSimplification(
    state,
    smoothedPoints,
    options,
    true,
    forcedKeepIndices,
    lookaheadRadius,
    cornerProtectionClusters
  )
  const result = executeSplitThroughStylingStages(
    emulatedPoints,
    smoothedPoints,
    cornerProtectionClusters,
    simplifiedPoints,
    state,
    options
  )

  resetStrokePipelineState(state)
  return result
}

/**
 * バッチ・静的実行用: 既存の点列全体に対して一括（または逐次再現）で全ステージパイプラインを実行する
 */
export function runStrokePipeline(
  rawPoints: readonly PointerRawPoint[],
  options: RunStrokePipelineOptions = {}
): StrokePipelineResult {
  const state = createStrokePipelineState()

  if (options.simulateIncremental && (options.rdp?.incremental?.enabled ?? true)) {
    const emulatedPoints = resolveEmulatedPoints(rawPoints, options)
    // エミュレーションは一度だけ適用済みのものを用い、1点ずつ逐次入力してインクリメンタル挙動を再現
    const stepOptions: StrokePipelineOptions = {
      ...options,
      emulation: undefined,
    }
    for (let i = 0; i < emulatedPoints.length; i++) {
      pushStrokePipeline(state, [emulatedPoints[i]], stepOptions)
    }
    return finishStrokePipeline(state, stepOptions)
  }

  // 一括処理（ただし simulateIncremental が false の場合は一括 RDP として実行）
  const batchOptions: StrokePipelineOptions = {
    ...options,
    rdp: {
      ...options.rdp,
      incremental: {
        ...options.rdp?.incremental,
        enabled: false,
      },
    },
  }

  pushStrokePipeline(state, rawPoints, batchOptions)
  return finishStrokePipeline(state, batchOptions)
}
