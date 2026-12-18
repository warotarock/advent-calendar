import { PointerRawPoint } from '../types'
import { clamp } from '../common/math'
import { computeCumulativeArcLengths } from '../geometry/arc-length'
import { BEZIER_TAPER_PRESETS, evaluateBezierProfileY } from './bezier-profile'
import {
  ApplyOpacityOptions,
  ApplyWidthOptions,
  PlateauPressureOptions,
  PlateauPressureResult,
  StrokeGroupPlateauResult,
  StrokeStyledPoint,
} from './types'

export const DEFAULT_TAPER_IN_LENGTH = 40.0
export const DEFAULT_TAPER_OUT_LENGTH = 40.0
export const DEFAULT_TAPER_IN_RATIO = 0.2
export const DEFAULT_TAPER_OUT_RATIO = 0.2
export const DEFAULT_MIN_PRESSURE = 0.05
export const DEFAULT_TAPER_IN_START_PRESSURE = 0.05
export const DEFAULT_TAPER_OUT_END_PRESSURE = 0.05
export const DEFAULT_PLATEAU_STRENGTH = 0.85
export const DEFAULT_PLATEAU_PERCENTILE = 0.85
export const DEFAULT_SHORT_STROKE_LENGTH_WIDTH_RATIO = 3.0
export const MIN_LINE_WIDTH_PX = 0.5
const MIN_BASE_LINE_WIDTH_PX = 0.1
const MIN_SHORT_STROKE_SCALE = 0.05
const MIN_GROUP_ARC_LENGTH_EPSILON = 1e-3
const MIN_TAPER_LENGTH_EPSILON = 1e-4
const MIN_BEZIER_SPAN_EPSILON = 1e-6
const PLATEAU_MIN_OFFSET = 0.05

/**
 * グループ（または単一セグメント）の入り抜きプロファイルおよび推定線幅を
 * 任意の弧長位置で評価するための共通コンテキスト。
 */
export interface StrokeGroupTaperEvaluator {
  applied: boolean
  totalGroupLength: number
  shortStrokeScale: number
  evaluatePressure: (sGlobal: number, origPressure: number) => number
  evaluateProfileFactor: (sGlobal: number) => number
  evaluateLineWidth: (sGlobal: number, origPressure: number) => number
}

/**
 * 短いストロークで全長と太さの比率を保つための縮小倍率（shortStrokeScale）を算出する。
 */
export function computeShortStrokeScale(
  totalGroupLength: number,
  options?: ApplyWidthOptions
): number {
  const enabled = options?.enabled ?? true
  const enableShortStrokeScaling = options?.enableShortStrokeScaling ?? true
  const ratio = options?.shortStrokeLengthWidthRatio ?? DEFAULT_SHORT_STROKE_LENGTH_WIDTH_RATIO

  if (!enabled || !enableShortStrokeScaling || ratio <= 0) {
    return 1.0
  }

  const baseLineWidth = Math.max(MIN_BASE_LINE_WIDTH_PX, options?.baseLineWidth ?? 1.0)
  const minLengthThreshold = baseLineWidth * ratio
  if (totalGroupLength < minLengthThreshold && minLengthThreshold > MIN_BEZIER_SPAN_EPSILON) {
    return Math.max(MIN_SHORT_STROKE_SCALE, totalGroupLength / minLengthThreshold)
  }
  return 1.0
}

/**
 * ストローク全長および代表筆圧サンプル群から、任意弧長位置の入り抜き・線幅を評価するコンテキストを生成する。
 * 曲線補間後の動的サンプリング前評価と最終スタイル確定で共通使用する。
 */
