# flex-stroke-render

このディレクトリには、GPUベースのストローク描画エンジンのソースコードを配置します。

# ディレクトリ構成

## src

| パス | 概要 |
| -------- | ---- |
| [index.ts](./src/index.ts) | 全てのコードのエントリポイント。 |
| [stroke-renderer.ts](./src/stroke-renderer.ts) | バッファ構築からシェーダー描画までを統括する高レベルレンダラークラス。 |
| [types](./src/types/README.md) | ストローク・頂点・描画スタイルなどの入力データ型定義。 |
| [math](./src/math/README.md) | ベクトル・行列演算や幾何・ベジエ曲線に関する数学ユーティリティ。 |
| [geometry](./src/geometry/README.md) | CPU側でのストローク頂点・包絡メッシュの構築ロジックおよびバッファ構造。 |
| [webgl](./src/webgl/README.md) | WebGLコンテキストラッパーおよびGPUバッファ・テクスチャ・シェーダーの基底クラス。 |
| [shaders](./src/shaders/README.md) | ストローク描画用のWebGLシェーダー実装群。 |
