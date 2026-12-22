# geometry

ストローク点列の幾何計算および幾何学的構造解析（累積弧長、直線性評価、角検出、単純線判定）を提供するモジュールです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 幾何計算・解析モジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | 角検出・直線区間・単純線判定・分割オプション等の型定義およびデフォルト定数。 |
| [arc-length.ts](./arc-length.ts) | 累積沿面距離（弧長）の一括計算および増分更新 (`computeCumulativeArcLengths`, `updateCumulativeArcLengths`)。 |
| [linearity.ts](./linearity.ts) | 直線性判定（直交偏差・角度偏差）、直線交点計算、適応的直線探索。 |
| [corner-detector.ts](./corner-detector.ts) | 隣接セグメント偏向角ベース (`adjacent-turn`) の角検出および方式ディスパッチ (`detectCorners`)。 |
| [geometric-corner-detector.ts](./geometric-corner-detector.ts) | 弧長 5 点幾何モデル (`arc-five-point`) の角・角候補解析 (`analyzeGeometricCorners`)。 |
| [simple-stroke-detector.ts](./simple-stroke-detector.ts) | 自己交差・急角・曲率一貫性に基づく単純線判定 (`evaluateSimpleStroke`, `isSimpleStroke`)。 |