export function createStrokeGroupTaperEvaluator(
  totalGroupLength: number,
  samplePressures: readonly number[],
  taperOptions?: PlateauPressureOptions,
  widthOptions?: ApplyWidthOptions,
  shortStrokeScaleOverride?: number
): StrokeGroupTaperEvaluator {
  const taperEnabled = taperOptions?.enabled ?? true
  const widthEnabled = widthOptions?.enabled ?? true
  const baseLineWidth = Math.max(MIN_BASE_LINE_WIDTH_PX, widthOptions?.baseLineWidth ?? 1.0)
  const usePressure = widthOptions?.usePressure ?? true
  const shortStrokeScale =
    shortStrokeScaleOverride ?? computeShortStrokeScale(totalGroupLength, widthOptions)

  const applied =
    taperEnabled &&
    samplePressures.length >= 3 &&
    totalGroupLength >= MIN_GROUP_ARC_LENGTH_EPSILON

  if (!applied) {
    return {
      applied: false,
      totalGroupLength,
      shortStrokeScale,
      evaluatePressure: (_sGlobal: number, origPressure: number) => origPressure,
      evaluateProfileFactor: () => 1.0,
      evaluateLineWidth: (_sGlobal: number, origPressure: number) => {
        if (!widthOptions) return 1.0
        if (!widthEnabled) return baseLineWidth
        const pFactor = usePressure ? clamp(origPressure, 0.0, 1.0) : 1.0
        return Math.max(MIN_LINE_WIDTH_PX, baseLineWidth * pFactor * shortStrokeScale)
      },
    }
  }

  const taperLengthUnit = taperOptions?.taperLengthUnit ?? 'px'
  let taperIn =
    taperLengthUnit === 'ratio'
      ? totalGroupLength * clamp(taperOptions?.taperInRatio ?? DEFAULT_TAPER_IN_RATIO, 0, 1)
      : Math.max(0, taperOptions?.taperInLength ?? DEFAULT_TAPER_IN_LENGTH)
  let taperOut =
    taperLengthUnit === 'ratio'
      ? totalGroupLength * clamp(taperOptions?.taperOutRatio ?? DEFAULT_TAPER_OUT_RATIO, 0, 1)
      : Math.max(0, taperOptions?.taperOutLength ?? DEFAULT_TAPER_OUT_LENGTH)

  const minPressure = clamp(taperOptions?.minPressure ?? DEFAULT_MIN_PRESSURE, 0, 1)
  const taperInStartPressure = clamp(
    taperOptions?.taperInStartPressure ?? minPressure,
    0,
    1
  )
  const taperOutEndPressure = clamp(
    taperOptions?.taperOutEndPressure ?? minPressure,
    0,
    1
  )
  const plateauStrength = clamp(taperOptions?.plateauStrength ?? DEFAULT_PLATEAU_STRENGTH, 0, 1)
  const plateauPercentile = clamp(
    taperOptions?.plateauPercentile ?? DEFAULT_PLATEAU_PERCENTILE,
    0,
    1
  )

  // 入り区間と抜き区間の合計がグループ全長を超える場合は比率を保って縮小する
  const taperSum = taperIn + taperOut
  if (taperSum > totalGroupLength && taperSum > 0) {
    const scale = totalGroupLength / taperSum
    taperIn *= scale
    taperOut *= scale
  }

  const sortedPressures = [...samplePressures].sort((a, b) => a - b)
  const percentileIdx = Math.min(
    sortedPressures.length - 1,
    Math.floor((sortedPressures.length - 1) * plateauPercentile)
  )
  const effectiveBaseMin = Math.min(taperInStartPressure, taperOutEndPressure, minPressure)
  const representativePressure = Math.max(
    effectiveBaseMin + PLATEAU_MIN_OFFSET,
    sortedPressures[percentileIdx]
  )
  const targetPlateau = clamp(representativePressure, effectiveBaseMin, 1.0)

  const isBezier = taperOptions?.profileMode === 'bezier'
  const bezierControlPoints = isBezier
    ? taperOptions?.bezierControlPoints ??
      BEZIER_TAPER_PRESETS[taperOptions?.bezierPreset ?? 'fatten_middle']
    : undefined

  const evaluateProfileAt = (sGlobal: number, peakValue: number): number => {
    if (isBezier && bezierControlPoints) {
      const tx = totalGroupLength > MIN_BEZIER_SPAN_EPSILON ? sGlobal / totalGroupLength : 0.5
      const bezierY = clamp(evaluateBezierProfileY(bezierControlPoints, tx), 0.0, 1.0)
      const edgeMin = taperInStartPressure + (taperOutEndPressure - taperInStartPressure) * tx
      return edgeMin + (peakValue - edgeMin) * bezierY
    }

    let result = peakValue
    if (taperIn > MIN_TAPER_LENGTH_EPSILON && sGlobal < taperIn) {
      const tIn = smoothstep(sGlobal / taperIn)
      result = taperInStartPressure + (peakValue - taperInStartPressure) * tIn
    }
    if (taperOut > MIN_TAPER_LENGTH_EPSILON && sGlobal > totalGroupLength - taperOut) {
      const tOut = smoothstep((totalGroupLength - sGlobal) / taperOut)
      const outValue = taperOutEndPressure + (peakValue - taperOutEndPressure) * tOut
      result = Math.min(result, outValue)
    }
    return result
  }

  const evaluatePressure = (sGlobal: number, origPressure: number): number => {
    const stabilizedMid = origPressure * (1 - plateauStrength) + targetPlateau * plateauStrength
    return clamp(evaluateProfileAt(sGlobal, stabilizedMid), 0.0, 1.0)
  }

  const evaluateProfileFactor = (sGlobal: number): number => {
    return clamp(evaluateProfileAt(sGlobal, 1.0), 0.0, 1.0)
  }

  const evaluateLineWidth = (sGlobal: number, origPressure: number): number => {
    if (!widthOptions) return 1.0
    if (!widthEnabled) return baseLineWidth
    const normalizedP = evaluatePressure(sGlobal, origPressure)
    const pFactor = usePressure ? normalizedP : 1.0
    return Math.max(MIN_LINE_WIDTH_PX, baseLineWidth * pFactor * shortStrokeScale)
  }

  return {
    applied: true,
    totalGroupLength,
    shortStrokeScale,
    evaluatePressure,
    evaluateProfileFactor,
    evaluateLineWidth,
  }
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1)
  return c * c * (3 - 2 * c)
}

