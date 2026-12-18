import { PointerRawPoint } from '../types'
import {
  CatmullRomCurveType,
  CatmullRomInterpolationOptions,
  CatmullRomStepLengthResolver,
} from './types'

export const DEFAULT_INTERPOLATION_STEP_LENGTH = 4.0
export const DEFAULT_CURVE_TYPE: CatmullRomCurveType = 'centripetal'
export const DEFAULT_SUBDIVISIONS_PER_SEGMENT = 12
export const DEFAULT_MIN_INTERPOLATION_STEPS = 12
export const DEFAULT_ADAPTIVE_MIN_SUBDIVISIONS = 8
export const DEFAULT_ADAPTIVE_MAX_SUBDIVISIONS = 64
export const DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH = 3.0
const MIN_SUBDIVISION_TARGET_LENGTH = 0.5
const MIN_DIRECTION_SEGMENT_EPSILON = 1e-6
const TABLE_PARAMETER_EPSILON = 1e-7

/**
 * 適応サンプリング時に終点の直前セグメントとして許容する最小長さの既定比率（effectiveStep に対する割合）。
 * ポインタ移動に伴うステップ境界またぎで終端直前に極小の余り区間が生成・消滅を繰り返すと、
 * 後段の線幅付きポリゴン生成や分割判定が不安定になるため、一定比率未満の余り点を抑止するために用いる。
 */
export const DEFAULT_MIN_END_STEP_RATIO = 0.5

/**
 * minEndStepRatio に許容する上限比率。
 * 1.0 以上にすると通常サンプリング間隔と競合して終端付近の曲線追従点まで過剰に欠落するため、1ステップ未満に制限する。
 */
export const MAX_MIN_END_STEP_RATIO = 0.9

/** 連続点を実質的に同一座標とみなす最小ユークリッド距離（ゼロ長セグメントおよびゼロ除算の防止用） */
const MIN_POINT_DISTANCE_EPSILON = 1e-4

/**
 * ループ内で終端直前のサンプリングを打ち切る最小残余弧長の下限。
 * enableMinSteps による最小分割数確保が優先される段階や minEndStepRatio = 0 の場合の数値重複ガードとして機能する。
 */
const MIN_REMAINING_ARC_LENGTH_EPSILON = 1e-3

interface Point2D {
  x: number
  y: number
}

interface ArcTableSample {
  segIdx: number
  u: number
  s: number
  cumAngle: number
}

/**
 * Catmull-Rom スプラインの弧長・偏向角ルックアップテーブル表現。
 * パイプライン処理で先に曲線長・代表筆圧を確定させてから動的サンプリングを行う際に再利用する。
 */
export interface CatmullRomArcTable {
  cleanPoints: PointerRawPoint[]
  table: ArcTableSample[]
  totalArcLength: number
  getControlPoint: (idx: number) => Point2D
  alpha: number
}

function normalizeAngleDiffAbs(a: number, b: number): number {
  let diff = a - b
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return Math.abs(diff)
}

