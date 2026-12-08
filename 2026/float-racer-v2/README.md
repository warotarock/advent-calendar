# HYPER FLOAT GP

Three.js + React + TypeScript で構築された、レトロSF調の超高速フロートマシン・レースゲームです。  
モダンな Web ブラウザ上で動作し、PC（キーボード）およびモバイル（マルチタッチ）の両方に対応しています。

## 主な特徴

- **3Dボクセルマシン & モデルスタジオ**: 6面図ドット絵から生成された42機のマシンに加え、ブラウザ上でオリジナル機体を取り込めるモデルスタジオ機能を搭載
- **立体コース & 物理エンジン**: バンク角・縦ループ・ジャンプ（空中離脱）に対応した連続数学曲面ベースの物理計算と、多数マシン同時走行の衝突処理
- **SNES風 Web Audio サウンド**: 外部音声ファイルを使わず Web Audio API で生成する 4ch シーケンサーBGM（全8曲）と事前焼き付けSE
- **マルチデバイス対応 UI**: タイトル／マシン選択／コース選択／レースHUD／リザルト画面を React で構築

## 技術スタック

- **言語 / UI**: TypeScript, React 19
- **3D 描画**: Three.js
- **ビルドツール**: Vite
- **サウンド**: Web Audio API

## セットアップ & 起動

Node.js（推奨: v18 以上）がインストールされた環境で以下を実行します。

```bash
# 依存パッケージのインストール
npm install

# 開発サーバーの起動 (http://localhost:5173)
npm run dev

# 型チェック & 本番ビルド (dist/ に出力)
npm run build

# ビルド結果のプレビュー (http://localhost:4173)
npm run preview
```

## 開発用 CLI スクリプト

- `npm run generate-model` — `assets/machines/` の6面図画像から3Dボクセルモデル（`public/models/`）を生成
- `npm run lint-bgm` — `src/audio/songs/` の楽曲データを評価・検証
- `npm run analyze-course` — コースデータ（曲率・バンク・ギャップ等）を解析

詳細は [docs/SCRIPTS_GUIDE.md](docs/SCRIPTS_GUIDE.md) を参照してください。

## ドキュメント

- [コンセプト & 設計資料](docs/CONCEPT_AND_SPEC.md)
- [CLI スクリプト利用ガイド](docs/SCRIPTS_GUIDE.md)
- [BGM 作曲ガイド](docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md)
- [Music Linter 仕様書](docs/MUSIC_LINTER_SPEC.md)
