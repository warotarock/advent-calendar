/**
 * レンダーイメージ
 * 描画処理で使用する画像データとWebGLテクスチャを保持するクラス
 */
export class RenderImage {
  width = 0
  height = 0
  textureWidth = 0
  textureHeight = 0
  imageData: HTMLImageElement | null = null
  texture: WebGLTexture | null = null

  isInitializedForGPU(): boolean {
    return this.texture != null
  }
}
