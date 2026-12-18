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
 * 曲線上の評価点に応じた目標サンプリング間隔（px）を返すコールバック関数
 */
export type CatmullRomStepLengthResolver = (context: CatmullRomStepLengthContext) => number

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
}
