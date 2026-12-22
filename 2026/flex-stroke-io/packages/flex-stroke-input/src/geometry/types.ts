import { DeviceScaleOptions } from '../common/scale'
import { PointerRawPoint } from '../types'

/**
 * 分割対象とするデフォルト最小角度（度数法）
 */
export const DEFAULT_MIN_CORNER_ANGLE_DEG = 90.0

/**
 * 角領域とみなす最大累積距離の基準スケール倍率
 */
export const DEFAULT_MAX_CORNER_WINDOW_SCALE = 2.5

/**
 * 直線性判定における最大直交偏差の基準スケール倍率
 */
export const DEFAULT_MAX_PERPENDICULAR_DEVIATION_SCALE = 0.15

/**
 * 直線性判定におけるセグメント方向の最大角度偏差（度数法）
 */
export const DEFAULT_MAX_ANGULAR_DEVIATION_DEG = 12.0

/**
 * 信頼できる直線区間とみなす最小累積距離の基準スケール倍率
 */
export const DEFAULT_MIN_LINEAR_FIT_LENGTH_SCALE = 0.8

/**
 * 直線探索の目標累積距離の基準スケール倍率
 */
export const DEFAULT_TARGET_LINEAR_FIT_LENGTH_SCALE = 1.5

/**
 * 推定交点と角領域中心との最大許容離れ距離の基準スケール倍率（安全ガード）
 */
export const DEFAULT_MAX_INTERSECTION_OFFSET_SCALE = 2.0

/**
 * 角度累積の対象とするデフォルトの最大頂点数
 * 1 の場合は単一頂点角のみ、2 の場合は最大2頂点までの面取り角を許容
 */
export const DEFAULT_MAX_CORNER_VERTEX_COUNT = 2

/**
 * 角検出アルゴリズムの方式
 * - adjacent-turn: 隣接セグメント間の偏向角（単一頂点および連続頂点の角度累積）に基づく従来方式
 * - arc-five-point: 一定弧長ごとの 5 点サンプリング（中心角＋両側直線性）の幾何モデルに基づく方式
 */
export type CornerDetectionMode = 'adjacent-turn' | 'arc-five-point'

/** デフォルトの角検出アルゴリズム方式 */
export const DEFAULT_CORNER_DETECTION_MODE: CornerDetectionMode = 'arc-five-point'

/** arc-five-point: 基準スケールに対する弧長サンプリング距離 d の既定倍率 */
export const DEFAULT_ARC_FIVE_POINT_SAMPLE_DISTANCE_SCALE = 1.0

/** arc-five-point: 弧長サンプリング距離 d の最小許容値（ピクセル） */
export const MIN_ARC_FIVE_POINT_SAMPLE_DISTANCE = 0.05

/** arc-five-point: 各サンプル位置での微小重心平均半径の既定値（ピクセル） */
export const DEFAULT_ARC_FIVE_POINT_LOCAL_CENTROID_RADIUS = 1.5

/** arc-five-point: 前後直線性判定で許容する最大折れ角（度数法） */
export const DEFAULT_ARC_FIVE_POINT_MAX_LINEAR_DEVIATION_DEG = 25.0

/** arc-five-point: 中心角に対する前後直線折れ角の最大許容比率 */
export const DEFAULT_ARC_FIVE_POINT_LINEAR_TO_CORNER_RATIO = 0.45

/** arc-five-point: スムージング保護を減衰開始する最小角（度数法） */
export const DEFAULT_ARC_FIVE_POINT_PROTECT_START_ANGLE_DEG = 35.0

/** arc-five-point: スムージング保護を完全固定（保護強度 1.0）にする角度（度数法） */
export const DEFAULT_ARC_FIVE_POINT_PROTECT_FULL_ANGLE_DEG = 65.0

/** arc-five-point: 面取り角として交点推定範囲へ統合する最大頂点数 */
export const DEFAULT_ARC_FIVE_POINT_MAX_BEVEL_VERTICES = 4

/** arc-five-point: 短い辺・連続角向けサブスケールの距離倍率 */
export const DEFAULT_ARC_FIVE_POINT_SHORT_SCALE_FACTOR = 0.5

/**
 * arc-five-point（5点幾何モデル角検出）のオプション
 */
export interface ArcFivePointCornerOptions {
  /**
   * 前後 2 点ずつのサンプル間隔距離 d（ピクセル）。
   * 省略時は baseScale * sampleDistanceScale から算出されます。
   */
  sampleDistance?: number

