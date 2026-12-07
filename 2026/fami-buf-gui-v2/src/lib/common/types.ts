export interface BlockCoord {
  bx: number;
  by: number;
}

export interface PointerCoord extends BlockCoord {
  px: number;
  py: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface DirtyRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DirtyStats {
  totalBlocks: number;
  dirtyBlocks: number;
  skipRatePercent: number;
  flushTimeMs: number;
  /** 変更ブロックの外接矩形（ピクセル座標）。変更なし時は null */
  dirtyRect: DirtyRect | null;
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