/**
 * 入り抜きプロファイル正規化（単一ストローク用）。
 * ストロークの先頭（入り）と末尾（抜き）を滑らかに細く・薄くし、
 * 中盤（胴体）は先頭・末尾よりも必ず太く・濃く安定させる。
 *
 * @param points 入力点列（補間・等間隔リサンプリング後の点列を想定）
 * @param options 正規化オプション
 */
export function normalizePressurePlateau(
  points: readonly PointerRawPoint[],
  options?: PlateauPressureOptions
): PlateauPressureResult<PointerRawPoint> {
  const enabled = options?.enabled ?? true
  const count = points.length

  if (!enabled || count < 3) {
    return {
      points: points.map((p) => ({ ...p })),
      applied: false,
    }
  }

  const groupResult = normalizeStrokeGroupPressurePlateau([points], options)
  return {
    points: groupResult.strokes[0],
    applied: groupResult.applied,
  }
}

/**
 * 角などで分割されたストローク群（1回の入力ストロークに由来するセグメント配列）をまたいで
 * 入り抜きプロファイル正規化を実行する。
 *
 * グループ全体の先頭（最初のセグメントの始端）と末尾（最後のセグメントの終端）にのみ
 * 入り抜きを適用し、角の接続部ではくびれずに均一で安定した太さを維持する。
 *
 * @param strokes 分割されたストローク群
 * @param options 正規化オプション
 */
