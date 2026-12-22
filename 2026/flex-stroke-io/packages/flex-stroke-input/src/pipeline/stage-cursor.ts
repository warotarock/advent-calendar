import { updateCumulativeArcLengths } from '../geometry/arc-length'
import { DetectedCorner, GeometricCornerCluster } from '../geometry/types'
import {
  CatmullRomArcTable,
  CatmullRomResampleCursorState,
  CatmullRomSavitzkyGolayState,
  createCatmullRomResampleCursorState,
  createCatmullRomSavitzkyGolayState,
  DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH,
  DEFAULT_INTERPOLATION_STEP_LENGTH,
  interpolateCatmullRom,
  resampleCatmullRomArcTableWithArcLengths,
  resetCatmullRomResampleCursorState,
  resetCatmullRomSavitzkyGolayState,
  sampleCatmullRomUniformPressures,
  updateCatmullRomArcTable,
  updateCatmullRomWithSavitzkyGolay,
  updateResampleCatmullRomStandard,
} from '../interpolate/catmull-rom'
import {
  CatmullRomInterpolationOptions,
  SavitzkyGolaySegmentMetrics,
} from '../interpolate/types'
import {
  resolveBilateralMaxDistance,
  updatePressureBilateral,
} from '../pressure/bilateral-filter'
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
  DEFAULT_MIN_WIDTH_ADAPTIVE_STEP_LENGTH,
  DEFAULT_WIDTH_STEP_RATIO,
  StrokePipelineOptions,
  StrokePipelineResult,
  StrokePipelineState,
} from './types'

const MIN_WIDTH_STEP_RATIO_LOWER_BOUND = 0.01
const MAX_WIDTH_STEP_RATIO_UPPER_BOUND = 2.0
const MIN_WIDTH_ADAPTIVE_STEP_LOWER_BOUND = 0.05
const STABLE_CORNER_PROMOTION_KEY_MARGIN = 2

/**
 * 現在進行中の単一セグメントに対する Stage 3〜Stage 4 の確定インデックス（カーソル）状態
 */
export interface ActiveSegmentCursor {
  arcLengths: number[]
  bilateralPoints: PointerRawPoint[]
  bilateralCursor: number
  baseArcTable: CatmullRomArcTable | null
  sgState: CatmullRomSavitzkyGolayState
  resampleCursor: CatmullRomResampleCursorState
}

/**
 * パイプライン全体の Stage 2〜Stage 4 増分進行カーソル状態
 */
export interface StrokePipelineStageCursor {
  optionsSignature: string
  committedClusterKeys: Set<string>
  completedSplitStrokes: PointerRawPoint[][]
  completedCorners: DetectedCorner[]
  completedStage4Points: PointerRawPoint[][]
  completedStage4ArcTables: CatmullRomArcTable[]
  completedSgMetrics: SavitzkyGolaySegmentMetrics[]
  splitKeyCursor: number
  splitStartPointOverride?: PointerRawPoint
  activeSegment: ActiveSegmentCursor
}

interface ResolvedWidthAdaptiveOptions {
  widthStepRatio: number
  minStepLength: number
  effectiveWidthOptions: ApplyWidthOptions
  effectiveTaperOptions: StrokePipelineOptions['taper']
  arcTableOptions: CatmullRomInterpolationOptions
}

function createActiveSegmentCursor(): ActiveSegmentCursor {
  return {
    arcLengths: [],
    bilateralPoints: [],
    bilateralCursor: 0,
    baseArcTable: null,
    sgState: createCatmullRomSavitzkyGolayState(),
    resampleCursor: createCatmullRomResampleCursorState(),
  }
}

function resetActiveSegmentCursor(cursor: ActiveSegmentCursor): void {
  cursor.arcLengths.length = 0
  cursor.bilateralPoints.length = 0
  cursor.bilateralCursor = 0
  cursor.baseArcTable = null
  resetCatmullRomSavitzkyGolayState(cursor.sgState)
  resetCatmullRomResampleCursorState(cursor.resampleCursor)
}

