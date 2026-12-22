# benchmarks

`flex-stroke-input` のパイプライン性能（バッチ／インクリメンタル再現／リアルタイム追加入力）を計測するためのベンチマークとレポートスクリプトを配置するディレクトリです。通常のユニットテスト（`npm run test:run`）には含まれません。

## ファイル構成

| パス | 概要 |
| --- | --- |
| [stroke-pipeline.bench.ts](./stroke-pipeline.bench.ts) | Vitest 5 の `bench.compare` による統計ベンチマーク。ビルド済み `dist/index.js` を計測し、ops/sec・平均・p99・相対誤差を出力。 |
| [stroke-pipeline-report.mjs](./stroke-pipeline-report.mjs) | ビルド済み `dist/index.js` を Node.js で直接計測し、`runStrokePipeline` の比較表と 2,400 点長ストロークの区間別 `pushStrokePipeline` / `finishStrokePipeline` レポートを出力。 |

## 実行方法

リポジトリルートから以下を実行します。

### 1. Vitest 統計ベンチマーク
```sh
npm run bench
```
（`flex-stroke-input` のビルド後に `vitest bench --run` を実行します。）

### 2. 長ストローク区間別スケーリングレポート
```sh
npm run bench:report
```
（`flex-stroke-input` のビルド後に `stroke-pipeline-report.mjs` を実行します。）

## ベースライン計測結果（参考）

実行環境: Node.js `v26.13.1` / `npm run bench:report`（正弦波入力、`spacingMode: 'fixed'` / `'width-adaptive'`、`smoothing: true`、`rdp.epsilon: 1.5`、`savitzkyGolay.windowRadius: 24`）

### `runStrokePipeline`（5回試行の中央値 / 平均）

| 条件 | `n` | `batch` (med / avg) | `simulateIncremental` (med / avg) |
| --- | ---: | ---: | ---: |
| `fixed` (SG OFF) | 300 | 1.22 ms / 1.16 ms | 14.04 ms / 14.04 ms |
| `fixed` (SG OFF) | 600 | 2.02 ms / 2.01 ms | 27.83 ms / 27.86 ms |
| `fixed` (SG OFF) | 1200 | 3.95 ms / 4.03 ms | 57.82 ms / 57.70 ms |
| `fixed` (SG ON) | 300 | 1.15 ms / 1.28 ms | 13.29 ms / 13.41 ms |
| `fixed` (SG ON) | 600 | 2.37 ms / 3.17 ms | 27.93 ms / 28.87 ms |
| `fixed` (SG ON) | 1200 | 4.61 ms / 4.76 ms | 56.58 ms / 56.66 ms |
| `width-adaptive` (SG ON) | 300 | 1.43 ms / 1.45 ms | 13.64 ms / 14.92 ms |
| `width-adaptive` (SG ON) | 600 | 2.64 ms / 2.70 ms | 27.79 ms / 28.16 ms |
| `width-adaptive` (SG ON) | 1200 | 5.36 ms / 5.52 ms | 57.98 ms / 58.11 ms |

### `pushStrokePipeline` 区間別スケーリング（`n = 2400`）

| 条件 | `[100..200)` avg / p95 | `[550..650)` avg / p95 | `[1100..1200)` avg / p95 | `[2300..2400)` avg / p95 | `finishStrokePipeline` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `fixed` (SG OFF) | 0.084 / 0.097 ms | 0.144 / 0.178 ms | 0.238 / 0.318 ms | 0.444 / 0.566 ms | 0.425 ms |
| `fixed` (SG ON) | 0.126 / 0.167 ms | 0.197 / 0.248 ms | 0.282 / 0.360 ms | 0.651 / 1.378 ms | 0.495 ms |
| `width-adaptive` (SG ON) | 0.287 / 0.674 ms | 0.637 / 1.220 ms | 1.389 / 2.986 ms | 3.151 / 4.779 ms | 3.801 ms |

### `npm run bench`（Vitest 5 統計ベンチマーク、約 8 秒）

| グループ | ケース | mean | hz | p99 |
| --- | --- | ---: | ---: | ---: |
| `n=300 fixed` | `batch (SG OFF)` / `batch (SG ON)` | 0.92 / 1.12 ms | 1,102 / 908 | 1.49 / 1.69 ms |
| `n=300 fixed` | `simulateIncremental (SG OFF)` / `(SG ON)` | 13.36 / 13.18 ms | 75.0 / 75.9 | 14.64 / 14.14 ms |
| `n=600 fixed` | `batch (SG OFF)` / `batch (SG ON)` | 1.88 / 2.25 ms | 539 / 449 | 2.64 / 2.94 ms |
| `n=600 fixed` | `simulateIncremental (SG OFF)` / `(SG ON)` | 27.02 / 27.27 ms | 37.1 / 36.7 | 29.11 / 28.06 ms |
| `n=1200 fixed` | `batch (SG OFF)` / `batch (SG ON)` | 3.91 / 4.67 ms | 257 / 215 | 4.74 / 5.49 ms |
| `n=1200 fixed` | `simulateIncremental (SG OFF)` / `(SG ON)` | 54.62 / 56.46 ms | 18.3 / 17.7 | 55.20 / 57.95 ms |
| `streaming n=600` | `fixed (SG OFF)` / `(SG ON)` / `width-adaptive (SG ON)` | 59.26 / 89.46 / 189.22 ms | 16.9 / 11.2 / 5.3 | 60.13 / 90.41 / 194.17 ms |
