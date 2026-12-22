import { getDeviceScale } from '../common/scale'
import { computeCumulativeArcLengths } from '../geometry/arc-length'
import { detectCorners } from '../geometry/corner-detector'
import {
  DEFAULT_ARC_FIVE_POINT_SAMPLE_DISTANCE_SCALE,
  GeometricCornerCluster,
  MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE,
} from '../geometry/types'
import { ramerDouglasPeucker, ramerDouglasPeuckerIndices } from '../simplify/ramer-douglas-peucker'
import {
  DEFAULT_SMOOTHING_CUTOFF_SIGMA_MULTIPLIER,
  DEFAULT_SMOOTHING_SPATIAL_SIGMA,
  MIN_SMOOTHING_SPATIAL_SIGMA,
  smoothStrokePointsWithAnalysis,
} from '../smoothing/arc-length-smoother'
import { StrokeSmoothingOptions } from '../smoothing/types'
import { PointerRawPoint } from '../types'
import {
  buildClusterKey,
  executeStagesFromSimplifiedPoints,
  findContextSliceStartIndex,
  getOrCreateStageCursor,
  StrokePipelineStageCursor,
} from './stage-cursor'
import {
  DEFAULT_COMMIT_WINDOW_LENGTH,
  DEFAULT_INCREMENTAL_RDP_EPSILON,
  DEFAULT_MIN_COMMIT_STEP_RATIO,
  MIN_COMMIT_STEP_DISTANCE_LOWER_BOUND,
  RunStrokePipelineOptions,
  StrokePipelineIncrementalOptions,
  StrokePipelineOptions,
  StrokePipelineResult,
  StrokePipelineState,
} from './types'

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
    smoothedPointsBuffer: [],
    committedProtectionClusters: [],
    stageCursor: undefined,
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
  state.smoothedPointsBuffer = []
  state.committedProtectionClusters = []
  state.stageCursor = undefined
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
  if (!state.smoothedPointsBuffer) {
    state.smoothedPointsBuffer = []
  }
  for (let i = state.committedSmoothedPoints.length; i <= nextRawStartIndex && i < sourcePoints.length; i++) {
    const committedPt = { ...sourcePoints[i] }
    state.committedSmoothedPoints.push(committedPt)
    state.smoothedPointsBuffer[i] = committedPt
  }
  if (overrideAnchorAtEnd && nextRawStartIndex < state.committedSmoothedPoints.length) {
    const overridden = { ...overrideAnchorAtEnd }
    state.committedSmoothedPoints[nextRawStartIndex] = overridden
    state.smoothedPointsBuffer[nextRawStartIndex] = overridden
  }
  if (activeClusters && activeClusters.length > 0) {
    if (!state.committedProtectionClusters) {
      state.committedProtectionClusters = []
    }
    const cursor = state.stageCursor as StrokePipelineStageCursor | undefined
    const keySet = cursor?.committedClusterKeys
    for (const cluster of activeClusters) {
      if (cluster.endIndex <= nextRawStartIndex) {
        if (keySet) {
          const key = buildClusterKey(cluster)
          if (!keySet.has(key)) {
            keySet.add(key)
            state.committedProtectionClusters.push(cluster)
          }
        } else {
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

/**
 * Stage 1a（座標スムージング）: 確定済みインデックス（activeStartIndex）以降の未確定末尾のみを
 * インプレースバッファ上で増分更新する。
 */
function resolveSmoothedPoints(
  state: StrokePipelineState,
  rawPoints: readonly PointerRawPoint[],
  options: StrokePipelineOptions,
  includeCommittedClusters = true
): {
  smoothedPoints: PointerRawPoint[]
  cornerProtectionClusters: GeometricCornerCluster[]
  forcedKeepIndices?: ReadonlySet<number>
  lookaheadRadius: number
} {
  if (!state.smoothedPointsBuffer) {
    state.smoothedPointsBuffer = []
  }
  const buffer = state.smoothedPointsBuffer
  const totalCount = rawPoints.length

  if (totalCount === 0) {
    buffer.length = 0
    return {
      smoothedPoints: buffer,
      cornerProtectionClusters: [],
      lookaheadRadius: 0,
    }
  }

  // スムージング無効時は確定位置以降の末尾のみ追記する
  if (!options.smoothing?.enabled) {
    const startCopyIdx = Math.min(buffer.length, state.activeStartIndex)
    buffer.length = totalCount
    for (let i = startCopyIdx; i < totalCount; i++) {
      buffer[i] = { ...rawPoints[i] }
    }
    return {
      smoothedPoints: buffer,
      cornerProtectionClusters: [],
      lookaheadRadius: 0,
    }
  }

  const effectiveOptions = buildEffectiveSmoothingOptions(options)
  const spatialSigma = Math.max(
    MIN_SMOOTHING_SPATIAL_SIGMA,
    effectiveOptions.spatialSigma ?? DEFAULT_SMOOTHING_SPATIAL_SIGMA
  )
  const cutoffMultiplier = Math.max(
    1.0,
    effectiveOptions.cutoffSigmaMultiplier ?? DEFAULT_SMOOTHING_CUTOFF_SIGMA_MULTIPLIER
  )
  const smoothMaxDist = spatialSigma * cutoffMultiplier
  const pointerType = rawPoints[0]?.pointerType
  const baseScale = getDeviceScale(pointerType, effectiveOptions.deviceScaleOptions)
  const arcOpts = effectiveOptions.cornerProtection?.arcFivePoint
  const sampleDistance = Math.max(
    MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE,
    arcOpts?.sampleDistance ??
      baseScale * (arcOpts?.sampleDistanceScale ?? DEFAULT_ARC_FIVE_POINT_SAMPLE_DISTANCE_SCALE)
  )
  const lookaheadRadius = Math.max(smoothMaxDist, 2 * sampleDistance)

  const committedPrefix = state.committedSmoothedPoints
  const hasCommittedPrefix =
    state.activeStartIndex > 0 &&
    committedPrefix !== undefined &&
    committedPrefix.length > state.activeStartIndex

  if (!hasCommittedPrefix) {
    const res = smoothStrokePointsWithAnalysis(rawPoints, effectiveOptions)
    buffer.length = res.points.length
    for (let i = 0; i < res.points.length; i++) {
      buffer[i] = res.points[i]
    }
    const forced = new Set<number>()
    for (const c of res.splitClusters) {
      forced.add(c.peakIndex)
    }
    return {
      smoothedPoints: buffer,
      cornerProtectionClusters: res.protectionClusters,
      forcedKeepIndices: forced.size > 0 ? forced : undefined,
      lookaheadRadius,
    }
  }

  const sliceStart = findContextSliceStartIndex(
    rawPoints,
    state.activeStartIndex,
    lookaheadRadius * SMOOTHING_CONTEXT_OVERLAP_MULTIPLIER
  )
  const localAnchorIndex = state.activeStartIndex - sliceStart
  const sliceInput: PointerRawPoint[] = new Array(totalCount - sliceStart)
  const lockedIndices = new Set<number>(effectiveOptions.lockedIndices)

  for (let i = sliceStart; i < totalCount; i++) {
    const localIdx = i - sliceStart
    if (i <= state.activeStartIndex) {
      sliceInput[localIdx] = committedPrefix[i]
      lockedIndices.add(localIdx)
    } else {
      sliceInput[localIdx] = rawPoints[i]
    }
  }

  const sliceRes = smoothStrokePointsWithAnalysis(sliceInput, {
    ...effectiveOptions,
    lockedIndices,
  })

  // 0 .. activeStartIndex は syncCommittedSmoothingCache により既に buffer に格納済みのため、未確定末尾のみ更新
  if (buffer.length <= state.activeStartIndex) {
    for (let i = buffer.length; i <= state.activeStartIndex; i++) {
      buffer[i] = committedPrefix[i]
    }
  }
  buffer.length = totalCount
  for (let i = localAnchorIndex + 1; i < sliceRes.points.length; i++) {
    buffer[sliceStart + i] = sliceRes.points[i]
  }

  const forced = new Set<number>()
  for (const c of sliceRes.splitClusters) {
    const globalPeak = sliceStart + c.peakIndex
    if (globalPeak > state.activeStartIndex) {
      forced.add(globalPeak)
    }
  }

  const committedClusters = state.committedProtectionClusters ?? []
  const mergedClusters: GeometricCornerCluster[] = includeCommittedClusters
    ? [...committedClusters]
    : []
  const cursor = state.stageCursor as StrokePipelineStageCursor | undefined
  const keySet = cursor?.committedClusterKeys

  for (const c of sliceRes.protectionClusters) {
    const shifted: GeometricCornerCluster = {
      ...c,
      startIndex: sliceStart + c.startIndex,
      endIndex: sliceStart + c.endIndex,
      peakIndex: sliceStart + c.peakIndex,
    }
    if (shifted.endIndex > state.activeStartIndex) {
      if (keySet && keySet.has(buildClusterKey(shifted))) {
        continue
      }
      const duplicate = mergedClusters.some(
        (prev) => prev.peakIndex === shifted.peakIndex && prev.startIndex === shifted.startIndex
      )
      if (!duplicate) {
        mergedClusters.push(shifted)
      }
    }
  }

  return {
    smoothedPoints: buffer,
    cornerProtectionClusters: mergedClusters,
    forcedKeepIndices: forced.size > 0 ? forced : undefined,
    lookaheadRadius,
  }
}

function advanceStrokePipelineStage1(
  state: StrokePipelineState,
  newPoints: readonly PointerRawPoint[],
  options: StrokePipelineOptions,
  isFinish: boolean,
  includeCommittedClusters = true
): {
  smoothedPoints: PointerRawPoint[]
  cornerProtectionClusters: GeometricCornerCluster[]
  simplifiedPoints: PointerRawPoint[]
} {
  for (let i = 0; i < newPoints.length; i++) {
    state.rawPoints.push(newPoints[i])
  }

  const { smoothedPoints, cornerProtectionClusters, forcedKeepIndices, lookaheadRadius } =
    resolveSmoothedPoints(state, state.rawPoints, options, includeCommittedClusters)
  const simplifiedPoints = executeSimplification(
    state,
    smoothedPoints,
    options,
    isFinish,
    forcedKeepIndices,
    lookaheadRadius,
    cornerProtectionClusters
  )

  return { smoothedPoints, cornerProtectionClusters, simplifiedPoints }
}

/**
 * リアルタイム入力用: 新しいポインタ点群を状態に追記し、確定インデックスから増分で全ステージを実行する
 */
export function pushStrokePipeline(
  state: StrokePipelineState,
  newPoints: readonly PointerRawPoint[],
  options: StrokePipelineOptions = {}
): StrokePipelineResult {
  const useIncrementalCursor = options.rdp?.incremental?.enabled ?? true
  getOrCreateStageCursor(state, options)

  const { smoothedPoints, cornerProtectionClusters, simplifiedPoints } =
    advanceStrokePipelineStage1(state, newPoints, options, false, true)

  return executeStagesFromSimplifiedPoints(
    smoothedPoints,
    cornerProtectionClusters,
    simplifiedPoints,
    state,
    options,
    useIncrementalCursor,
    false
  )
}

/**
 * リアルタイム入力完了用: 確定インデックスを引き継いで残余末尾区間の最終処理を実行し、状態をリセットする
 */
export function finishStrokePipeline(
  state: StrokePipelineState,
  options: StrokePipelineOptions = {}
): StrokePipelineResult {
  const useIncrementalCursor = options.rdp?.incremental?.enabled ?? true
  getOrCreateStageCursor(state, options)

  const { smoothedPoints, cornerProtectionClusters, simplifiedPoints } =
    advanceStrokePipelineStage1(state, [], options, true, true)
  const result = executeStagesFromSimplifiedPoints(
    smoothedPoints,
    cornerProtectionClusters,
    simplifiedPoints,
    state,
    options,
    useIncrementalCursor,
    true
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
    getOrCreateStageCursor(state, options)
    for (let i = 0; i < rawPoints.length; i++) {
      advanceStrokePipelineStage1(state, [rawPoints[i]], options, false, false)
    }
    return finishStrokePipeline(state, options)
  }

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

  advanceStrokePipelineStage1(state, rawPoints, batchOptions, false, true)
  return finishStrokePipeline(state, batchOptions)
}
