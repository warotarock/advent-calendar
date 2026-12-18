# styling

ストロークに対する入り抜きプロファイル（プラトー正規化・ベジエ曲線・台形減衰）および最終的な描画スタイル属性（`lineWidth`・`opacity`）の算出を提供するモジュールです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | スタイリングモジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | 入り抜きプロファイルおよび太さ・不透明度反映の型定義 (`StrokeStyledPoint` 等)。 |
| [bezier-profile.ts](./bezier-profile.ts) | 3次ベジエ曲線を用いた入り抜きプロファイル形状評価。 |
| [plateau-normalizer.ts](./plateau-normalizer.ts) | 入り抜き正規化 (`normalizePressurePlateau`, `normalizeStrokeGroupPressurePlateau`, `createStrokeGroupTaperEvaluator`) および太さ・不透明度反映 (`applyWidthToStrokeGroup`, `applyOpacityToStrokeGroup`)。 |
