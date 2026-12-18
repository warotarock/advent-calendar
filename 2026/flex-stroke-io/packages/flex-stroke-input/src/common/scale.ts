/**
 * ブラウザやDOMが利用できない場合のデフォルト基準フォントサイズ（ピクセル）
 */
export const DEFAULT_BASE_FONT_SIZE_PX = 16.0

/**
 * 入力デバイスごとのデフォルトスケール係数
 * - pen: ペン先が細く精度が高いため、探索窓や許容誤差をやや狭める
 * - mouse: 標準的なポインタ操作
 * - touch: 指先の接触面が広くブレが大きいため、許容誤差をやや広げる
 */
export const DEFAULT_DEVICE_SCALE_FACTORS = {
  pen: 0.8,
  mouse: 1.0,
  touch: 1.4,
} as const

export type PointerDeviceType = 'pen' | 'mouse' | 'touch'

export interface DeviceScaleOptions {
  /** 手動で基準ピクセルサイズを指定する場合（DOM取得を上書き） */
  baseUnitPx?: number
  /** ポインタ種別ごとの係数上書き */
  deviceFactors?: Partial<Record<PointerDeviceType, number>>
}

/**
 * DOMから基準フォントサイズを取得する（非DOM環境ではデフォルト値を返却）
 */
export function getBaseUnitPx(): number {
  if (typeof document !== 'undefined' && typeof getComputedStyle !== 'undefined') {
    const fontSize = parseFloat(getComputedStyle(document.documentElement).fontSize)
    if (!Number.isNaN(fontSize) && fontSize > 0) {
      return fontSize
    }
  }
  return DEFAULT_BASE_FONT_SIZE_PX
}

/**
 * ポインタ種別と環境に応じた動的基準スケール（ピクセル）を算出する
 *
 * @param pointerType 入力ポインタの種別
 * @param options スケール算出オプション
 * @returns 基準スケール長（ピクセル）
 */
export function getDeviceScale(
  pointerType?: PointerDeviceType | string,
  options?: DeviceScaleOptions
): number {
  const base = options?.baseUnitPx ?? getBaseUnitPx()
  const factorMap = {
    ...DEFAULT_DEVICE_SCALE_FACTORS,
    ...options?.deviceFactors,
  }

  const factor =
    pointerType && pointerType in factorMap
      ? factorMap[pointerType as PointerDeviceType]
      : DEFAULT_DEVICE_SCALE_FACTORS.mouse

  return base * factor
}
