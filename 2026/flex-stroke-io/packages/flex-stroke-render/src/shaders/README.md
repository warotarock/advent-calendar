# shaders

ストローク描画用のWebGLシェーダークラスおよびGLSLコード断片を配置するディレクトリです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | シェーダークラスのエクスポート用エントリポイント。 |
| [glsl-chunks.ts](./glsl-chunks.ts) | 複数のシェーダーバリエーションで共有されるGLSLコード断片（頂点シェーダー、ベジエ距離関数など）。 |
| [stroke-shader-base.ts](./stroke-shader-base.ts) | ストローク描画シェーダーの共通基底クラス（`GPUStrokeShader`, `BezierDistanceStrokeShaderBase`）。30 floatsの頂点属性バインドやUniform設定を担当。 |
| [general-2025-shader.ts](./general-2025-shader.ts) | `General2025` モードのストロークシェーダー実装クラス（`General2025StrokeShader`）。 |
