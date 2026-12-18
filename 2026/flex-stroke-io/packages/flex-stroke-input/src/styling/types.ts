import { PointerRawPoint } from '../types'
import { BezierProfileControlPoints, BezierTaperPreset } from './bezier-profile'

/**
 * 入り抜き長さの指定単位
 * - 'px': 固定ピクセル（沿面距離）
 * - 'ratio': ストローク全長に対する比率（0.0 ～ 1.0）
 */
export type TaperLengthUnit = 'px' | 'ratio'

/**
 * 入り抜きプロファイルの算出方式
 * - 'taper': 入り長・抜き長と smoothstep による台形型プロファイル
 * - 'bezier': 3次ベジエ曲線（4制御点）の逆引き補間によるプロファイル
 */
export type StrokeProfileMode = 'taper' | 'bezier'

/**
 * 入り抜き調整用係数および最終描画スタイル属性を保持する拡張点データ
 */
export interface StrokeStyledPoint extends PointerRawPoint {
  /** 前段階プロセスで算出された太さ（幅）調整係数（0.0 ～ 1.0） */
  widthFactor?: number
  /** 前段階プロセスで算出された不透明度調整係数（0.0 ～ 1.0） */
  opacityFactor?: number
  /** 太さ反映プロセスで算出された最終線幅（直径 px） */
  lineWidth?: number
  /** 不透明度反映プロセスで算出された最終不透明度（0.0 ～ 1.0） */
  opacity?: number
}

/**
 * 入り抜きプロファイル正規化のオプション
 */
export interface PlateauPressureOptions {
  /** 入り抜き処理を有効にするかどうか（false の場合はバイパス、デフォルト: true） */
  enabled?: boolean
  /** 入り抜きプロファイルの算出方式（デフォルト: 'taper'） */
  profileMode?: StrokeProfileMode
  /** ベジエ方式時のプリセット種別（デフォルト: 'fatten_middle'） */
  bezierPreset?: BezierTaperPreset
  /** ベジエ方式時のカスタム4制御点（指定時は bezierPreset より優先） */
  bezierControlPoints?: BezierProfileControlPoints
  /** 入り抜き長さの指定単位（デフォルト: 'px'） */
  taperLengthUnit?: TaperLengthUnit
  /** 入り区間の長さ（沿面距離 px、デフォルト: 40.0） */
  taperInLength?: number
  /** 抜き区間の長さ（沿面距離 px、デフォルト: 40.0） */
  taperOutLength?: number
  /** 入り区間の全長に対する比率（0.0 ～ 1.0、taperLengthUnit === 'ratio' 時に使用、デフォルト: 0.2） */
  taperInRatio?: number
  /** 抜き区間の全長に対する比率（0.0 ～ 1.0、taperLengthUnit === 'ratio' 時に使用、デフォルト: 0.2） */
  taperOutRatio?: number
  /** 始端・終端の最小筆圧（0.0 ～ 1.0、デフォルト: 0.05）。taperInStartPressure / taperOutEndPressure のフォールバックとしても機能 */
  minPressure?: number
  /** 入りの開始筆圧（0.0 ～ 1.0、省略時は minPressure を使用） */
  taperInStartPressure?: number
  /** 抜きの終了筆圧（0.0 ～ 1.0、省略時は minPressure を使用） */
  taperOutEndPressure?: number
  /** 中間部（プラトー）の平坦化・安定化強度（0.0 ～ 1.0、デフォルト: 0.85） */
  plateauStrength?: number
  /** 中盤の目標代表筆圧を算出するパーセンタイル位置（0.0 ～ 1.0、デフォルト: 0.85） */
  plateauPercentile?: number
}

/**
 * 単一ストロークに対する入り抜きプロファイル正規化の実行結果
 */
export interface PlateauPressureResult<T> {
  /** 処理後の点列 */
  points: T[]
  /** 入り抜き正規化が実際に適用されたかどうか */
  applied: boolean
}

/**
 * 分割ストロークグループに対する入り抜きプロファイル正規化の実行結果
 */
export interface StrokeGroupPlateauResult<T> {
  /** 処理後のストローク配列（各セグメントの境界は維持される） */
  strokes: T[][]
  /** 入り抜き正規化が実際に適用されたかどうか */
  applied: boolean
}

/**
 * 太さ（直径）反映プロセスのオプション
 */
export interface ApplyWidthOptions {
  /** 筆圧および入り抜き係数を太さへ反映するか（false の場合は baseLineWidth 均一、デフォルト: true） */
  enabled?: boolean
  /** 基準となる線幅（直径 px） */
  baseLineWidth: number
  /** 平滑化後の元筆圧（point.pressure）を太さに乗算するか（デフォルト: true） */
  usePressure?: boolean
  /** 前段階で算出した widthFactor を太さに乗算するか（デフォルト: true） */
  useProfileFactor?: boolean
  /** 短いストロークで全長と太さの比率を保つスケーリングを行うか（デフォルト: true） */
  enableShortStrokeScaling?: boolean
  /** 短いストロークスケーリングのしきい値倍率（全長 < baseLineWidth * ratio 時に縮小、デフォルト: 3.0） */
  shortStrokeLengthWidthRatio?: number
}

/**
 * 不透明度反映プロセスのオプション
 */
export interface ApplyOpacityOptions {
  /** 筆圧および入り抜き係数を不透明度へ反映するか（false の場合は baseOpacity 均一、デフォルト: false） */
  enabled?: boolean
  /** 基準となる不透明度（0.0 ～ 1.0） */
  baseOpacity: number
  /** 平滑化後の元筆圧（point.pressure）を不透明度に乗算するか（デフォルト: true） */
  usePressure?: boolean
  /** 前段階で算出した opacityFactor を不透明度に乗算するか（デフォルト: true） */
  useProfileFactor?: boolean
}