export function buildClusterKey(cluster: GeometricCornerCluster): string {
  return `${cluster.startIndex}:${cluster.peakIndex}:${cluster.endIndex}`
}

function buildStageOptionsSignature(options: StrokePipelineOptions): string {
  return JSON.stringify({
    split: options.split ?? null,
    bilateral: options.bilateral ?? null,
    interpolate: options.interpolate ?? null,
  })
}

export function getOrCreateStageCursor(
  state: StrokePipelineState,
  options: StrokePipelineOptions
): StrokePipelineStageCursor {
  const sig = buildStageOptionsSignature(options)
  const existing = state.stageCursor as StrokePipelineStageCursor | undefined
  if (existing && existing.optionsSignature === sig) {
    return existing
  }

  const clusterKeys = new Set<string>()
  if (state.committedProtectionClusters) {
    for (const c of state.committedProtectionClusters) {
      clusterKeys.add(buildClusterKey(c))
    }
  }

  const created: StrokePipelineStageCursor = {
    optionsSignature: sig,
    committedClusterKeys: clusterKeys,
    completedSplitStrokes: [],
    completedCorners: [],
    completedStage4Points: [],
    completedStage4ArcTables: [],
    completedSgMetrics: [],
    splitKeyCursor: 0,
    splitStartPointOverride: undefined,
    activeSegment: createActiveSegmentCursor(),
  }
  state.stageCursor = created
  return created
}

export function resetStageCursorProgress(cursor: StrokePipelineStageCursor): void {
  cursor.completedSplitStrokes.length = 0
  cursor.completedCorners.length = 0
  cursor.completedStage4Points.length = 0
  cursor.completedStage4ArcTables.length = 0
  cursor.completedSgMetrics.length = 0
  cursor.splitKeyCursor = 0
  cursor.splitStartPointOverride = undefined
  resetActiveSegmentCursor(cursor.activeSegment)
}

export function findContextSliceStartIndex(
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

function resolveWidthAdaptiveOptions(options: StrokePipelineOptions): ResolvedWidthAdaptiveOptions {
  const taperEnabled = options.taper?.enabled ?? true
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
    Math.min(
      effectiveWidthOptions.baseLineWidth * widthStepRatio,
      DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH
    )
  )
  const arcTableOptions: CatmullRomInterpolationOptions = {
    ...options.interpolate,
    subdivisionMode: 'adaptive',
    maxSubdivisionLength: options.interpolate?.maxSubdivisionLength ?? defaultSubdivLength,
  }
  return {
    widthStepRatio,
    minStepLength,
    effectiveWidthOptions,
    effectiveTaperOptions,
    arcTableOptions,
  }
}

