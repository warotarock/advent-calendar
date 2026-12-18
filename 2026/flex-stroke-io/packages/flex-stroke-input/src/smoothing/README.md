# smoothing

入力ストロークの座標ジッターを軽減する座標平滑化アルゴリズムを配置するディレクトリです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 座標平滑化モジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | 座標スムージングおよび角保護設定の型定義。 |
| [arc-length-smoother.ts](./arc-length-smoother.ts) | 5点幾何モデルによる角保護付き弧長ベース Taubin スムージング (`smoothStrokePoints`, `smoothStrokePointsWithAnalysis`)。 |
