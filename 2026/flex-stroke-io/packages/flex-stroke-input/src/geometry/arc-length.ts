import { PointerRawPoint } from '../types'

/**
 * 既存の累積弧長配列に対し、指定した開始インデックス以降の要素のみを増分更新する
 *
 * @param points 現在の点列
 * @param targetLengths 更新対象の累積弧長配列（インプレースで長さと値を更新）
 * @param startIndex 再計算を開始する頂点インデックス（0 以下の場合は先頭から計算）
 */
export function updateCumulativeArcLengths(
  points: readonly PointerRawPoint[],
  targetLengths: number[],
  startIndex = 0
): void {
  const count = points.length
  targetLengths.length = count
  if (count === 0) {
    return
  }

  const from = Math.max(0, Math.min(startIndex, count - 1))
  if (from === 0) {
    targetLengths[0] = 0
  }

  const loopStart = Math.max(1, from)
  for (let i = loopStart; i < count; i++) {
    const dx = points[i].x - points[i - 1].x
    const dy = points[i].y - points[i - 1].y
    targetLengths[i] = targetLengths[i - 1] + Math.hypot(dx, dy)
  }
}

/**
 * 点列の各頂点におけるストローク始点からの累積沿面距離（弧長）を算出する
 */
export function computeCumulativeArcLengths(points: readonly PointerRawPoint[]): number[] {
  const lengths: number[] = []
  updateCumulativeArcLengths(points, lengths, 0)
  return lengths
}