function getAlpha(curveType: CatmullRomCurveType): number {
  switch (curveType) {
    case 'uniform':
      return 0.0
    case 'chordal':
      return 1.0
    case 'centripetal':
    default:
      return 0.5
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpOptional(a: number | undefined, b: number | undefined, t: number): number | undefined {
  if (a === undefined || b === undefined) {
    return a ?? b
  }
  return lerp(a, b, t)
}

/**
 * 連続する同一座標点を除去する（ゼロ除算防止、始点・終点は保持）
 */
function deduplicatePoints(points: readonly PointerRawPoint[]): PointerRawPoint[] {
  const n = points.length
  if (n <= 2) {
    return points.map((p) => ({ ...p }))
  }

  const result: PointerRawPoint[] = [{ ...points[0] }]
  for (let i = 1; i < n - 1; i++) {
    const prev = result[result.length - 1]
    const curr = points[i]
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= 1e-4) {
      result.push({ ...curr })
    }
  }

  const last = points[n - 1]
  const prev = result[result.length - 1]
  if (Math.hypot(last.x - prev.x, last.y - prev.y) >= 1e-4) {
    result.push({ ...last })
  } else if (result.length > 1) {
    // 終点と直前点が重なっている場合は終点属性で上書き
    result[result.length - 1] = { ...last }
  }

  return result
}

/**
 * Barry-Goldman アルゴリズムにより 4 点 (p0, p1, p2, p3) の区間 [p1, p2] 上の座標を評価する
 * @param u 区間 [0.0, 1.0] の正規化パラメータ
 */
function evaluateCatmullRomSegment(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  u: number,
  alpha: number
): Point2D {
  if (u <= 0) return { x: p1.x, y: p1.y }
  if (u >= 1) return { x: p2.x, y: p2.y }

  const dist01 = Math.max(1e-5, Math.hypot(p1.x - p0.x, p1.y - p0.y))
  const dist12 = Math.max(1e-5, Math.hypot(p2.x - p1.x, p2.y - p1.y))
  const dist23 = Math.max(1e-5, Math.hypot(p3.x - p2.x, p3.y - p2.y))

  const dt01 = alpha === 0 ? 1.0 : Math.pow(dist01, alpha)
  const dt12 = alpha === 0 ? 1.0 : Math.pow(dist12, alpha)
  const dt23 = alpha === 0 ? 1.0 : Math.pow(dist23, alpha)

  const t0 = 0
  const t1 = t0 + dt01
  const t2 = t1 + dt12
  const t3 = t2 + dt23

  const t = t1 + u * (t2 - t1)

  const a1x = ((t1 - t) / (t1 - t0)) * p0.x + ((t - t0) / (t1 - t0)) * p1.x
  const a1y = ((t1 - t) / (t1 - t0)) * p0.y + ((t - t0) / (t1 - t0)) * p1.y

  const a2x = ((t2 - t) / (t2 - t1)) * p1.x + ((t - t1) / (t2 - t1)) * p2.x
  const a2y = ((t2 - t) / (t2 - t1)) * p1.y + ((t - t1) / (t2 - t1)) * p2.y

  const a3x = ((t3 - t) / (t3 - t2)) * p2.x + ((t - t2) / (t3 - t2)) * p3.x
  const a3y = ((t3 - t) / (t3 - t2)) * p2.y + ((t - t2) / (t3 - t2)) * p3.y

  const b1x = ((t2 - t) / (t2 - t0)) * a1x + ((t - t0) / (t2 - t0)) * a2x
  const b1y = ((t2 - t) / (t2 - t0)) * a1y + ((t - t0) / (t2 - t0)) * a2y

  const b2x = ((t3 - t) / (t3 - t1)) * a2x + ((t - t1) / (t3 - t1)) * a3x
  const b2y = ((t3 - t) / (t3 - t1)) * a2y + ((t - t1) / (t3 - t1)) * a3y

  const cx = ((t2 - t) / (t2 - t1)) * b1x + ((t - t1) / (t2 - t1)) * b2x
  const cy = ((t2 - t) / (t2 - t1)) * b1y + ((t - t1) / (t2 - t1)) * b2y

  return { x: cx, y: cy }
}

function interpolatePointAttributes(
  p1: PointerRawPoint,
  p2: PointerRawPoint,
  pos: Point2D,
  u: number
): PointerRawPoint {
  return {
    x: pos.x,
    y: pos.y,
    pressure: lerp(p1.pressure, p2.pressure, u),
    timestamp: lerp(p1.timestamp, p2.timestamp, u),
    tiltX: lerpOptional(p1.tiltX, p2.tiltX, u),
    tiltY: lerpOptional(p1.tiltY, p2.tiltY, u),
    pointerType: p1.pointerType ?? p2.pointerType,
  }
}

function resolveMinSteps(
  totalLength: number,
  stepLength: number,
  options?: CatmullRomInterpolationOptions
): number {
  if (!options?.enableMinSteps) {
    return 1
  }
  if (typeof options.minSteps === 'number') {
    return Math.max(1, options.minSteps)
  }
  const ratio = totalLength / stepLength
  return ratio <= 1.0 ? 2 : 4
}

function resolveSegmentSubdivisionCount(
  chordLength: number,
  options?: CatmullRomInterpolationOptions
): number {
  const mode = options?.subdivisionMode ?? 'fixed'
  if (mode !== 'adaptive') {
    return Math.max(
      2,
      Math.round(options?.subdivisionsPerSegment ?? DEFAULT_SUBDIVISIONS_PER_SEGMENT)
    )
  }

  // 未指定時は既存の subdivisionsPerSegment を最小分割数フォールバックとして引き継ぐ
  const minSubdivs = Math.max(
    2,
    Math.round(
      options?.minSubdivisionsPerSegment ??
        options?.subdivisionsPerSegment ??
        DEFAULT_ADAPTIVE_MIN_SUBDIVISIONS
    )
  )
  const maxSubdivs = Math.max(
    minSubdivs,
    Math.round(options?.maxSubdivisionsPerSegment ?? DEFAULT_ADAPTIVE_MAX_SUBDIVISIONS)
  )
  const targetSubdivLen = Math.max(
    MIN_SUBDIVISION_TARGET_LENGTH,
    options?.maxSubdivisionLength ?? DEFAULT_ADAPTIVE_SUBDIVISION_LENGTH
  )
  const estimated = Math.ceil(chordLength / targetSubdivLen)
  return Math.max(minSubdivs, Math.min(maxSubdivs, estimated))
}

function evaluateArcTableAtSegmentU(
  arcTable: CatmullRomArcTable,
  segIdx: number,
  u: number
): PointerRawPoint {
  const p0 = arcTable.getControlPoint(segIdx - 1)
  const p1 = arcTable.getControlPoint(segIdx)
  const p2 = arcTable.getControlPoint(segIdx + 1)
  const p3 = arcTable.getControlPoint(segIdx + 2)

  const pos = evaluateCatmullRomSegment(p0, p1, p2, p3, u, arcTable.alpha)
  return interpolatePointAttributes(
    arcTable.cleanPoints[segIdx],
    arcTable.cleanPoints[segIdx + 1],
    pos,
    u
  )
}

function evaluateArcTableSample(
  arcTable: CatmullRomArcTable,
  curr: ArcTableSample,
  next: ArcTableSample,
  frac: number
): PointerRawPoint {
  const targetSegIdx = curr.segIdx === next.segIdx ? curr.segIdx : next.segIdx
  const targetU = curr.segIdx === next.segIdx ? lerp(curr.u, next.u, frac) : lerp(0, next.u, frac)
  return evaluateArcTableAtSegmentU(arcTable, targetSegIdx, targetU)
}

/**
 * 弧長テーブル上の均等弧長サンプル点の筆圧配列を抽出する。
 * 動的ステップによる点密度の偏りを受けずに代表筆圧（パーセンタイル）を算出するために使用する。
 */
export function sampleCatmullRomUniformPressures(
  arcTable: CatmullRomArcTable,
  sampleSpacing: number
): number[] {
  const { cleanPoints, table, totalArcLength } = arcTable
  if (cleanPoints.length === 0) {
    return []
  }
  if (cleanPoints.length === 1 || totalArcLength < MIN_POINT_DISTANCE_EPSILON) {
    return cleanPoints.map((p) => p.pressure)
  }

  const effectiveSpacing = Math.max(MIN_SUBDIVISION_TARGET_LENGTH, sampleSpacing)
  const steps = Math.max(2, Math.round(totalArcLength / effectiveSpacing))
  const actualStep = totalArcLength / steps
  const pressures: number[] = new Array(steps + 1)
  pressures[0] = cleanPoints[0].pressure
  pressures[steps] = cleanPoints[cleanPoints.length - 1].pressure

  let tableIdx = 0
  const tableLen = table.length
  for (let k = 1; k < steps; k++) {
    const targetS = k * actualStep
    while (tableIdx < tableLen - 2 && table[tableIdx + 1].s < targetS) {
      tableIdx++
    }
    const curr = table[tableIdx]
    const next = table[tableIdx + 1]
    const segDiff = next.s - curr.s
    const frac = segDiff > TABLE_PARAMETER_EPSILON ? (targetS - curr.s) / segDiff : 0
    pressures[k] = evaluateArcTableSample(arcTable, curr, next, frac).pressure
  }

  return pressures
}

/**
 * 入力点列から Catmull-Rom スプラインの弧長・偏向角ルックアップテーブルを構築する。
 */
export function buildCatmullRomArcTable(
  points: readonly PointerRawPoint[],
  options?: CatmullRomInterpolationOptions
): CatmullRomArcTable {
  const cleanPoints = deduplicatePoints(points)
  const n = cleanPoints.length
  const alpha = getAlpha(options?.curveType ?? DEFAULT_CURVE_TYPE)

  if (n <= 1) {
    return {
      cleanPoints,
      table: n === 1 ? [{ segIdx: 0, u: 0, s: 0, cumAngle: 0 }] : [],
      totalArcLength: 0,
      getControlPoint: () => (cleanPoints[0] ? { x: cleanPoints[0].x, y: cleanPoints[0].y } : { x: 0, y: 0 }),
      alpha,
    }
  }

  // 始端・終端の仮想外挿点を生成（境界制御点が指定されている場合は優先使用）
  const firstExtrapolated: Point2D = options?.leadInPoint
    ? { x: options.leadInPoint.x, y: options.leadInPoint.y }
    : {
        x: 2 * cleanPoints[0].x - cleanPoints[1].x,
        y: 2 * cleanPoints[0].y - cleanPoints[1].y,
      }
  const lastExtrapolated: Point2D = options?.leadOutPoint
    ? { x: options.leadOutPoint.x, y: options.leadOutPoint.y }
    : {
        x: 2 * cleanPoints[n - 1].x - cleanPoints[n - 2].x,
        y: 2 * cleanPoints[n - 1].y - cleanPoints[n - 2].y,
      }

  const getControlPoint = (idx: number): Point2D => {
    if (idx < 0) return firstExtrapolated
    if (idx >= n) return lastExtrapolated
    return cleanPoints[idx]
  }

  const table: ArcTableSample[] = [{ segIdx: 0, u: 0, s: 0, cumAngle: 0 }]
  let cumulativeS = 0
  let cumulativeAngle = 0
  let prevPos: Point2D = { x: cleanPoints[0].x, y: cleanPoints[0].y }
  let prevDirAngle: number | null = null

  for (let segIdx = 0; segIdx < n - 1; segIdx++) {
    const p0 = getControlPoint(segIdx - 1)
    const p1 = getControlPoint(segIdx)
    const p2 = getControlPoint(segIdx + 1)
    const p3 = getControlPoint(segIdx + 2)
    const chordLength = Math.hypot(p2.x - p1.x, p2.y - p1.y)
    const segSubdivisions = resolveSegmentSubdivisionCount(chordLength, options)

    for (let sub = 1; sub <= segSubdivisions; sub++) {
      const u = sub / segSubdivisions
      const pos = evaluateCatmullRomSegment(p0, p1, p2, p3, u, alpha)
      const dx = pos.x - prevPos.x
      const dy = pos.y - prevPos.y
      const segDist = Math.hypot(dx, dy)
      cumulativeS += segDist

      if (segDist > MIN_DIRECTION_SEGMENT_EPSILON) {
        const dirAngle = Math.atan2(dy, dx)
        if (prevDirAngle !== null) {
          cumulativeAngle += normalizeAngleDiffAbs(dirAngle, prevDirAngle)
        }
        prevDirAngle = dirAngle
      }

      table.push({ segIdx, u, s: cumulativeS, cumAngle: cumulativeAngle })
      prevPos = pos
    }
  }

  return {
    cleanPoints,
    table,
    totalArcLength: cumulativeS,
    getControlPoint,
    alpha,
  }
}

export interface CatmullRomResampleResult {
  points: PointerRawPoint[]
  arcLengths: number[]
}

/**
 * 累積スタンプ位相 Φ(s) = ∫ (1 / d(u)) du の台形積分と等位相再配分によって、
 * 位置ごとに異なる目標ステップ幅に従う点列とその弧長位置を返す。
 */
function sampleCatmullRomByPhase(
  arcTable: CatmullRomArcTable,
  stepLengthResolver: CatmullRomStepLengthResolver,
  minSteps: number
): CatmullRomResampleResult {
  const { cleanPoints, table, totalArcLength } = arcTable
  const n = cleanPoints.length
  const tableLen = table.length

  const localSteps = new Array<number>(tableLen)
  for (let i = 0; i < tableLen; i++) {
    const pt = evaluateArcTableAtSegmentU(arcTable, table[i].segIdx, table[i].u)
    const rawStep = stepLengthResolver({
      point: pt,
      segmentArcLength: table[i].s,
      totalSegmentArcLength: totalArcLength,
    })
    localSteps[i] = Math.max(
      MIN_POINT_DISTANCE_EPSILON,
      Number.isFinite(rawStep) ? rawStep : MIN_POINT_DISTANCE_EPSILON
    )
  }

  const cumPhi = new Array<number>(tableLen)
  cumPhi[0] = 0
  for (let i = 0; i < tableLen - 1; i++) {
    const ds = table[i + 1].s - table[i].s
    const avgInverseStep = 0.5 * (1 / localSteps[i] + 1 / localSteps[i + 1])
    cumPhi[i + 1] = cumPhi[i] + (ds > 0 ? ds * avgInverseStep : 0)
  }

  const totalPhi = cumPhi[tableLen - 1]
  if (totalPhi <= TABLE_PARAMETER_EPSILON) {
    return {
      points: [{ ...cleanPoints[0] }, { ...cleanPoints[n - 1] }],
      arcLengths: [0, totalArcLength],
    }
  }

  const numSteps = Math.max(minSteps, Math.round(totalPhi))
  const actualDeltaPhi = totalPhi / numSteps

  const points: PointerRawPoint[] = new Array(numSteps + 1)
  const arcLengths: number[] = new Array(numSteps + 1)
  points[0] = { ...cleanPoints[0] }
  arcLengths[0] = 0
  points[numSteps] = { ...cleanPoints[n - 1] }
  arcLengths[numSteps] = totalArcLength

  let tableIdx = 0
  for (let k = 1; k < numSteps; k++) {
    const targetPhi = k * actualDeltaPhi
    while (tableIdx < tableLen - 2 && cumPhi[tableIdx + 1] < targetPhi) {
      tableIdx++
    }
    const curr = table[tableIdx]
    const next = table[tableIdx + 1]
    const phiDiff = cumPhi[tableIdx + 1] - cumPhi[tableIdx]
    const frac =
      phiDiff > TABLE_PARAMETER_EPSILON
        ? Math.max(0, Math.min(1, (targetPhi - cumPhi[tableIdx]) / phiDiff))
        : 0
    points[k] = evaluateArcTableSample(arcTable, curr, next, frac)
    arcLengths[k] = lerp(curr.s, next.s, frac)
  }

  return { points, arcLengths }
}

/**
 * 事前構築済みの Catmull-Rom 弧長テーブルから点列と各点のスプライン弧長位置を返す。
 */
export function resampleCatmullRomArcTableWithArcLengths(
  arcTable: CatmullRomArcTable,
  options?: CatmullRomInterpolationOptions
): CatmullRomResampleResult {
  const { cleanPoints, totalArcLength } = arcTable
  const n = cleanPoints.length

  if (n <= 1) {
    return {
      points: cleanPoints.map((p) => ({ ...p })),
      arcLengths: n === 1 ? [0] : [],
    }
  }
  if (totalArcLength < MIN_POINT_DISTANCE_EPSILON) {
    return {
      points: [{ ...cleanPoints[0] }],
      arcLengths: [0],
    }
  }

  const stepLength = Math.max(0.5, options?.stepLength ?? DEFAULT_INTERPOLATION_STEP_LENGTH)
  const minSteps = resolveMinSteps(totalArcLength, stepLength, options)

  if (options?.stepLengthResolver) {
    return sampleCatmullRomByPhase(arcTable, options.stepLengthResolver, minSteps)
  }

  const points = resampleCatmullRomArcTableStandard(arcTable, stepLength, minSteps, options)
  const arcLengths = computeSampledArcLengthsFallback(points, totalArcLength)
  return { points, arcLengths }
}

function computeSampledArcLengthsFallback(
  points: readonly PointerRawPoint[],
  totalArcLength: number
): number[] {
  const arcs: number[] = new Array(points.length)
  if (points.length === 0) return arcs
  arcs[0] = 0
  let sum = 0
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    arcs[i] = sum
  }
  if (sum > MIN_POINT_DISTANCE_EPSILON && totalArcLength > MIN_POINT_DISTANCE_EPSILON) {
    const scale = totalArcLength / sum
    for (let i = 1; i < arcs.length; i++) {
      arcs[i] *= scale
    }
  }
  return arcs
}