  /** sampleDistance 省略時に baseScale へ乗算する倍率（デフォルト: 0.75） */
  sampleDistanceScale?: number

  /** 各サンプル位置のマイクロジッター吸収用局所平均半径（ピクセル、0 で無効、デフォルト: 1.5） */
  localCentroidRadius?: number

  /** 前後レッグの直線性判定で許容する最大折れ角（度数法、デフォルト: 22.0） */
  maxLinearDeviationDeg?: number

  /** 中心角に対する前後レッグ折れ角の最大許容比率（デフォルト: 0.45） */
  linearToCornerAngleRatio?: number

  /** スムージング保護の減衰開始角（度数法、デフォルト: 35.0） */
  protectStartAngleDeg?: number

  /** スムージング完全保護角（度数法、デフォルト: 65.0） */
  protectFullAngleDeg?: number

  /** 短い辺・連続角対策として縮小スケールでの補助評価を有効にするか（デフォルト: true） */
  enableShortScaleFallback?: boolean

  /** 補助評価で使用する sampleDistance に対する縮小倍率（デフォルト: 0.5） */
  shortScaleFactor?: number

  /** 角候補クラスタ外側の進入・脱出直線による交点推定を併用するか（デフォルト: true） */
  enableIntersectionFitting?: boolean
}

/**
 * 5点幾何モデルで抽出された連続角候補クラスタの情報
 */
export interface GeometricCornerCluster {
  /** クラスタ開始頂点インデックス */
  startIndex: number
  /** クラスタ終了頂点インデックス */
  endIndex: number
  /** 始点と終点を結ぶ弦からの直交距離が最大の代表角頂点インデックス */
  peakIndex: number
  /** 弦からの最大直交距離（ピクセル） */
  maxChordDistance: number
  /** 代表角付近の最大評価角度（度数法） */
  peakTurnAngleDeg: number
  /** クラスタ内で最も高い保護スコア（0.0 ～ 1.0） */
  maxProtectionWeight: number
  /** 分割閾値（minCornerAngleDeg）を満たす分割対象候補か */
  isSplitCandidate: boolean
}

/**
 * 5点幾何モデルによる角・角候補解析の統合結果
 */
export interface ArcFivePointAnalysisResult {
  /** 各頂点のスムージング保護強度（0.0 = 保護なし, 1.0 = 完全保護） */
  protectionWeights: number[]
  /** スムージング時に跨ぎ混合を遮断すべき代表角インデックス一覧 */
  barrierIndices: number[]
  /** 保護閾値を満たす連続角候補クラスタ一覧 */
  protectionClusters: GeometricCornerCluster[]
  /** 分割閾値を満たす角クラスタ一覧 */
  splitClusters: GeometricCornerCluster[]
  /** 分割処理互換の検出角一覧 */
  corners: DetectedCorner[]
  /** 実際に使用されたサンプリング距離 d（ピクセル） */
  sampleDistance: number
}

/**
 * 角検出およびストローク分割処理のオプション
 */
export interface StrokeSplitOptions {
  /** 角検出アルゴリズム方式（デフォルト: 'arc-five-point'） */
  detectionMode?: CornerDetectionMode

  /** 'arc-five-point' 方式用のオプション */
  arcFivePoint?: ArcFivePointCornerOptions

  /** 分割判定とする最小方向転換角（度数法、デフォルト: 90.0） */
  minCornerAngleDeg?: number

  /** 角度累積の対象とする最大頂点数（デフォルト: 2） */
  maxCornerVertexCount?: number

  /** 角領域の最大累積距離の基準スケール倍率（デフォルト: 2.5） */
  maxCornerWindowScale?: number

  /** 直線性判定における最大直交偏差の基準スケール倍率（デフォルト: 0.15） */
  maxPerpendicularDeviationScale?: number

  /** 直線性判定における最大角度偏差（度数法、デフォルト: 12.0） */
  maxAngularDeviationDeg?: number

  /** 直線とみなす最小区間長の基準スケール倍率（デフォルト: 0.8） */
  minLinearFitLengthScale?: number

  /** 直線探索の目標区間長の基準スケール倍率（デフォルト: 1.5） */
  targetLinearFitLengthScale?: number

  /** 交点と角領域中心との最大許容離れ距離倍率（デフォルト: 2.0） */
  maxIntersectionOffsetScale?: number

  /** 基準スケール算出のオプション */
  deviceScaleOptions?: DeviceScaleOptions

