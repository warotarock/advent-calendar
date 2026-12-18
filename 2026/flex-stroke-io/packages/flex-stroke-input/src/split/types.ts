import { DetectedCorner } from '../geometry/types'
import { PointerRawPoint } from '../types'

/**
 * ストローク分割の結果
 */
export interface StrokeSplitResult {
  /** 分割後のストローク配列 */
  strokes: PointerRawPoint[][]
  /** 検出された角の一覧（デバッグ・可視化用） */
  corners: DetectedCorner[]
}
