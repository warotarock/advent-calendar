import { PointerRawPoint } from '../types'

/**
 * Catmull-Rom スプラインのパラメータ化種別
 * - centripetal: α = 0.5（求心型: 急カーブでのオーバーシュートや自己交差が起きず、手書きに最適）
 * - uniform: α = 0.0（均一型: 計算は単純だが急カーブで膨らみやすい）
 * - chordal: α = 1.0（弦長型: 制御点間距離に比例したパラメータ化）
 */
export type CatmullRomCurveType = 'centripetal' | 'uniform' | 'chordal'

/**
 * セグメントごとの弧長テーブル細分化数の決定方式
 * - fixed: 全セグメントで subdivisionsPerSegment の固定分割数を使用
 * - adaptive: セグメント長と目標細分化長に応じて分割数を自動調整
 */
export type CatmullRomSubdivisionMode = 'fixed' | 'adaptive'

/**
 * 動的ステップ幅解決関数へ渡される現在位置コンテキスト
 */
export interface CatmullRomStepLengthContext {
  /** 現在の評価点（線形補間された元属性を含む） */
  point: PointerRawPoint
  /** 当該セグメント始端からの累計弧長 (px) */
  segmentArcLength: number
  /** 当該セグメントの総弧長 (px) */
  totalSegmentArcLength: number
}

/**
 * 位置ごとの目標サンプリング間隔（px）を動的に解決する関数
 */
export type CatmullRomStepLengthResolver = (context: CatmullRomStepLengthContext) => number

/**
 * Savitzky-Golay フィルタの形状適応自動調整モード
 * - off: 自動調整を行わず、指定された windowRadius / iterations をそのまま使用
 * - on-finish: 描画中（push）は基準値で増分確定し、完了時（finish）にセグメント全体から自動調整
 * - realtime: 描画中（push）もセグメントの曲率から自動調整を逐次連動（離散量子化でカーソル再計算を抑制）
 */
export type SavitzkyGolayAutoTuneMode = 'off' | 'on-finish' | 'realtime'

/**
 * ストローク形状（代表曲率半径）に応じた Savitzky-Golay パラメータ自動調整のオプション
 */
export interface SavitzkyGolayAutoTuneOptions {
  /** 自動調整モード（既定: 'off'） */
  mode?: SavitzkyGolayAutoTuneMode
  /** 自動調整時の半窓長の上限（ピクセル単位、既定: 100.0） */
  maxWindowRadius?: number
  /** 自動調整時の反復回数の上限（既定: 4） */
  maxIterations?: number
  /** 代表曲率半径に対する許容半窓長の係数（W = R * ratio、既定: 0.4） */
  curvatureRadiusRatio?: number
  /** 局所曲率の代表パーセンタイル（0.5〜1.0、既定: 0.85） */
  curvaturePercentile?: number
  /** セグメント総弧長に対する半窓長の上限比率（0 以下で無制限、既定: 0.25） */
  maxWindowArcLengthRatio?: number
  /** 'realtime' モード時の半窓長量子化ステップ（ピクセル単位、既定: 8.0） */
  realtimeQuantizeStep?: number
}

/**
 * 等間隔サンプリング点列に対する Savitzky-Golay 座標平滑化フィルタのオプション
 */
export interface SavitzkyGolayOptions {
  /** Stage 4 での Savitzky-Golay 平滑化を有効にするか（既定: false） */
  enabled?: boolean
  /** 平滑化窓の片側弧長（半窓長、ピクセル単位、既定: 24.0） */
  windowRadius?: number
  /** 局所フィットに使う多項式次数（2 または 3、既定: 3） */
  polyOrder?: number
  /**
   * フィルタ内部の等間隔サンプリング間隔（ピクセル単位）。
   * 省略時は windowRadius と目標片側サンプル数から自動算出する
   */
  sampleSpacing?: number
  /** フィルタの反復適用回数（既定: 1） */
  iterations?: number
  /** 始点・終点の座標を完全固定するか（既定: true） */
  lockEndpoints?: boolean
  /** 元の補間座標からの最大許容変位（ピクセル単位、0 以下で無制限、既定: 0） */
  maxDisplacement?: number
  /**
   * 窓内の接線方向変化角（旋回角）が大きい急カーブ・小円弧を保護するか（既定: true）
   */
  enableTurnGuard?: boolean
  /** 角度ガード有効時、SG フィルタを 100% 適用する窓内旋回角の上限（度数法、既定: 45.0） */
  fullApplyMaxTurnDeg?: number
  /** 角度ガード有効時、元形状を 100% 保持（SG 適用率 0）する窓内旋回角の下限（度数法、既定: 90.0） */
  skipMinTurnDeg?: number
  /**
   * 短線スキップ判定の倍率。セグメント総弧長が windowRadius * minArcLengthWindowRatio 未満の場合は
   * SG フィルタを適用せず元形状を保持する（0 以下で無効、既定: 2.0）
   */
  minArcLengthWindowRatio?: number
  /** ストロークの滑らかさに応じて半窓長と反復回数を自動調整する設定 */
  autoTune?: SavitzkyGolayAutoTuneOptions
}

