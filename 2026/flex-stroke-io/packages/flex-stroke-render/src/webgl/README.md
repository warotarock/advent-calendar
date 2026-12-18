# webgl

WebGLRenderingContext のラッパーや、GPUバッファ（VBO / IBO）、テクスチャ、シェーダープログラムの基底クラスを配置するディレクトリです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | WebGL関連クラスのエクスポート用エントリポイント。 |
| [gl-context.ts](./gl-context.ts) | WebGLのバッファ生成・データ転送・ブレンドモード設定・ドローコールなどを提供するラッパークラス（`WebGLRender`）。 |
| [gpu-buffer-holder.ts](./gpu-buffer-holder.ts) | ページ単位で自動拡張される型付き配列と `WebGLBuffer` を管理するホルダー（`GPUBufferHolder`, `GPUGeometryBuffer`）。 |
| [render-image.ts](./render-image.ts) | ペン先や紙質テクスチャなどの画像と `WebGLTexture` を保持するクラス（`RenderImage`）。 |
| [render-shader.ts](./render-shader.ts) | シェーダーのコンパイル・リンクや頂点属性ポインタ設定の共通処理を提供する基底クラス（`RenderShader`）。 |
