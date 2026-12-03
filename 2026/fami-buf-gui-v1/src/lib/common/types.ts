export interface BlockCoord {
  bx: number;
  by: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface DirtyStats {
  totalBlocks: number;
  dirtyBlocks: number;
  skipRatePercent: number;
  flushTimeMs: number;
}

export interface PointerBlockEvent {
  bx: number;
  by: number;
  button: number;
}

/**
 * 値またはリアクティブなゲッター関数を受け取るための型
 */
export type Bindable<T> = T | (() => T);
