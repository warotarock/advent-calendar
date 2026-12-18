import { PointerRawPoint } from 'flex-stroke-input'
import { RGBAColor, StrokeInput, StrokePointInput } from 'flex-stroke-render'

/**
 * プレイグラウンドUI上で編集する1頂点のデータ構造
 */
export interface EditableStrokePoint {
  x: number
  y: number
  /** ストローク半径（lineWidth = radius * 2） */
  radius: number
  /** 頂点個別のエッジぼかし幅 */
  smudgeRadius: number
  /** 頂点の不透明度 (0.0 - 1.0) */
  alpha: number
}

/**
 * JSON パース・検証のオプション
 */
export interface ValidateStrokePointsOptions {
  /** 期待する頂点数（指定時は頂点数が一致しない場合エラーとする） */
  expectedLength?: number
  /** 最小頂点数（デフォルト: 2） */
  minLength?: number
}

/**
 * JSON パース・検証の結果型
 */
export type ParseStrokePointsResult =
  | { ok: true; points: EditableStrokePoint[] }
  | { ok: false; error: string }

/**
 * 編集用頂点リストを整形された JSON 文字列へシリアライズする
 */
export function serializeStrokePointsToJson(points: EditableStrokePoint[]): string {
  const rounded = points.map((p) => ({
    x: Number(p.x.toFixed(1)),
    y: Number(p.y.toFixed(1)),
    radius: Number(p.radius.toFixed(2)),
    smudgeRadius: Number(p.smudgeRadius.toFixed(2)),
    alpha: Number(p.alpha.toFixed(2)),
  }))
  return JSON.stringify(rounded, null, 2)
}

/**
 * JSON テキストをパースし、ストローク頂点配列として妥当かどうかを検証する
 */
export function parseAndValidateStrokePointsJson(
  jsonText: string,
  options?: ValidateStrokePointsOptions
): ParseStrokePointsResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON'
    return { ok: false, error: `JSON構文エラー: ${msg}` }
  }

  if (!Array.isArray(parsed)) {
    return { ok: false, error: 'ルート要素は頂点オブジェクトの配列（[...]）である必要があります。' }
  }

  const minLength = options?.minLength ?? 2
  if (parsed.length < minLength) {
    return { ok: false, error: `頂点数は最低 ${minLength} 個以上必要です（現在: ${parsed.length} 個）。` }
  }

  if (options?.expectedLength !== undefined && parsed.length !== options.expectedLength) {
    return {
      ok: false,
      error: `頂点数は ${options.expectedLength} 個である必要があります（入力: ${parsed.length} 個）。`,
    }
  }

  const resultPoints: EditableStrokePoint[] = []

  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i]
    if (typeof item !== 'object' || item === null) {
      return { ok: false, error: `頂点[${i}] がオブジェクトではありません。` }
    }

    const rec = item as Record<string, unknown>

    const x = rec.x
    const y = rec.y
    const radius = rec.radius
    const smudgeRadius = rec.smudgeRadius ?? 0
    const alpha = rec.alpha ?? 1

    if (typeof x !== 'number' || !Number.isFinite(x)) {
      return { ok: false, error: `頂点[${i}].x は有限な数値である必要があります。` }
    }
    if (typeof y !== 'number' || !Number.isFinite(y)) {
      return { ok: false, error: `頂点[${i}].y は有限な数値である必要があります。` }
    }
    if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0) {
      return { ok: false, error: `頂点[${i}].radius は 0 より大きい数値である必要があります。` }
    }
    if (typeof smudgeRadius !== 'number' || !Number.isFinite(smudgeRadius) || smudgeRadius < 0) {
      return { ok: false, error: `頂点[${i}].smudgeRadius は 0 以上の数値である必要があります。` }
    }
    if (typeof alpha !== 'number' || !Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
      return { ok: false, error: `頂点[${i}].alpha は 0.0 ～ 1.0 の数値である必要があります。` }
    }

    resultPoints.push({
      x,
      y,
      radius,
      smudgeRadius,
      alpha,
    })
  }

  return { ok: true, points: resultPoints }
}

/**
 * EditableStrokePoint の配列から flex-stroke-render 用の StrokeInput オブジェクトに変換する
 */
export function toStrokeInput(
  points: EditableStrokePoint[],
  color: RGBAColor = [0.12, 0.16, 0.23, 1.0],
  nibStyleSeed = 0.0
): StrokeInput {
  const strokePoints: StrokePointInput[] = points.map((p) => ({
    location: [p.x, p.y, 0.0],
    lineWidth: p.radius * 2.0,
    smudgeRadius: p.smudgeRadius,
    alpha: p.alpha,
  }))

  return {
    points: strokePoints,
    color,
    nibStyleSeed,
  }
}

export interface RawStrokeEntry {
  points: PointerRawPoint[]
  /** 入力時のビューポートズーム倍率（省略時は 1.0 扱い） */
  viewScale?: number
}

export type ParseRawStrokesResult =
  | { ok: true; strokes: RawStrokeEntry[] }
  | { ok: false; error: string }

