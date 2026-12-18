# shared

プレイグラウンド内の複数のテストページで共通利用するヘルパー関数やUIコンポーネントを配置するディレクトリです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 共通モジュールのエクスポート用エントリポイント。 |
| [texture-helper.ts](./texture-helper.ts) | Canvas API で単色およびシームレスなプロシージャル質感テクスチャを作成し、WebGLテクスチャ（`RenderImage`）に転送するための共通モジュール。 |
| [stroke-json.ts](./stroke-json.ts) | ストローク頂点データの JSON シリアライズ、パース・スキーマ検証、および `StrokeInput` への変換を行う共通モジュール。 |
| [CanvasRulerOverlay.tsx](./CanvasRulerOverlay.tsx) | WebGLキャンバスの上に重ねて表示する Canvas 2D コンポーネント。ワイヤーフレーム描画およびポインタイベントによる頂点選択・ドラッグ移動を提供する。 |
| [canvas-grid.tsx](./canvas-grid.tsx) | キャンバス全面のグリッド線・目盛り数字描画 (`drawCanvasGrid`) および WebGL 背面配置用の背景コンポーネント (`CanvasGridBackground`)。 |
| [InlineHelp.tsx](./InlineHelp.tsx) | パラメータラベル横の `(?)` ボタンで直下に説明文をインライン展開する共通コンポーネント (`FormControlWithHelp`)。 |