/**
 * 事前構築済みの Catmull-Rom 弧長テーブルから点列をリサンプリングする。
 */
export function resampleCatmullRomArcTable(
  arcTable: CatmullRomArcTable,
  options?: CatmullRomInterpolationOptions
): PointerRawPoint[] {
  return resampleCatmullRomArcTableWithArcLengths(arcTable, options).points
}

function resampleCatmullRomArcTableStandard(
  arcTable: CatmullRomArcTable,
  stepLength: number,
  minSteps: number,
  options?: CatmullRomInterpolationOptions
): PointerRawPoint[] {
  const { cleanPoints, table, totalArcLength } = arcTable
  const n = cleanPoints.length

  // Step 3 & 4: maxAnglePerStepDeg 指定時は距離・角度の適応サンプリングを実行
  const maxAngleDeg = options?.maxAnglePerStepDeg ?? 0
  if (maxAngleDeg > 0) {
    const maxAngleRad = (maxAngleDeg * Math.PI) / 180
    const effectiveStep =
      options?.enableMinSteps && minSteps > 1
        ? Math.min(stepLength, totalArcLength / minSteps)
        : stepLength

    // 終端直前の極小セグメント抑止に使う許容最小距離を算出する。
    // enableMinSteps 時は短縮後の effectiveStep を基準にすることで、短い線でも必要分割数を損なわないようにする。
    const rawMinEndStepRatio = options?.minEndStepRatio ?? DEFAULT_MIN_END_STEP_RATIO
    const clampedMinEndStepRatio = Math.max(0, Math.min(MAX_MIN_END_STEP_RATIO, rawMinEndStepRatio))
    const minEndDistance = Math.max(
      MIN_POINT_DISTANCE_EPSILON,
      effectiveStep * clampedMinEndStepRatio
    )
    // 終点追加前（result の中間点間引き後）に最低限維持する点数（総点数 >= minSteps + 1 を保証するための下限）
    const minPointsBeforeEnd = options?.enableMinSteps ? Math.max(1, minSteps) : 1

    const result: PointerRawPoint[] = [{ ...cleanPoints[0] }]
    let lastS = 0
    let lastAngle = 0

    for (let i = 0; i < table.length - 1; i++) {
      const curr = table[i]
      const next = table[i + 1]
      const ds = next.s - curr.s
      const da = next.cumAngle - curr.cumAngle

      while (true) {
        const targetS = lastS + effectiveStep
        const targetA = lastAngle + maxAngleRad
        const hitS = next.s >= targetS - TABLE_PARAMETER_EPSILON && ds > TABLE_PARAMETER_EPSILON
        const hitA = next.cumAngle >= targetA - TABLE_PARAMETER_EPSILON && da > TABLE_PARAMETER_EPSILON

        if (!hitS && !hitA) {
          break
        }

        const fracS = hitS ? Math.max(0, Math.min(1, (targetS - curr.s) / ds)) : Infinity
        const fracA = hitA ? Math.max(0, Math.min(1, (targetA - curr.cumAngle) / da)) : Infinity
        const frac = Math.min(fracS, fracA)

        const sampleS = curr.s + ds * frac
        const sampleAngle = curr.cumAngle + da * frac

        // 終点までの残余弧長が minEndDistance 未満の位置は余りセグメント生成を避けるためサンプリングしない。
        // ただし enableMinSteps 指定で必要分割数にまだ達していない間は最小下限のみを適用し、分割数保証を優先する。
        const remainingArcThreshold =
          !options?.enableMinSteps || result.length >= minSteps
            ? Math.max(MIN_REMAINING_ARC_LENGTH_EPSILON, minEndDistance)
            : MIN_REMAINING_ARC_LENGTH_EPSILON
        if (totalArcLength - sampleS < remainingArcThreshold) {
          break
        }

        const pt = evaluateArcTableSample(arcTable, curr, next, frac)
        const prevPt = result[result.length - 1]
        if (Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y) >= MIN_POINT_DISTANCE_EPSILON) {
          result.push(pt)
        }

        lastS = sampleS
        lastAngle = sampleAngle

        if (frac >= 1 - TABLE_PARAMETER_EPSILON) {
          break
        }
      }
    }

    const lastClean = cleanPoints[n - 1]
    // 角度トリガーやカーブ屈曲によって弧長条件をすり抜けた直前近接点も、
    // minPointsBeforeEnd（始点および最小分割数）を下回らない範囲で間引き、終端のユークリッド距離を確保する。
    while (result.length > minPointsBeforeEnd) {
      const prevOut = result[result.length - 1]
      if (Math.hypot(lastClean.x - prevOut.x, lastClean.y - prevOut.y) < minEndDistance) {
        result.pop()
      } else {
        break
      }
    }

    // 終点座標は必ず厳密に保持する（直前点とほぼ同位置の場合のみ直前点を終点で上書き置換する）
    const prevOut = result[result.length - 1]
    if (
      result.length === 1 ||
      Math.hypot(lastClean.x - prevOut.x, lastClean.y - prevOut.y) >= MIN_POINT_DISTANCE_EPSILON
    ) {
      result.push({ ...lastClean })
    } else {
      result[result.length - 1] = { ...lastClean }
    }
    return result
  }

  // 従来の厳密な等間隔サンプリング
  const numSteps = Math.max(minSteps, Math.round(totalArcLength / stepLength))
  const actualStep = totalArcLength / numSteps

  const result: PointerRawPoint[] = new Array(numSteps + 1)
  result[0] = { ...cleanPoints[0] }
  result[numSteps] = { ...cleanPoints[n - 1] }

  let tableIdx = 0
  const tableLen = table.length

  for (let k = 1; k < numSteps; k++) {
    const targetS = k * actualStep

    while (tableIdx < tableLen - 2 && table[tableIdx + 1].s < targetS) {
      tableIdx++
    }

    const curr = table[tableIdx]
    const next = table[tableIdx + 1]
    const segDiff = next.s - curr.s
    const frac = segDiff > TABLE_PARAMETER_EPSILON ? (targetS - curr.s) / segDiff : 0

    result[k] = evaluateArcTableSample(arcTable, curr, next, frac)
  }

  return result
}

