# White Bells

2015年の WebGL Advent Calendar 向けに制作された3Dデモ『White Bells』を、当時のシーンデータやアニメーション資産を引き継ぎつつ Three.js + TypeScript + Vite 環境へ移行し、水彩・絵本調の描画表現を加えたWebGLデモ作品です。

楽曲は[近未来的音楽素材屋3104式](https://cyber-rainforce.net/)さんの「white bells -みなさんの町には雪の音色が鳴り響いていますか-」を使用させていただきました。

## 主な特徴・描画の工夫

- **2015年アセットの継承**: 当時の独自テキストシーンデータや Blender 風の IPO アニメーションカーブ（24fps基準）をそのまま読み込んで再現しています（`src/loaders/sceneLoader.ts`, `src/animation/ipoEvaluator.ts`）。
- **絵本調シェーディング**: Half-Lambert による柔らかい陰影、素材ごとのスペキュラ制御、日陰の寒色・日向の暖色ティント、控えめなリムライトでローポリゴンを温かみのある質感に仕上げています（`src/materials/legacyMaterial.ts`）。
- **プロシージャル画用紙テクスチャと水彩ポストプロセス**: 起動時にトーラス境界でシームレス化した512×512の画用紙テクスチャを生成し、紙目の凹凸（ソフトライト風合成）、顔料の塗りムラ、UVゆらぎ、RGB Sobel による境界のにじみと顔料だまり（エッジダークニング）を適用しています（`src/postprocessing/watercolorPass.ts`）。
- **カメラ追従する紙目オフセット**: カメラの回転・並進に合わせて紙目とゆらぎを画面上で追従させ、レンズに模様が貼り付いて見える違和感を防いでいます（`src/main.ts`）。
- **環境演出と最適化**:
  - `InstancedMesh` を使った1ドローコールの降雪演出（`src/scene/snowPetals.ts`）
  - 頂点シェーダーで根元を固定して揺らぐ煙突の煙（`src/scene/chimneySmoke.ts`）
  - 縦長画面での垂直画角（FOV）自動調整と、`devicePixelRatio` 上限設定によるモバイル負荷低減

## 開発・ビルド

```bash
npm install
npm run dev      # 開発サーバーを起動
npm run build    # TypeScript 型チェック & プロダクションビルド
npm run preview  # ビルド結果のプレビュー
```

### URL クエリパラメータ

動作確認や比較用に以下のクエリパラメータを利用できます。

- `?watercolor=0` または `?effect=off` : 水彩ポストプロセスおよびブルームを無効化
- `?dpr=native` / `?dpr=full` または数値（例: `?dpr=2`） : デバイスピクセル比の上限（デフォルト `1.5`）を変更
- `?time=<数値>` : 開始時のアニメーションフレーム位置を指定

## ディレクトリ構成

- `src/` : 現行の Three.js + TypeScript 実装
- `old/` : 2015年当時の WebGL 直接実装
- `public/` : 配信用のシーンデータ・テクスチャ・音声ファイル
