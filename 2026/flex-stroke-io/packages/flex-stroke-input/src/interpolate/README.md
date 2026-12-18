# interpolate

スプライン曲線補間、弧長テーブル構築、および等間隔／動的位相ベースのリサンプリングを提供するモジュールです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 曲線補間モジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | 曲線種別（Centripetal / Uniform / Chordal）およびサンプリング設定の型定義。 |
| [catmull-rom.ts](./catmull-rom.ts) | Catmull-Rom スプライン計算、弧長テーブル構築 (`buildCatmullRomArcTable`)、およびリサンプリング (`interpolateCatmullRom`, `resampleCatmullRomArcTableWithArcLengths`)。 |