/**
 * セグメントごとに実際に適用された Savitzky-Golay パラメータの解析情報
 */
export interface SavitzkyGolaySegmentMetrics {
  /** 実際に適用された半窓長（ワールド座標 px） */
  windowRadius: number
  /** 実際に適用された反復回数 */
  iterations: number
  /** SG フィルタが実際に適用されたか（短線スキップ等で未適用時は false） */
  applied: boolean
  /** 自動調整が反映されたか */
  autoTuned: boolean
}

/**
 * Catmull-Rom スプライン補間および等間隔リサンプリングのオプション
 */
export interface CatmullRomInterpolationOptions {
  /** 等間隔サンプリングの目標ピッチ（ピクセル単位、デフォルト: 4.0） */
  stepLength?: number
  /**
   * 適応サンプリング時に終端直前のセグメントとして許容する最小長さ比率（stepLength に対する比率、デフォルト: 0.5）。
   * 0 を指定すると極小距離判定のみを行う
   */
  minEndStepRatio?: number
  /** スプラインのパラメータ化種別（デフォルト: 'centripetal'） */
  curveType?: CatmullRomCurveType
  /**
   * 弧長テーブル構築用の1セグメントあたり内部微小分割数（デフォルト: 12）。
   * subdivisionMode が 'adaptive' かつ minSubdivisionsPerSegment 未指定時は最小分割数フォールバックとして機能する
   */
  subdivisionsPerSegment?: number
  /** 弧長テーブルの細分化方式（デフォルト: 'fixed'） */
  subdivisionMode?: CatmullRomSubdivisionMode
  /** 'adaptive' 時に1細分化セルが超えないように目指す目標最大長（px、デフォルト: 3.0） */
  maxSubdivisionLength?: number
  /** 'adaptive' 時の1セグメントあたりの最小分割数（未指定時は subdivisionsPerSegment を使用） */
  minSubdivisionsPerSegment?: number
  /** 'adaptive' 時の1セグメントあたりの最大分割数（デフォルト: 64） */
  maxSubdivisionsPerSegment?: number
  /** 位置ごとの目標サンプリング間隔（px）を動的に解決する関数（指定時は累積位相の等位相再配分でサンプリング） */
  stepLengthResolver?: CatmullRomStepLengthResolver
  /** 1ステップあたりの最大許容偏向角（度数法）。指定時は距離または角度のいずれかに達した時点で分割し、小さな円弧の潰れを防ぐ */
  maxAnglePerStepDeg?: number
  /** 短いストロークでも最小分割数を保証するかどうか（デフォルト: false） */
  enableMinSteps?: boolean
  /** enableMinSteps が true のときの最小分割数、または長さ比率に応じた適応モード（デフォルト: 'adaptive'） */
  minSteps?: number | 'adaptive'
  /** 始端の接続境界仮想制御点（先行セグメントの末尾手前点などを指定し、境界のC1連続性を担保） */
  leadInPoint?: { x: number; y: number }
  /** 終端の接続境界仮想制御点（後続セグメントの始点先手前点などを指定し、境界のC1連続性を担保） */
  leadOutPoint?: { x: number; y: number }
  /**
   * 弧長テーブルの均等再サンプル点列へ適用する Savitzky-Golay 座標平滑化オプション。
   * 有効時は最終リサンプリング前に等間隔点で平滑化を行い、'fixed' / 'width-adaptive' の両方式で一貫した結果を得る
   */
  savitzkyGolay?: SavitzkyGolayOptions
}