  /** 角の累積探索で曲がりとみなす最小セグメント偏向角（度数法、デフォルト: 4.0） */
  minTurnAngleForAccumulationDeg?: number
}

/**
 * 検出された直線区間の情報
 */
export interface DetectedLinearSegment {
  /** 区間の開始インデックス */
  startIndex: number
  /** 区間の終了インデックス */
  endIndex: number
  /** 直線の基準点 [x, y] */
  origin: [number, number]
  /** 直線の単位方向ベクトル [dx, dy] */
  direction: [number, number]
  /** 区間の累積幾何長（ピクセル） */
  length: number
  /** 最大直交偏差（ピクセル） */
  maxPerpendicularDeviation: number
  /** 最大角度偏差（度数法） */
  maxAngularDeviationDeg: number
  /** 十分な直線性と長さを持つかのフラグ */
  isReliable: boolean
}

/**
 * 角の累積探索で曲がりとみなす最小セグメント偏向角（度数法）
 */
export const DEFAULT_MIN_TURN_ANGLE_FOR_ACCUMULATION_DEG = 4.0

/**
 * 角の分類種別
 * - single-vertex: 単一頂点で閾値以上の急角度で曲がっている（交点推定は行わず、実測頂点をそのまま採用）
 * - multi-vertex: 複数の頂点による累積で閾値以上の角を形成している（進入・脱出直線の交点を推定）
 */
export type CornerType = 'single-vertex' | 'multi-vertex'

/**
 * 検出された角の情報
 */
export interface DetectedCorner {
  /** 角の種別 */
  cornerType: CornerType
  /** 角領域の開始インデックス */
  startIndex: number
  /** 角領域の終了インデックス */
  endIndex: number
  /** 進入直線区間の情報 */
  incomingLine: DetectedLinearSegment
  /** 脱出直線区間の情報 */
  outgoingLine: DetectedLinearSegment
  /** 累積方向転換角（度数法、符号付き: 反時計回りが正） */
  turnAngleDeg: number
  /** 交点推定に成功したか（false の場合はフォールバック点または単一頂点） */
  isIntersectionFitted: boolean
  /** 統合・配置された角頂点 */
  cornerPoint: PointerRawPoint
}

/**
 * ストロークが幾何的に単純・滑らかな線（直線や一定の割合で曲がる円弧など）であるかを
 * 解析・判定するためのオプション。
 */
export interface SimpleStrokeDetectionOptions {
  /** 滑らかな円弧・一定曲率変化であるかをチェックするか（デフォルト: true） */
  checkCurvature?: boolean
  /** 鋭角・直角などの急な角が存在しないかをチェックするか（デフォルト: true） */
  checkNoCorners?: boolean
  /** 自己交差が存在しないかをチェックするか（デフォルト: true） */
  checkNoSelfIntersection?: boolean
  /** 幾何判定前に微小重複点を除外する最小セグメント長（px、デフォルト: 1.5） */
  minSegmentLength?: number
  /** 角とみなす最小の方向変化角（度数法、デフォルト: 60.0） */
  cornerAngleThresholdDeg?: number
  /** 2頂点にまたがる面取り角を結合判定する最大セグメント長（px、デフォルト: 15.0） */
  maxChamferSegmentLength?: number
  /** ほぼ直線とみなして円弧判定を無条件通過させる最大総旋回角（度数法、デフォルト: 30.0） */
  straightAngleThresholdDeg?: number
  /** 渦巻きや大回りループとして除外する総旋回角の上限（度数法、デフォルト: 270.0） */
  maxArcTotalTurnDeg?: number
  /** 旋回方向の一貫性比率（|正味旋回角| / 総絶対旋回角）の下限（0.0 ～ 1.0、デフォルト: 0.72） */
  minDirectionConsistency?: number
  /** 局所曲率の変動係数（標準偏差 / 平均）の許容上限（デフォルト: 1.35） */
  maxCurvatureVariation?: number
}

/**
 * 単純線判定の詳細結果
 */
export interface SimpleStrokeDetectionResult {
  /** すべての有効な判定基準を満たし、単純な線とみなせるか */
  isSimple: boolean
  /** 滑らかな円弧・直線判定を通過したか */
  passedCurvature: boolean
  /** 角なし判定を通過したか */
  passedNoCorners: boolean
  /** 自己交差なし判定を通過したか */
  passedNoSelfIntersection: boolean
}
