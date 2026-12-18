# split

角検出結果に基づき、推定交点または実測頂点を共有境界としてストロークを複数セグメントへ分割するモジュールです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | ストローク分割モジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | ストローク分割結果の型定義 (`StrokeSplitResult`)。 |
| [stroke-splitter.ts](./stroke-splitter.ts) | 検出された角位置を境界としたストローク分割処理本体 (`splitStrokeAtCorners`, `StrokeSplitter`)。 |
