import { float } from '../math'

/**
 * RGBAカラー値（各要素 0.0 ～ 1.0）
 */
export type RGBAColor = [r: float, g: float, b: float, a: float] | Float32Array

export type PointLocation = [x: float, y: float] | [x: float, y: float, z: float] | Float32Array | number[]

/**
 * ストロークを構成する1頂点の入力データ
 */
export interface StrokePointInput {
  /** 頂点の座標 [x, y] または [x, y, z] */
  location: PointLocation
  /** 線幅（直径） */
  lineWidth: float
  /** 頂点個別のエッジぼかし幅（省略時は 0.0） */
  smudgeRadius?: float
  /** 頂点の不透明度（省略時は 1.0） */
  alpha?: float
  /** ストローク始点からの累積距離（未計算の場合は収集時に計算可能） */
  totalLength?: float

  /** 調整中（プレビュー・編集中）の頂点座標 */
  adjustingLocation?: PointLocation
  /** 調整中の線幅 */
  adjustingLineWidth?: float
  /** セグメント手前側の描画終了位置比率 (0.0 - 1.0, デフォルト 1.0) */
  adjustingLengthFrom?: float
  /** セグメント奥側の描画開始位置比率 (0.0 - 1.0, デフォルト 0.0) */
  adjustingLengthTo?: float
}

/**
 * 1本のストロークの入力データ
 */
export interface StrokeInput {
  /** ストロークを構成する頂点の配列 */
  points: StrokePointInput[]
  /** ストロークの描画色（RGBA: 0.0 ～ 1.0）。nullの場合は描画スキップ */
  color: RGBAColor | null
  /** ペン先テクスチャの乱数シード値（省略時は 0.0） */
  nibStyleSeed?: float
  /** ストローク内の最大線幅（省略時は points から自動算出） */
  maxWidth?: float
  /** ストロークの全長（省略時は points から自動算出） */
  totalLength?: float
}

/**
 * まとめてバッファ構築・描画するストロークグループの入力データ
 */
export interface StrokeGroupInput {
  /** グループに含まれるストロークのリスト */
  lines: StrokeInput[]
}

/**
 * ストロークの頂点データをバッファへ収集する際のオプション
 */
export interface StrokeCollectOptions {
  /** 線幅に一律で乗算するバイアス倍率（デフォルト: 1.0） */
  lineWidthBiasRate?: float
  /** adjustingLocation / adjustingLineWidth 等を使用するかどうか（デフォルト: false） */
  useAdjustingLocation?: boolean
  /** ループ描画・ストローク間の接続処理を有効にするかどうか（デフォルト: false） */
  isLoopingEnabled?: boolean
  /** 急カーブでの内側ポリゴン縮退・追い越し分割を有効にするかどうか（デフォルト: true） */
  enableSharpCornerMitigation?: boolean
  /** 密な頂点の重なりを頂点統合・分割で解消するかどうか（デフォルト: true、enableSharpCornerMitigation が true の場合のみ有効） */
  enablePointMerge?: boolean
  /** 極端な鋭角でストロークを分割する折れ角閾値（度数法、デフォルト: 120.0） */
  sharpCornerSplitAngleDeg?: float
  /**
   * 統合処理後に始点・終点の端セグメントが重なっている場合に、
   * 端点を固定したまま隣接頂点（P_1 / P_{N-2}）を吸収削除する最大セグメント距離（既定: 6.0）
   */
  endpointCollapseMaxDistance?: float
}
