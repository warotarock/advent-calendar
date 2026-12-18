import { float } from '../math'
import { RenderImage } from '../webgl'

/**
 * シェーダーの種類識別子
 * General2025 を標準とし、将来的なバリエーション追加に対応する
 */
export type StrokeShaderMode = 'General2025' | string

/**
 * ストローク描画時にシェーダーへ渡すスタイル・Uniformパラメータ
 */
export interface StrokeRenderParams {
  /** スタイル全体で加算するエッジぼかし幅（デフォルト: 0.0） */
  smudgeRadius: float
  /** テクスチャのスケール倍率（デフォルト: 1.0） */
  textureScale: float
  /** 紙質（Surface）テクスチャの強度（デフォルト: 0.0） */
  surfaceTextureStrength: float
  /** 画面1ピクセルあたりのワールド座標長（1.0 / viewScale） */
  viewScalePixelRate: float
  /** 全体の不透明度倍率（デフォルト: 1.0。負数の場合は反転マスク合成） */
  globalAlpha: float
  /** ペン先（Nib）テクスチャ画像 */
  nibTexture?: RenderImage | null
  /** 紙質（Surface）テクスチャ画像 */
  surfaceTexture?: RenderImage | null
}
