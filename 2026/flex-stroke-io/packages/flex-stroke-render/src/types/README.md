# types

ストローク描画エンジンに入力するデータモデルや描画スタイルの型定義を配置するディレクトリです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 型定義のエクスポート用エントリポイント。 |
| [stroke.ts](./stroke.ts) | 頂点（`StrokePointInput`）、ストローク（`StrokeInput`）、ストロークグループ（`StrokeGroupInput`）などのデータ型定義。 |
| [render-style.ts](./render-style.ts) | 描画スタイルやシェーダーパラメータ（`StrokeRenderParams`、テクスチャ設定など）の型定義。 |
