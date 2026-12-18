import { PointerRawPoint } from '../types'

/**
 * 点列を受け取り変換後の点列を返す汎用処理インターフェース
 */
export interface StrokePreprocessor {
  /** アルゴリズムの一意識別子 */
  readonly id: string
  /** アルゴリズムの表示名 */
  readonly name: string
  /**
   * 点列に対して処理を実行する
   * @param points 入力点列
   * @returns 処理後の点列
   */
  process(points: readonly PointerRawPoint[]): PointerRawPoint[]
}