export function normalizeStrokeGroupPressurePlateau(
  strokes: readonly (readonly PointerRawPoint[])[],
  options?: PlateauPressureOptions
): StrokeGroupPlateauResult<PointerRawPoint> {
  const enabled = options?.enabled ?? true

  if (!enabled || strokes.length === 0) {
    return {
      strokes: strokes.map((s) => s.map((p) => ({ ...p }))),
      applied: false,
    }
  }

  let totalPointCount = 0
  const segArcLengths: number[][] = new Array(strokes.length)
  const segOffsets: number[] = new Array(strokes.length)
  const allPressures: number[] = []
  let totalGroupLength = 0

  for (let k = 0; k < strokes.length; k++) {
    const seg = strokes[k]
    totalPointCount += seg.length
    segOffsets[k] = totalGroupLength

    if (seg.length > 0) {
      const arcs = computeCumulativeArcLengths(seg)
      segArcLengths[k] = arcs
      totalGroupLength += arcs[arcs.length - 1]
      for (let i = 0; i < seg.length; i++) {
        allPressures.push(seg[i].pressure)
      }
    } else {
      segArcLengths[k] = []
    }
  }

  if (totalPointCount < 3 || totalGroupLength < MIN_GROUP_ARC_LENGTH_EPSILON) {
    return {
      strokes: strokes.map((s) => s.map((p) => ({ ...p }))),
      applied: false,
    }
  }

  const evaluator = createStrokeGroupTaperEvaluator(totalGroupLength, allPressures, options)
  if (!evaluator.applied) {
    return {
      strokes: strokes.map((s) => s.map((p) => ({ ...p }))),
      applied: false,
    }
  }

  const resultStrokes: PointerRawPoint[][] = new Array(strokes.length)

  for (let k = 0; k < strokes.length; k++) {
    const seg = strokes[k]
    const arcs = segArcLengths[k]
    const offset = segOffsets[k]
    const outSeg: PointerRawPoint[] = new Array(seg.length)

    for (let i = 0; i < seg.length; i++) {
      const sGlobal = offset + arcs[i]
      outSeg[i] = {
        ...seg[i],
        pressure: evaluator.evaluatePressure(sGlobal, seg[i].pressure),
      }
    }

    resultStrokes[k] = outSeg
  }

  return {
    strokes: resultStrokes,
    applied: true,
  }
}

/**
 * 【共通前段階プロセス】
 * バイラテラルフィルタ適用後の元筆圧（pressure）を破壊せずに保持したまま、
 * テーパーまたはベジエによる入り抜き調整用係数（widthFactor / opacityFactor）を算出して付与する。
 */
export function computeStrokeGroupProfileFactors(
  strokes: readonly (readonly PointerRawPoint[])[],
  options?: PlateauPressureOptions
): StrokeGroupPlateauResult<StrokeStyledPoint> {
  const enabled = options?.enabled ?? true

  if (!enabled || strokes.length === 0) {
    return {
      strokes: strokes.map((s) =>
        s.map((p) => ({ ...p, widthFactor: 1.0, opacityFactor: 1.0 }))
      ),
      applied: false,
    }
  }

  let totalPointCount = 0
  const segArcLengths: number[][] = new Array(strokes.length)
  const segOffsets: number[] = new Array(strokes.length)
  let totalGroupLength = 0

  for (let k = 0; k < strokes.length; k++) {
    const seg = strokes[k]
    totalPointCount += seg.length
    segOffsets[k] = totalGroupLength

    if (seg.length > 0) {
      const arcs = computeCumulativeArcLengths(seg)
      segArcLengths[k] = arcs
      totalGroupLength += arcs[arcs.length - 1]
    } else {
      segArcLengths[k] = []
    }
  }

  if (totalPointCount < 3 || totalGroupLength < MIN_GROUP_ARC_LENGTH_EPSILON) {
    return {
      strokes: strokes.map((s) =>
        s.map((p) => ({ ...p, widthFactor: 1.0, opacityFactor: 1.0 }))
      ),
      applied: false,
    }
  }

  const evaluator = createStrokeGroupTaperEvaluator(
    totalGroupLength,
    [1.0, 1.0, 1.0],
    options
  )

  const resultStrokes: StrokeStyledPoint[][] = new Array(strokes.length)

  for (let k = 0; k < strokes.length; k++) {
    const seg = strokes[k]
    const arcs = segArcLengths[k]
    const offset = segOffsets[k]
    const outSeg: StrokeStyledPoint[] = new Array(seg.length)

    for (let i = 0; i < seg.length; i++) {
      const factor = evaluator.evaluateProfileFactor(offset + arcs[i])
      outSeg[i] = {
        ...seg[i],
        widthFactor: factor,
        opacityFactor: factor,
      }
    }

    resultStrokes[k] = outSeg
  }

  return {
    strokes: resultStrokes,
    applied: true,
  }
}

