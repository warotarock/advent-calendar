# DuplexLang 最小サンプルプロジェクト

`tsconfig.json` を使わず、`dplxconfig.json` と `.dplx` のみでチェック・JavaScript ビルド・実行を行う最小構成のプロジェクトです。

## 構成
- `dplxconfig.json`: コンパイラ設定
- `src/main.dplx`: サンプルソースコード

## 実行方法（このディレクトリで実行）

```powershell
# 静的解析・型チェック
npm run check

# JavaScript へトランスパイル (dist/main.js を出力)
npm run build

# 出力された JS を実行
npm start
```