function executeWidthAdaptiveFromArcTables(
  arcTables: readonly CatmullRomArcTable[],
  setup: ResolvedWidthAdaptiveOptions,
  options: StrokePipelineOptions
): {
  taperedStrokes: StrokeStyledPoint[][]
  groupShortStrokeScale: number
} {
  const taperEnabled = options.taper?.enabled ?? true
  const applyUnit = options.taper?.applyUnit ?? 'group'
  const {
    widthStepRatio,
    minStepLength,
    effectiveWidthOptions,
    effectiveTaperOptions,
    arcTableOptions,
  } = setup

  const segOffsets: number[] = new Array(arcTables.length)
  let totalGroupLength = 0
  for (let k = 0; k < arcTables.length; k++) {
    segOffsets[k] = totalGroupLength
    totalGroupLength += arcTables[k].totalArcLength
  }

  const groupShortStrokeScale = computeShortStrokeScale(totalGroupLength, effectiveWidthOptions)
  const pressureSampleSpacing = Math.max(minStepLength, DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH)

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

  const referenceAdaptiveStep = Math.max(
    minStepLength,
    effectiveWidthOptions.baseLineWidth * widthStepRatio
  )
  const taperedStrokes = arcTables.map((arcTable, k) => {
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

  return { taperedStrokes, groupShortStrokeScale }
}

function applyTaperToSegments(
  interpolatedStrokes: PointerRawPoint[][],
  options: StrokePipelineOptions
): StrokeStyledPoint[][] {
  const taperEnabled = options.taper?.enabled ?? true
  if (!taperEnabled) {
    return interpolatedStrokes
  }
  const applyUnit = options.taper?.applyUnit ?? 'group'
  if (applyUnit === 'group') {
    return normalizeStrokeGroupPressurePlateau(interpolatedStrokes, options.taper).strokes
  }
  return interpolatedStrokes.map((seg) => normalizePressurePlateau(seg, options.taper).points)
}

function applyFinalStrokeStyles(
  taperedStrokes: StrokeStyledPoint[][],
  options: StrokePipelineOptions,
  groupShortStrokeScaleOverride?: number
): StrokeStyledPoint[][] {
  let styledStrokes = taperedStrokes
  if (options.width) {
    styledStrokes = applyWidthToStrokeGroup(
      styledStrokes,
      options.width,
      groupShortStrokeScaleOverride
    )
  }
  if (options.opacity) {
    styledStrokes = applyOpacityToStrokeGroup(styledStrokes, options.opacity)
  }
  return styledStrokes
}

/**
 * 単一セグメントに対して Stage 3（バイラテラル）〜 Stage 4（弧長テーブル・SG・リサンプリング）を
 * 確定インデックス（stableKeyCount）から増分実行する共通関数。
 * stableKeyCount = 0 かつ新規カーソルの場合は一括バッチ実行と完全に同一の動作となる。
 */
function advanceSegmentStage3And4(
  segCursor: ActiveSegmentCursor,
  segmentPoints: readonly PointerRawPoint[],
  stableKeyCount: number,
  options: StrokePipelineOptions,
  widthAdaptiveSetup: ResolvedWidthAdaptiveOptions | null,
  isFinish: boolean
): {
  arcTable?: CatmullRomArcTable
  interpolatedPoints?: PointerRawPoint[]
  sgMetrics?: SavitzkyGolaySegmentMetrics
} {
  const count = segmentPoints.length
  const bilateralEnabled = options.bilateral?.enabled ?? true
  const interpolateEnabled = options.interpolate?.enabled ?? true

  if (segCursor.bilateralCursor > stableKeyCount || segCursor.bilateralCursor > count) {
    resetActiveSegmentCursor(segCursor)
  }

  const prevBilateralCursor = segCursor.bilateralCursor
  updateCumulativeArcLengths(segmentPoints, segCursor.arcLengths, prevBilateralCursor)

  if (bilateralEnabled && count > 1) {
    updatePressureBilateral(
      segmentPoints,
      segCursor.arcLengths,
      segCursor.bilateralPoints,
      prevBilateralCursor,
      options.bilateral
    )
    const bilateralMaxDist = resolveBilateralMaxDistance(options.bilateral)
    const maxAllowedCursor = Math.min(stableKeyCount, count - 1)
    const stableKeyArc =
      stableKeyCount > 0 ? segCursor.arcLengths[Math.min(stableKeyCount - 1, count - 1)] : 0
    let nextCursor = prevBilateralCursor
    while (
      nextCursor < maxAllowedCursor &&
      stableKeyArc - segCursor.arcLengths[nextCursor] > bilateralMaxDist
    ) {
      nextCursor++
    }
    segCursor.bilateralCursor = nextCursor
  } else {
    segCursor.bilateralPoints.length = count
    for (let i = prevBilateralCursor; i < count; i++) {
      segCursor.bilateralPoints[i] = { ...segmentPoints[i] }
    }
    segCursor.bilateralCursor = Math.min(stableKeyCount, Math.max(0, count - 1))
  }

  const bilateralPoints = segCursor.bilateralPoints

  if (!interpolateEnabled) {
    return { interpolatedPoints: [...bilateralPoints] }
  }

  if (widthAdaptiveSetup) {
    const arcTableOpts = widthAdaptiveSetup.arcTableOptions
    const baseUpdated = updateCatmullRomArcTable(
      segCursor.baseArcTable,
      bilateralPoints,
      prevBilateralCursor,
      arcTableOpts
    )
    segCursor.baseArcTable = baseUpdated.arcTable

    const sgUpdated = updateCatmullRomWithSavitzkyGolay(
      segCursor.sgState,
      baseUpdated.arcTable,
      baseUpdated.stableArcLength,
      options.interpolate?.savitzkyGolay,
      arcTableOpts,
      isFinish
    )
    return {
      arcTable: sgUpdated.arcTable,
      sgMetrics: sgUpdated.metrics,
    }
  }

  // 'fixed' モード: 2点直線高速パス対象の場合は interpolateCatmullRom と同じ経路を使用
  const interpOpts = options.interpolate
  const hasBoundaryControl = Boolean(interpOpts?.leadInPoint || interpOpts?.leadOutPoint)
  const useTwoPointFastPath =
    count <= 2 &&
    !hasBoundaryControl &&
    !interpOpts?.stepLengthResolver &&
    (interpOpts?.subdivisionMode ?? 'fixed') === 'fixed' &&
    !interpOpts?.savitzkyGolay?.enabled

  if (useTwoPointFastPath) {
    resetCatmullRomResampleCursorState(segCursor.resampleCursor)
    return { interpolatedPoints: interpolateCatmullRom(bilateralPoints, interpOpts) }
  }

  const baseUpdated = updateCatmullRomArcTable(
    segCursor.baseArcTable,
    bilateralPoints,
    prevBilateralCursor,
    interpOpts
  )
  segCursor.baseArcTable = baseUpdated.arcTable

  const sgUpdated = updateCatmullRomWithSavitzkyGolay(
    segCursor.sgState,
    baseUpdated.arcTable,
    baseUpdated.stableArcLength,
    interpOpts?.savitzkyGolay,
    interpOpts,
    isFinish
  )

  if (sgUpdated.parametersChanged) {
    resetCatmullRomResampleCursorState(segCursor.resampleCursor)
  }

  const targetArcTable = sgUpdated.arcTable
  const targetStableSegCount = sgUpdated.applied
    ? sgUpdated.stableSegmentCount
    : baseUpdated.stableSegmentCount

  const interpolatedPoints = updateResampleCatmullRomStandard(
    segCursor.resampleCursor,
    targetArcTable,
    targetStableSegCount,
    interpOpts
  )
  return {
    interpolatedPoints,
    sgMetrics: sgUpdated.metrics,
  }
}

/**
 * Stage 1 の単純化キーポイント列を受け取り、確定済みキーポイント数（fixedKeyCount）に基づく
 * カーソル位置から Stage 2〜Stage 5 を実行する単一エントリーポイント。
 * push（増分）・finish（完了）・batch（fixedKeyCount = 0）のすべてを同一経路で処理する。
 */
export function executeStagesFromSimplifiedPoints(
  smoothedPoints: PointerRawPoint[],
  cornerProtectionClusters: GeometricCornerCluster[],
  simplifiedPoints: PointerRawPoint[],
  state: StrokePipelineState,
  options: StrokePipelineOptions,
  useIncrementalCursor: boolean,
  isFinish = true
): StrokePipelineResult {
  const lastAnchorPoint =
    state.fixedKeyPoints.length > 0
      ? state.fixedKeyPoints[state.fixedKeyPoints.length - 1]
      : null

  if (simplifiedPoints.length === 0) {
    return {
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

  const cursor = getOrCreateStageCursor(state, options)
  if (!useIncrementalCursor) {
    resetStageCursorProgress(cursor)
  }

  const fixedKeyCount = useIncrementalCursor ? state.fixedKeyPoints.length : 0
  if (
    cursor.splitKeyCursor > 0 &&
    (cursor.splitKeyCursor >= simplifiedPoints.length || cursor.splitKeyCursor >= fixedKeyCount)
  ) {
    resetStageCursorProgress(cursor)
  }

  const splitEnabled = options.split?.enabled ?? true
  const interpolateEnabled = options.interpolate?.enabled ?? true
  const spacingMode = options.interpolate?.spacingMode ?? 'fixed'
  const widthAdaptiveSetup =
    interpolateEnabled && spacingMode === 'width-adaptive'
      ? resolveWidthAdaptiveOptions(options)
      : null

  // Stage 2: splitKeyCursor 以降の未確定キーポイントのみ角検出・分割
  const tailKeys =
    cursor.splitKeyCursor > 0
      ? simplifiedPoints.slice(cursor.splitKeyCursor)
      : simplifiedPoints
  if (cursor.splitKeyCursor > 0 && cursor.splitStartPointOverride && tailKeys.length > 0) {
    tailKeys[0] = cursor.splitStartPointOverride
  }

  let tailSplitSegments: PointerRawPoint[][]
  let tailCorners: DetectedCorner[]
  if (splitEnabled && tailKeys.length >= 3) {
    const splitRes = splitStrokeAtCorners(tailKeys, options.split)
    tailSplitSegments = splitRes.strokes
    tailCorners = splitRes.corners.map((c) => ({
      ...c,
      startIndex: c.startIndex + cursor.splitKeyCursor,
      endIndex: c.endIndex + cursor.splitKeyCursor,
    }))
  } else {
    tailSplitSegments = [tailKeys]
    tailCorners = []
  }

  // 確定済み領域内で閉じた先行セグメントがあれば確定リストへ移し、splitKeyCursor を前進
  const stableCornerKeyLimit = fixedKeyCount - STABLE_CORNER_PROMOTION_KEY_MARGIN
  let promotedCount = 0
  for (let i = 0; i < tailCorners.length; i++) {
    const corner = tailCorners[i]
    if (corner.endIndex < stableCornerKeyLimit && i < tailSplitSegments.length - 1) {
      const closedSeg = tailSplitSegments[i]
      // 先頭セグメント (i === 0) はこれまでの進行中カーソルをそのまま活かして完了させる
      const segCursor = i === 0 ? cursor.activeSegment : createActiveSegmentCursor()
      const stage4Out = advanceSegmentStage3And4(
        segCursor,
        closedSeg,
        closedSeg.length,
        options,
        widthAdaptiveSetup,
        true
      )
      cursor.completedSplitStrokes.push(closedSeg)
      cursor.completedCorners.push(corner)
      if (widthAdaptiveSetup) {
        cursor.completedStage4ArcTables.push(stage4Out.arcTable!)
      } else {
        cursor.completedStage4Points.push(stage4Out.interpolatedPoints!)
      }
      if (stage4Out.sgMetrics) {
        cursor.completedSgMetrics.push(stage4Out.sgMetrics)
      }
      cursor.splitKeyCursor = corner.endIndex
      cursor.splitStartPointOverride = tailSplitSegments[i + 1]?.[0] ?? corner.cornerPoint
      resetActiveSegmentCursor(cursor.activeSegment)
      promotedCount++
    } else {
      break
    }
  }

  if (promotedCount > 0) {
    tailSplitSegments = tailSplitSegments.slice(promotedCount)
    tailCorners = tailCorners.slice(promotedCount)
  }

  const allSplitStrokes: PointerRawPoint[][] =
    cursor.completedSplitStrokes.length > 0
      ? [...cursor.completedSplitStrokes, ...tailSplitSegments]
      : tailSplitSegments
  const allCorners: DetectedCorner[] =
    cursor.completedCorners.length > 0
      ? [...cursor.completedCorners, ...tailCorners]
      : tailCorners

  // 残りの未確定セグメントを処理（先頭 i === 0 は進行中カーソル activeSegment で増分更新）
  const firstTailGlobalStart = cursor.splitKeyCursor
  const stableKeysInFirstTail =
    tailSplitSegments.length === 1
      ? Math.max(0, fixedKeyCount - firstTailGlobalStart)
      : 0

  if (tailSplitSegments.length > 1) {
    // まだ昇格猶予前の未確定角が途中にある場合は activeSegment をリセットして評価
    resetActiveSegmentCursor(cursor.activeSegment)
  }

  let taperedStrokes: StrokeStyledPoint[][]
  let groupShortStrokeScaleOverride: number | undefined
  const tailSgMetrics: SavitzkyGolaySegmentMetrics[] = []
  const sgEnabled = interpolateEnabled && Boolean(options.interpolate?.savitzkyGolay?.enabled)

  if (interpolateEnabled && widthAdaptiveSetup) {
    const tailArcTables: CatmullRomArcTable[] = new Array(tailSplitSegments.length)
    for (let i = 0; i < tailSplitSegments.length; i++) {
      const segCursor = i === 0 ? cursor.activeSegment : createActiveSegmentCursor()
      const stableCount = i === 0 ? stableKeysInFirstTail : 0
      const out = advanceSegmentStage3And4(
        segCursor,
        tailSplitSegments[i],
        stableCount,
        options,
        widthAdaptiveSetup,
        isFinish
      )
      tailArcTables[i] = out.arcTable!
      if (out.sgMetrics) {
        tailSgMetrics.push(out.sgMetrics)
      }
    }
    const allArcTables =
      cursor.completedStage4ArcTables.length > 0
        ? [...cursor.completedStage4ArcTables, ...tailArcTables]
        : tailArcTables
    const adaptiveRes = executeWidthAdaptiveFromArcTables(
      allArcTables,
      widthAdaptiveSetup,
      options
    )
    taperedStrokes = adaptiveRes.taperedStrokes
    groupShortStrokeScaleOverride = adaptiveRes.groupShortStrokeScale
  } else {
    const tailStage4Points: PointerRawPoint[][] = new Array(tailSplitSegments.length)
    for (let i = 0; i < tailSplitSegments.length; i++) {
      const segCursor = i === 0 ? cursor.activeSegment : createActiveSegmentCursor()
      const stableCount = i === 0 ? stableKeysInFirstTail : 0
      const out = advanceSegmentStage3And4(
        segCursor,
        tailSplitSegments[i],
        stableCount,
        options,
        null,
        isFinish
      )
      tailStage4Points[i] = out.interpolatedPoints!
      if (out.sgMetrics) {
        tailSgMetrics.push(out.sgMetrics)
      }
    }
    const allStage4Points =
      cursor.completedStage4Points.length > 0
        ? [...cursor.completedStage4Points, ...tailStage4Points]
        : tailStage4Points
    taperedStrokes = applyTaperToSegments(allStage4Points, options)
  }

  const styledStrokes = applyFinalStrokeStyles(
    taperedStrokes,
    options,
    groupShortStrokeScaleOverride
  )

  const savitzkyGolayMetrics = sgEnabled
    ? cursor.completedSgMetrics.length > 0
      ? [...cursor.completedSgMetrics, ...tailSgMetrics]
      : tailSgMetrics
    : undefined

  return {
    smoothedPoints,
    cornerProtectionClusters,
    simplifiedPoints,
    splitStrokes: allSplitStrokes,
    strokes: styledStrokes,
    corners: allCorners,
    lastAnchorPoint,
    activeStartIndex: state.activeStartIndex,
    savitzkyGolayMetrics,
  }
}