/**
 * 生ポインタ入力ストローク配列（RawStrokeEntry[]）を JSON 文字列にシリアライズする
 */
export function serializeRawStrokesToJson(strokes: readonly RawStrokeEntry[]): string {
  return JSON.stringify(strokes, null, 2)
}

function parseRawPointsArray(
  rawStroke: unknown[],
  strokeIndex: number
): { ok: true; points: PointerRawPoint[] } | { ok: false; error: string } {
  const strokePoints: PointerRawPoint[] = []
  for (let i = 0; i < rawStroke.length; i++) {
    const item = rawStroke[i]
    if (typeof item !== 'object' || item === null) {
      return { ok: false, error: `ストローク[${strokeIndex}][${i}] がオブジェクトではありません。` }
    }

    const rec = item as Record<string, unknown>
    const x = rec.x
    const y = rec.y
    const pressure = rec.pressure ?? 0.5
    const timestamp = rec.timestamp ?? i * 16

    if (typeof x !== 'number' || !Number.isFinite(x)) {
      return { ok: false, error: `ストローク[${strokeIndex}][${i}].x は有限な数値である必要があります。` }
    }
    if (typeof y !== 'number' || !Number.isFinite(y)) {
      return { ok: false, error: `ストローク[${strokeIndex}][${i}].y は有限な数値である必要があります。` }
    }
    if (typeof pressure !== 'number' || !Number.isFinite(pressure) || pressure < 0 || pressure > 1) {
      return {
        ok: false,
        error: `ストローク[${strokeIndex}][${i}].pressure は 0.0 ～ 1.0 の数値である必要があります。`,
      }
    }
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
      return {
        ok: false,
        error: `ストローク[${strokeIndex}][${i}].timestamp は有限な数値である必要があります。`,
      }
    }

    const pt: PointerRawPoint = {
      x,
      y,
      pressure,
      timestamp,
    }

    if (rec.tiltX !== undefined) {
      if (typeof rec.tiltX !== 'number' || !Number.isFinite(rec.tiltX)) {
        return { ok: false, error: `ストローク[${strokeIndex}][${i}].tiltX は有限な数値である必要があります。` }
      }
      pt.tiltX = rec.tiltX
    }

    if (rec.tiltY !== undefined) {
      if (typeof rec.tiltY !== 'number' || !Number.isFinite(rec.tiltY)) {
        return { ok: false, error: `ストローク[${strokeIndex}][${i}].tiltY は有限な数値である必要があります。` }
      }
      pt.tiltY = rec.tiltY
    }

    if (rec.pointerType !== undefined) {
      if (rec.pointerType !== 'mouse' && rec.pointerType !== 'pen' && rec.pointerType !== 'touch') {
        return {
          ok: false,
          error: `ストローク[${strokeIndex}][${i}].pointerType は 'mouse' | 'pen' | 'touch' のいずれかである必要があります。`,
        }
      }
      pt.pointerType = rec.pointerType
    }

    strokePoints.push(pt)
  }

  return { ok: true, points: strokePoints }
}

/**
 * JSON テキストをパースし、生ポインタ入力ストローク配列（RawStrokeEntry[] または PointerRawPoint[][]）として検証・正規化する
 */
export function parseAndValidateRawStrokesJson(jsonText: string): ParseRawStrokesResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON'
    return { ok: false, error: `JSON構文エラー: ${msg}` }
  }

  if (!Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'ルート要素はストローク配列（[{ points: [...], viewScale?: 1 }, ...]）である必要があります。',
    }
  }

  const strokes: RawStrokeEntry[] = []

  for (let s = 0; s < parsed.length; s++) {
    const entry = parsed[s]

    // 後方互換: 配列（PointerRawPoint[]）形式も許容する
    if (Array.isArray(entry)) {
      const ptsRes = parseRawPointsArray(entry, s)
      if (!ptsRes.ok) return ptsRes
      strokes.push({ points: ptsRes.points })
      continue
    }

    if (typeof entry !== 'object' || entry === null) {
      return { ok: false, error: `ストローク[${s}] がオブジェクトまたは配列ではありません。` }
    }

    const rec = entry as Record<string, unknown>
    if (!Array.isArray(rec.points)) {
      return { ok: false, error: `ストローク[${s}].points は配列である必要があります。` }
    }

    let viewScale: number | undefined
    if (rec.viewScale !== undefined) {
      if (typeof rec.viewScale !== 'number' || !Number.isFinite(rec.viewScale) || rec.viewScale <= 0) {
        return { ok: false, error: `ストローク[${s}].viewScale は 0 より大きい数値である必要があります。` }
      }
      viewScale = rec.viewScale
    }

    const ptsRes = parseRawPointsArray(rec.points, s)
    if (!ptsRes.ok) return ptsRes

    strokes.push({
      points: ptsRes.points,
      ...(viewScale !== undefined ? { viewScale } : {}),
    })
  }

  return { ok: true, strokes }
}
