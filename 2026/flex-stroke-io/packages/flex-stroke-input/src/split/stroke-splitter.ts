import { getDeviceScale } from '../common/scale'
import { detectCorners } from '../geometry/corner-detector'
import { StrokeSplitOptions } from '../geometry/types'
import { PointerRawPoint } from '../types'
import { StrokeSplitResult } from './types'

/**
 * 90度以上の角でストロークを検出し、交点推定または角頂点を統合して分割する
 * - 単一頂点角: 実測頂点でストロークを2分割
 * - 複数頂点角: 角クラスタを推定交点に統合して分割
 *
 * @param points 分割対象の単一ストローク点列
 * @param options 分割オプション
 * @returns 分割後のストローク群および検出角一覧
 */
export function splitStrokeAtCorners(
  points: readonly PointerRawPoint[],
  options?: StrokeSplitOptions
): StrokeSplitResult {
  const count = points.length
  if (count < 3) {
    return {
      strokes: [points.length > 0 ? [...points] : []],
      corners: [],
    }
  }

  const pointerType = points[0]?.pointerType
  const baseScale = getDeviceScale(pointerType, options?.deviceScaleOptions)

  const corners = detectCorners(points, baseScale, options)
  if (corners.length === 0) {
    return {
      strokes: [[...points]],
      corners: [],
    }
  }

  const resultStrokes: PointerRawPoint[][] = []
  let currentStroke: PointerRawPoint[] = []
  let readIdx = 0

  for (const corner of corners) {
    if (corner.cornerType === 'single-vertex') {
      // 単一頂点角: その実測頂点で正確に分割
      for (let i = readIdx; i <= corner.startIndex; i++) {
        currentStroke.push(points[i])
      }
      resultStrokes.push(currentStroke)

      // 次のストロークをその実測頂点から開始
      currentStroke = [points[corner.startIndex]]
      readIdx = corner.startIndex + 1
    } else {
      // 複数頂点角: 角クラスタ [startIndex, endIndex] を 推定交点 (cornerPoint) に統合
      for (let i = readIdx; i < corner.startIndex; i++) {
        currentStroke.push(points[i])
      }
      currentStroke.push(corner.cornerPoint)
      resultStrokes.push(currentStroke)

      // 次のストロークを cornerPoint から開始し、クラスタ終了点の次から後続点を追加
      currentStroke = [corner.cornerPoint]
      readIdx = corner.endIndex + 1
    }
  }

  // 最後の角以降の残りの点を追加
  for (let i = readIdx; i < count; i++) {
    currentStroke.push(points[i])
  }

  if (currentStroke.length > 0) {
    resultStrokes.push(currentStroke)
  }

  return {
    strokes: resultStrokes,
    corners,
  }
}

/**
 * ストローク分割処理クラス
 */
export class StrokeSplitter {
  public options: StrokeSplitOptions

  constructor(options: StrokeSplitOptions = {}) {
    this.options = { ...options }
  }

  split(points: readonly PointerRawPoint[]): StrokeSplitResult {
    return splitStrokeAtCorners(points, this.options)
  }
}
