import { DeviceScaleOptions } from '../common/scale'
import { DetectedCorner, GeometricCornerCluster, StrokeSplitOptions } from '../geometry/types'
import {
  CatmullRomInterpolationOptions,
  SavitzkyGolaySegmentMetrics,
} from '../interpolate/types'
import { BilateralPressureFilterOptions } from '../pressure/types'
import { StrokeSmoothingOptions } from '../smoothing/types'
import {
  ApplyOpacityOptions,
  ApplyWidthOptions,
  PlateauPressureOptions,
  StrokeStyledPoint,
} from '../styling/types'
import { PointerRawPoint } from '../types'

/** デフォルトの RDP 許容誤差 ε（ピクセル単位） */
export const DEFAULT_INCREMENTAL_RDP_EPSILON = 2.0

/** デフォルトの空間的確定ウィンドウ長（アーク長ピクセル単位） */
export const DEFAULT_COMMIT_WINDOW_LENGTH = 100.0

/** 空間的確定ウィンドウ長に対するデフォルトの最小前進ステップ比率 */
export const DEFAULT_MIN_COMMIT_STEP_RATIO = 0.4

/** 最小前進ステップ距離の下限（ピクセル単位） */
export const MIN_COMMIT_STEP_DISTANCE_LOWER_BOUND = 0.2

/** 太さ連動サンプリング時の線幅（スタンプ直径）に対する既定の間隔比率（15%） */
export const DEFAULT_WIDTH_STEP_RATIO = 0.15

/** 太さ連動サンプリング時の最小間隔下限の既定値（ピクセル単位） */
export const DEFAULT_MIN_WIDTH_ADAPTIVE_STEP_LENGTH = 5.0

/**
 * Stage 4（曲線生成・リサンプリング）におけるサンプリング間隔の決定方式
 * - fixed: 固定 stepLength（および maxAnglePerStepDeg）に基づくサンプリング
 * - width-adaptive: 入り抜き・筆圧・短線スケーリングを含む線幅に応じた動的位相サンプリング
 */
export type StrokeInterpolationSpacingMode = 'fixed' | 'width-adaptive'

/**
 * ストロークパイプラインの進行状態（インクリメンタル確定処理の境界と生点列を保持）
 */
export interface StrokePipelineState {
  /** ストローク開始時からの生入力点列 */
  rawPoints: PointerRawPoint[]

  /** 現在動的RDPを適用している開始位置の生点列インデックス */
  activeStartIndex: number

  /** 確定済み区間の単純化キーポイント列 */
  fixedKeyPoints: PointerRawPoint[]

  /** 確定した角（コーナー）情報一覧 */
  committedCorners: DetectedCorner[]

  /** 確定済み区間の平滑化済み点列キャッシュ（インクリメンタル確定用） */
  committedSmoothedPoints?: PointerRawPoint[]

  /** Stage 1 平滑化点列のインプレース増分更新バッファ */
  smoothedPointsBuffer?: PointerRawPoint[]

  /** 確定済み区間の角保護クラスタキャッシュ（可視化・インクリメンタル統合用） */
  committedProtectionClusters?: GeometricCornerCluster[]

  /** Stage 2〜Stage 4 の確定インデックス（カーソル）進行状態 */
  stageCursor?: unknown
}

/**
 * Stage 1（座標整形・単純化）のインクリメンタル確定制御オプション
 */
export interface StrokePipelineIncrementalOptions {
  /** インクリメンタル確定を有効にするか（false の場合は全体一括 RDP として動作、デフォルト: true） */
  enabled?: boolean

  /** 空間的確定ウィンドウのアーク長（デフォルト: 100.0） */
  commitWindowLength?: number

  /**
   * 空間的確定ウィンドウ判定において開始位置を前進させる最小ステップ距離（ピクセル単位）。
   * 未指定時は commitWindowLength * minCommitStepRatio から算出されます。
   */
  minCommitStepDistance?: number

  /**
   * minCommitStepDistance 未指定時に使用する、commitWindowLength に対する最小ステップ比率（デフォルト: 0.4）
   */
  minCommitStepRatio?: number

  /** 角検出による即時確定を有効にするか（デフォルト: true） */
  enableCornerCommit?: boolean

