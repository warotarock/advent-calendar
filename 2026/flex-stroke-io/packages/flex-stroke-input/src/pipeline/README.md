# pipeline

ストローク入力の各処理モジュールを統合実行するパイプラインモジュールです。状態管理、リアルタイムのインクリメンタル確定、およびバッチ実行に加えて、ビューのズーム倍率に応じた距離パラメータ換算を提供します。

## 設計上のステージ定義

本モジュールでは、全体の処理フローを以下の論理ステージとしてオーケストレーションします。

- **Stage 0（入力受付）**: 生ポインタ点列の収集と任意の擬似筆圧付与
- **Stage 1（座標整形・単純化）**: 角保護付き座標スムージング、RDP 頂点間引き、インクリメンタル確定
- **Stage 2（ストローク分割）**: 角検出・交点推定に基づくセグメント分割
- **Stage 3（属性値平滑化）**: バイラテラルフィルタによる筆圧等の属性値ジッター軽減
- **Stage 4（曲線生成）**: Catmull-Rom スプライン補間・リサンプリング（太さ連動時は入り抜き評価と協調動作）
- **Stage 5（スタイル確定）**: 最終的な線幅 (`lineWidth`) と不透明度 (`opacity`) の算出

## ファイル一覧

- [stroke-pipeline.ts](./stroke-pipeline.ts): `createStrokePipelineState`、`resetStrokePipelineState`、`pushStrokePipeline`、`finishStrokePipeline`、`runStrokePipeline` の実装。
- [stage-cursor.ts](./stage-cursor.ts): 各ステージの確定インデックス（カーソル）に基づき、Stage 2〜Stage 5 を一括・増分共通の単一経路で進行させる内部モジュール。
- [view-scale.ts](./view-scale.ts): ビューのズーム倍率に応じた距離パラメータの一括換算ヘルパー（`scaleStrokePipelineOptions`、`createViewScaledStrokePipelineOptions`）。
- [types.ts](./types.ts): `StrokePipelineState`、`StrokePipelineOptions`、`StrokePipelineResult` およびデフォルト定数の型定義。
