/**
 * バイラテラル筆圧平滑化フィルタのオプション
 */
export interface BilateralPressureFilterOptions {
  /** 空間的な影響半径の標準偏差（ストローク沿面距離 px、デフォルト: 12.0） */
  spatialSigma?: number
  /** 筆圧差の許容度に関する標準偏差（0.0 ～ 1.0、デフォルト: 0.15） */
  rangeSigma?: number
  /** 空間探索を打ち切る距離倍率（spatialSigma に対する倍率、デフォルト: 3.0） */
  cutoffSigmaMultiplier?: number
}

/**
 * テスト・検証用の筆圧エミュレーションパターン
 */
export type PressureEmulationPattern =
  | 'raw'
  | 'constant'
  | 'smooth-tapered'
  | 'mild-jitter'
  | 'severe-noise'
  | 'mid-accent'

/**
 * 筆圧エミュレーションのオプション
 */
export interface PressureEmulationOptions {
  /** エミュレートする筆圧パターン */
  pattern: PressureEmulationPattern
  /** 再現性のための乱数シード（省略時はデフォルトシード） */
  seed?: number
  /** pattern === 'constant' 時の固定筆圧値（0.0 ～ 1.0、デフォルト: 0.6） */
  constantPressure?: number
  /** ガウスノイズの標準偏差（省略時はパターン別デフォルト: mild=0.06, severe=0.14, accent=0.025） */
  noiseLevel?: number
  /** pattern === 'severe-noise' 時の偶発的スパイク発生確率（0.0 ～ 1.0、デフォルト: 0.12） */
  spikeProbability?: number
  /** 入り抜き区間の全長に対する比率 [入り比率, 抜き比率]（デフォルト: [0.2, 0.2]） */
  taperRatio?: [number, number]
  /** pattern === 'mid-accent' 時の周期波形の距離周期（ワールド座標長、デフォルト: 160） */
  accentPeriod?: number
}