  /** 空間的確定ウィンドウによる順次確定を有効にするか（デフォルト: true） */
  enableWindowCommit?: boolean

  /** デバイススケール判定のオプション */
  deviceScaleOptions?: DeviceScaleOptions
}

/**
 * 全ステージ統合ストロークパイプラインのオプション
 */
export interface StrokePipelineOptions {
  /** Stage 1（座標整形・単純化）前段: 角保護付き弧長ベース座標スムージング（既定: 無効） */
  smoothing?: StrokeSmoothingOptions

  /** Stage 1（座標整形・単純化）: 頂点間引き（RDP およびインクリメンタル確定制御） */
  rdp?: {
    /** RDP 間引きを有効にするか（デフォルト: true） */
    enabled?: boolean
    /** 許容誤差 ε（ピクセル単位、デフォルト: 2.0） */
    epsilon?: number
    /** インクリメンタル確定制御オプション */
    incremental?: StrokePipelineIncrementalOptions
  }

  /** Stage 2（ストローク分割）: 角検出およびストローク分割 */
  split?: StrokeSplitOptions & { enabled?: boolean }

  /** Stage 3（属性値平滑化）: バイラテラル筆圧平滑化 */
  bilateral?: BilateralPressureFilterOptions & { enabled?: boolean }

  /** Stage 4（曲線生成）: Catmull-Rom スプライン補間・リサンプリング */
  interpolate?: CatmullRomInterpolationOptions & {
    enabled?: boolean
    /** サンプリング間隔の決定方式（デフォルト: 'fixed'） */
    spacingMode?: StrokeInterpolationSpacingMode
    /** 'width-adaptive' 時の線幅（スタンプ直径）に対する間隔比率（デフォルト: 0.15） */
    widthStepRatio?: number
    /** 'width-adaptive' 時の最小サンプリング間隔下限（ピクセル単位、デフォルト: 5.0） */
    minStepLength?: number
  }

  /** Stage 4 / 5 連携: 入り抜きプロファイル正規化 */
  taper?: PlateauPressureOptions & {
    /** 適用単位（'group': ストローク全体、'segment': 分割セグメント単位、デフォルト: 'group'） */
    applyUnit?: 'group' | 'segment'
  }

  /** Stage 5（スタイル確定）: 太さ反映（指定時のみ適用） */
  width?: ApplyWidthOptions

  /** Stage 5（スタイル確定）: 不透明度反映（指定時のみ適用） */
  opacity?: ApplyOpacityOptions
}

/**
 * バッチ実行関数 runStrokePipeline のオプション
 */
export interface RunStrokePipelineOptions extends StrokePipelineOptions {
  /** true の場合、点列を 1 点ずつ逐次入力したのと同等のインクリメンタル処理をシミュレートする（デフォルト: false） */
  simulateIncremental?: boolean
}

/**
 * 全ステージ統合パイプラインの実行結果
 */
export interface StrokePipelineResult {
  /** Stage 1 前段（座標スムージング）適用後の点列（無効時は入力点列の複製） */
  smoothedPoints: PointerRawPoint[]

  /** 5点幾何モデルで検出された角保護候補クラスタ一覧（解析未実施時は空配列） */
  cornerProtectionClusters: GeometricCornerCluster[]

  /** Stage 1（座標整形・単純化）完了時点の単純化点列（キーポイント列） */
  simplifiedPoints: PointerRawPoint[]

  /** Stage 2（ストローク分割）直後の中間セグメント群 */
  splitStrokes: PointerRawPoint[][]

  /** Stage 2〜Stage 5（分割・属性平滑化・曲線生成・スタイル確定）完了後の最終セグメント群 */
  strokes: StrokeStyledPoint[][]

  /** 検出されたすべての角情報一覧 */
  corners: DetectedCorner[]

  /** 確定済み区間の末尾アンカー点（確定区間が存在しない場合は null） */
  lastAnchorPoint: PointerRawPoint | null

  /** 現在の動的適用範囲開始インデックス */
  activeStartIndex: number

  /** Stage 4 で各セグメントに適用された Savitzky-Golay パラメータの解析情報 */
  savitzkyGolayMetrics?: SavitzkyGolaySegmentMetrics[]
}
