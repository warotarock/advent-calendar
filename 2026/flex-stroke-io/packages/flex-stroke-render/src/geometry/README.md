# geometry

CPU側でストロークの頂点列からベジエ曲線の制御点および包絡ポリゴンメッシュを計算し、GPU頂点・インデックスバッファ用の配列データを構築するモジュール群です。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | ジオメトリ関連クラスのエクスポート用エントリポイント。 |
| [gpu-stroke-data.ts](./gpu-stroke-data.ts) | 内部計算用の頂点（`GPUStrokePoint`, `GPUStrokeSubPoint`）およびストローク（`GPULineStroke`）のデータ構造。 |
| [stroke-vertex-buffer.ts](./stroke-vertex-buffer.ts) | ストローク描画用のGPUジオメトリバッファ（`GPULineStrokeVertexBuffer`）。頂点オブジェクトのプール（再利用）も管理。 |
| [stroke-geometry-builder.ts](./stroke-geometry-builder.ts) | ストローク頂点の収集・ポリライン法線計算・ベジエ制御点計算・包絡ポリゴン頂点計算・バッファ配列書き込みを行うロジッククラス（`GPULineStrokeLogic`）。 |
