# interpolate

スプライン曲線補間、弧長テーブル構築、および等間隔／動的位相ベースのリサンプリングを提供するモジュールです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 曲線補間モジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | 曲線種別（Centripetal / Uniform / Chordal）、サンプリング設定、および Savitzky-Golay オプションの型定義。 |
| [catmull-rom.ts](./catmull-rom.ts) | Catmull-Rom スプライン計算、弧長テーブル構築・増分更新 (`buildCatmullRomArcTable`, `updateCatmullRomArcTable`)、前進等間隔 SG 増分連携 (`smoothCatmullRomArcTableWithSavitzkyGolay`, `updateCatmullRomWithSavitzkyGolay`)、およびカーソル対応リサンプリング (`interpolateCatmullRom`, `updateResampleCatmullRomStandard`)。 |
| [savitzky-golay.ts](./savitzky-golay.ts) | 等間隔弧長点列に対する局所多項式フィットベースの Savitzky-Golay 座標平滑化フィルタおよび増分更新 (`applySavitzkyGolayFilter`, `updateSavitzkyGolayFilter`)。窓内接線角レンジによる急旋回・小円弧保護ブレンド、短線スキップ、および代表曲率半径に基づく半窓長・反復回数の自動調整 (`estimateAutoTunedSavitzkyGolayParams`) に対応。 |
