import { DeviceScaleOptions } from '../common/scale'
import { ArcFivePointCornerOptions } from '../geometry/types'

/**
 * 角保護設定のオプション
 */
export interface StrokeSmoothingCornerProtectionOptions {
  /** 5点幾何モデルによる角保護を有効にするか（デフォルト: true） */
  enabled?: boolean
  /** 保護角を跨ぐ近傍点の混合を遮断するか（デフォルト: true） */
  blockAcrossBarriers?: boolean
  /** スムージング保護の減衰開始角（度数法） */
  protectStartAngleDeg?: number
  /** スムージング完全保護角（度数法） */
  protectFullAngleDeg?: number
  /** 角分割閾値との連動上限（指定時は protectFullAngleDeg をこの値以下にクランプ） */
  minCornerAngleDeg?: number
  /** 5点幾何モデルの詳細オプション */
  arcFivePoint?: ArcFivePointCornerOptions
}

/**
 * 弧長ベース座標スムージングのオプション
 */
export interface StrokeSmoothingOptions {
  /** 座標スムージングを有効にするか（パイプライン既定: false） */
  enabled?: boolean
  /** 空間的な影響半径の標準偏差（ストローク沿面距離 px、デフォルト: 6.0） */
  spatialSigma?: number
  /** 空間探索を打ち切る距離倍率（spatialSigma に対する倍率、デフォルト: 2.5） */
  cutoffSigmaMultiplier?: number
  /** Taubin スムージングの縮小係数 λ（0 < λ < 1、デフォルト: 0.5） */
  taubinLambda?: number
  /** Taubin スムージングの膨張係数 μ（μ < -λ、デフォルト: -0.53） */
  taubinMu?: number
  /** Taubin 反復回数（デフォルト: 2） */
  iterations?: number
  /** 元の入力座標からの最大許容変位（ピクセル、0 以下で無制限、デフォルト: 2.5） */
  maxDisplacement?: number
  /** 始点・終点の座標を完全固定するか（デフォルト: true） */
  lockEndpoints?: boolean
  /** 事前計算済みの保護強度（0.0 ～ 1.0）配列（省略時は内部で算出） */
  protectionWeights?: readonly number[]
  /** 事前計算済みの遮断境界インデックス配列（省略時は内部で算出） */
  barrierIndices?: readonly number[]
  /** 移動を完全に禁止する追加固定頂点インデックス集合（インクリメンタル確定境界など） */
  lockedIndices?: ReadonlySet<number>
  /** 角保護オプション */
  cornerProtection?: StrokeSmoothingCornerProtectionOptions
  /** 基準スケール算出オプション */
  deviceScaleOptions?: DeviceScaleOptions
}
