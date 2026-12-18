import { PointerRawPoint } from '../types'

/**
 * 点列の各頂点におけるストローク始点からの累積沿面距離（弧長）を算出する
 */
export function computeCumulativeArcLengths(points: readonly PointerRawPoint[]): number[] {
  const count = points.length
  if (count === 0) {
    return []
  }

  const lengths = new Array<number>(count)
  lengths[0] = 0

  for (let i = 1; i < count; i++) {
    const dx = points[i].x - points[i - 1].x
    const dy = points[i].y - points[i - 1].y
    lengths[i] = lengths[i - 1] + Math.hypot(dx, dy)
  }

  return lengths
}