/**
 * Catmull-Rom スプライン補間を行い、弧長パラメータ化によって等間隔にリサンプリングした点列を返す。
 *
 * @param points 入力点列
 * @param options 補間・リサンプリングオプション
 * @returns 等間隔に補間された点列
 */
export function interpolateCatmullRom(
  points: readonly PointerRawPoint[],
  options?: CatmullRomInterpolationOptions
): PointerRawPoint[] {
  const cleanPoints = deduplicatePoints(points)
  const n = cleanPoints.length

  if (n <= 1) {
    return cleanPoints
  }

  const stepLength = Math.max(0.5, options?.stepLength ?? DEFAULT_INTERPOLATION_STEP_LENGTH)
  const hasBoundaryControl = Boolean(options?.leadInPoint || options?.leadOutPoint)
  const useDirectTwoPointFastPath =
    n === 2 &&
    !hasBoundaryControl &&
    !options?.stepLengthResolver &&
    (options?.subdivisionMode ?? 'fixed') === 'fixed'

  // 2点のみ・固定細分化かつ境界制御点・動的解決がない場合は直線として高速等間隔サンプリング
  if (useDirectTwoPointFastPath) {
    const p0 = cleanPoints[0]
    const p1 = cleanPoints[1]
    const totalDist = Math.hypot(p1.x - p0.x, p1.y - p0.y)
    if (totalDist < MIN_POINT_DISTANCE_EPSILON) {
      return [{ ...p0 }]
    }

    const minSteps = resolveMinSteps(totalDist, stepLength, options)
    const numSteps = Math.max(minSteps, Math.round(totalDist / stepLength))
    const result: PointerRawPoint[] = [{ ...p0 }]
    for (let k = 1; k < numSteps; k++) {
      const u = k / numSteps
      result.push(
        interpolatePointAttributes(
          p0,
          p1,
          { x: lerp(p0.x, p1.x, u), y: lerp(p0.y, p1.y, u) },
          u
        )
      )
    }
    result.push({ ...p1 })
    return result
  }

  const arcTable = buildCatmullRomArcTable(cleanPoints, options)
  return resampleCatmullRomArcTable(arcTable, options)
}
