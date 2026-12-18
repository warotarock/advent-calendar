/**
 * ポインタ入力イベントの種類
 */
export type PointerStrokeEventType = 'down' | 'move' | 'up' | 'cancel'

/**
 * ポインタ入力から取得される生の入力点データ
 */
export interface PointerRawPoint {
  /** X座標 */
  x: number
  /** Y座標 */
  y: number
  /** 筆圧 (0.0 ～ 1.0) */
  pressure: number
  /** タイムスタンプ (ミリ秒) */
  timestamp: number
  /** チルト角X (度数法, -90 ～ 90) */
  tiltX?: number
  /** チルト角Y (度数法, -90 ～ 90) */
  tiltY?: number
  /** ポインタの種類 */
  pointerType?: 'mouse' | 'pen' | 'touch'
}