/**
 * 【後続プロセス①：太さ（直径）反映】
 * 基準線幅（baseLineWidth）、筆圧、widthFactor、および短いストロークの 3:1 スケーリングを用いて
 * 各点の最終線幅 lineWidth（直径 px）を算出する。
 */
export function applyWidthToStrokeGroup(
  strokes: readonly (readonly StrokeStyledPoint[])[],
  options: ApplyWidthOptions,
  shortStrokeScaleOverride?: number
): StrokeStyledPoint[][] {
  const enabled = options.enabled ?? true
  const baseLineWidth = Math.max(MIN_BASE_LINE_WIDTH_PX, options.baseLineWidth)
  const usePressure = options.usePressure ?? true
  const useProfileFactor = options.useProfileFactor ?? true
  const enableShortStrokeScaling = options.enableShortStrokeScaling ?? true
  const ratio = options.shortStrokeLengthWidthRatio ?? DEFAULT_SHORT_STROKE_LENGTH_WIDTH_RATIO

  let shortStrokeScale = shortStrokeScaleOverride ?? 1.0
  if (shortStrokeScaleOverride === undefined && enabled && enableShortStrokeScaling && ratio > 0) {
    let totalGroupLength = 0
    for (let k = 0; k < strokes.length; k++) {
      const seg = strokes[k]
      if (seg.length > 0) {
        const arcs = computeCumulativeArcLengths(seg)
        totalGroupLength += arcs[arcs.length - 1]
      }
    }
    shortStrokeScale = computeShortStrokeScale(totalGroupLength, options)
  }

  return strokes.map((seg) =>
    seg.map((p) => {
      if (!enabled) {
        return {
          ...p,
          lineWidth: baseLineWidth,
        }
      }
      const pFactor = usePressure ? clamp(p.pressure, 0.0, 1.0) : 1.0
      const profFactor = useProfileFactor ? clamp(p.widthFactor ?? 1.0, 0.0, 1.0) : 1.0
      return {
        ...p,
        lineWidth: Math.max(MIN_LINE_WIDTH_PX, baseLineWidth * pFactor * profFactor * shortStrokeScale),
      }
    })
  )
}

/**
 * 【後続プロセス②：不透明度反映】
 * 基準不透明度（baseOpacity）、筆圧、opacityFactor を用いて各点の最終不透明度 opacity を算出する。
 */
export function applyOpacityToStrokeGroup(
  strokes: readonly (readonly StrokeStyledPoint[])[],
  options: ApplyOpacityOptions
): StrokeStyledPoint[][] {
  const enabled = options.enabled ?? false
  const baseOpacity = clamp(options.baseOpacity, 0.0, 1.0)
  const usePressure = options.usePressure ?? true
  const useProfileFactor = options.useProfileFactor ?? true

  return strokes.map((seg) =>
    seg.map((p) => {
      if (!enabled) {
        return {
          ...p,
          opacity: baseOpacity,
        }
      }
      const pFactor = usePressure ? clamp(p.pressure, 0.0, 1.0) : 1.0
      const profFactor = useProfileFactor ? clamp(p.opacityFactor ?? 1.0, 0.0, 1.0) : 1.0
      return {
        ...p,
        opacity: clamp(baseOpacity * pFactor * profFactor, 0.0, 1.0),
      }
    })
  )
}
