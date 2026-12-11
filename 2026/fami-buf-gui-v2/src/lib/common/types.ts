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

/**
 * 関数呼び出しで現在値を取得し、変更時に再描画を自動予約する状態オブジェクト
 */
export interface UiState<T> {
  /** 現在の値を取得する */
  (): T;
  /** 新しい値を設定し、値が変化した場合は再描画を予約する */
  set(nextValue: T): void;
  /** 現在値を受け取る更新関数で新しい値を算出し、変化した場合は再描画を予約する */
  update(updater: (prev: T) => T): void;
}
