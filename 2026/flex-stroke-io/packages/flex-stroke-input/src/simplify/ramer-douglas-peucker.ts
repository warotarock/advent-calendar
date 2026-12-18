import { StrokePreprocessor } from '../common/types'
import { PointerRawPoint } from '../types'
import { RamerDouglasPeuckerOptions } from './types'

/**
 * Ramer–Douglas–Peucker アルゴリズムを用いて保持すべき頂点のインデックス列を返す
 *
 * @param points 入力点列
 * @param epsilon 許容誤差距離（ピクセル単位）
 * @param forcedKeepIndices 距離判定に関わらず必ず保持する頂点インデックス集合
 * @returns 保持する頂点の元配列インデックス列
 */
export function ramerDouglasPeuckerIndices(
  points: readonly PointerRawPoint[],
  epsilon: number,
  forcedKeepIndices?: ReadonlySet<number>
): number[] {
  const count = points.length
  if (count === 0) {
    return []
  }
  if (count <= 2) {
    const indices: number[] = []
    for (let i = 0; i < count; i++) {
      indices.push(i)
    }
    return indices
  }

  const epsSq = Math.max(0, epsilon) * Math.max(0, epsilon)
  const keep = new Uint8Array(count)
  keep[0] = 1
  keep[count - 1] = 1

  // 強制保持点がある場合はその点列で初期区間を分割し、必ず保持されるようにする
  const stack: number[] = []
  if (forcedKeepIndices && forcedKeepIndices.size > 0) {
    const anchors: number[] = []
    for (const idx of forcedKeepIndices) {
      if (idx > 0 && idx < count - 1) {
        keep[idx] = 1
        anchors.push(idx)
      }
    }
    if (anchors.length > 0) {
      anchors.sort((a, b) => a - b)
      let prev = 0
      for (const anchor of anchors) {
        if (anchor > prev) {
          stack.push(prev, anchor)
          prev = anchor
        }
      }
      if (prev < count - 1) {
        stack.push(prev, count - 1)
      }
    } else {
      stack.push(0, count - 1)
    }
  } else {
    // 非再帰スタックによる区間管理 [start, end]
    stack.push(0, count - 1)
  }

  while (stack.length >= 2) {
    const end = stack.pop()!
    const start = stack.pop()!

    if (end <= start + 1) {
      continue
    }

    const pStart = points[start]
    const pEnd = points[end]

    const dx = pEnd.x - pStart.x
    const dy = pEnd.y - pStart.y
    const segLenSq = dx * dx + dy * dy

    let maxIdx = -1

    if (segLenSq > 1e-9) {
      // 始点と終点が離れている場合：外積の二乗で垂直距離の二乗を比較
      let maxCrossSq = 0

      for (let i = start + 1; i < end; i++) {
        const pt = points[i]
        const cross = dx * (pStart.y - pt.y) - (pStart.x - pt.x) * dy
        const crossSq = cross * cross

        if (crossSq > maxCrossSq) {
          maxCrossSq = crossSq
          maxIdx = i
        }
      }

      if (maxIdx !== -1 && maxCrossSq > epsSq * segLenSq) {
        keep[maxIdx] = 1
        stack.push(start, maxIdx, maxIdx, end)
      }
    } else {
      // 始点と終点がほぼ一致している場合：始点からのユークリッド距離二乗で比較
      let maxDistSq = 0

      for (let i = start + 1; i < end; i++) {
        const pt = points[i]
        const distSq = (pt.x - pStart.x) * (pt.x - pStart.x) + (pt.y - pStart.y) * (pt.y - pStart.y)

        if (distSq > maxDistSq) {
          maxDistSq = distSq
          maxIdx = i
        }
      }

      if (maxIdx !== -1 && maxDistSq > epsSq) {
        keep[maxIdx] = 1
        stack.push(start, maxIdx, maxIdx, end)
      }
    }
  }

  const result: number[] = []
  for (let i = 0; i < count; i++) {
    if (keep[i] === 1) {
      result.push(i)
    }
  }

  return result
}

/**
 * Ramer–Douglas–Peucker アルゴリズムを用いて点列を間引き・単純化する
 *
 * @param points 入力点列
 * @param epsilon 許容誤差距離（ピクセル単位）
 * @param forcedKeepIndices 距離判定に関わらず必ず保持する頂点インデックス集合
 * @returns 間引き後の点列
 */
export function ramerDouglasPeucker(
  points: readonly PointerRawPoint[],
  epsilon: number,
  forcedKeepIndices?: ReadonlySet<number>
): PointerRawPoint[] {
  const indices = ramerDouglasPeuckerIndices(points, epsilon, forcedKeepIndices)
  const result: PointerRawPoint[] = new Array(indices.length)
  for (let i = 0; i < indices.length; i++) {
    result[i] = points[indices[i]]
  }
  return result
}

/**
 * Ramer–Douglas–Peucker アルゴリズムを用いた点列間引きクラス
 */
export class RamerDouglasPeuckerPreprocessor implements StrokePreprocessor {
  readonly id = 'ramer-douglas-peucker'
  readonly name = 'Ramer–Douglas–Peucker'

  public options: RamerDouglasPeuckerOptions

  constructor(options: Partial<RamerDouglasPeuckerOptions> = {}) {
    this.options = {
      epsilon: options.epsilon ?? 2.0,
    }
  }

  process(points: readonly PointerRawPoint[]): PointerRawPoint[] {
    return ramerDouglasPeucker(points, this.options.epsilon)
  }
}
