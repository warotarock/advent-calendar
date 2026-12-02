# Alpine Pixel Art Village (WebGL2 + TypeScript)

JSON で定義した多数のピクセルアート（最大 4 色、`16×8` / `16×16` / `16×32` / `32×32`）を WebGL2 テクスチャへ変換し、ハイトマップ地形とグリッド配置データからヨーロッパの山村風景を構築・描画するデモプログラムです。

---

## 主な特徴

### 1. カテゴリ分割 JSON によるピクセルアート定義（最大 4 色・4 サイズ対応）
- [data/arts/manifest.json](./data/arts/manifest.json) から 10 カテゴリの JSON（`grass.json`, `flowers.json`, `bushes.json`, `trees_broadleaf.json`, `trees_conifer.json`, `village_buildings.json`, `village_props.json`, `rocks.json`, `animals.json`, `sky.json`）を並列ロードします。
- 透過色を除き **最大 4 色まで**、サイズは **`16×8` / `16×16` / `16×32` / `32×32`** の 4 種類に対応し、全 10 カテゴリ合計 **200 種類** を収録しています。
- 読み込み後、各ピクセルアートは縦横サイズ・アスペクト比・基準スケール・色数・所属 `WebGLTexture`・レイヤー番号を持つ `PixelArtAsset` オブジェクトとして保持されます。

### 2. ハイトマップ地形・道デカール・群生配置
- [data/scene.json](./data/scene.json) にハイトマップ（`heightmap`）、スプライン道・広場デカール（`roads`, `plazas`）、およびパレット＋2 次元グリッド＋原点による配置セット群（`placements`）を定義します。
- **ハイトマップ追従の道デカール**: 土道・石畳の道と村の石畳広場を地形に沿ったデカールメッシュ（`polygonOffset`＋4 色ピクセル調シェーダー）として **+1 Draw Call** で描画し、道上への草木めり込みを自動回避しています。
- **種別バリエーション＆群生展開**: パレットの `variants`（同種バリエーション候補）と `clusterCount` / `clusterRadius` により、草花や木々を種類ごとに偏らせて高密度に群生配置しています。

### 3. 大量ビルボード向け WebGL2 高速化設計
- **サイズ別 `TEXTURE_2D_ARRAY`（4 本・ミップマップ不要）**: 4 つの固定サイズごとに LOD 0 のみの配列テクスチャを構築し、フラグメントシェーダー内の `sampleShaderResizeArray` でブロックサンプリング＆バイリニア補間を行っています。起動時のミップマップ生成コストと VRAM を削減しつつ、広いボケ／ピクセル保護ボケの切り替えが可能です。
- **1 Draw Call インスタンス描画**: Y 軸ビルボード展開を頂点シェーダー内で行い、可視ビルボードをすべて 1 回の `gl.drawArraysInstanced` で描画します（地形＋道デカール＋全ビルボード＝計 **3 Draw Calls**）。
- **フラスタムカリング & Back-to-Front ソート**: ビュー空間でのバウンディングスフィア判定により視界外のビルボードを除外し、可視オブジェクトのみを奥→手前へソートして半透明境界を正しく合成します。

---

## ファイル構成

| ファイル | 説明 |
| :--- | :--- |
| [index.html](./index.html) | UI（視点プリセット切替バー・折りたたみ式設定＆統計パネル） |
| [data/pixel-arts.json](./data/pixel-arts.json) | 22 種類のピクセルアート定義（各最大 4 色） |
| [data/scene.json](./data/scene.json) | ハイトマップ、視点プリセット、ビルボード配置セット群 |
| [scripts/serve.mjs](./scripts/serve.mjs) | Node.js 製静的 HTTP サーバー（デフォルト `PORT=3000`） |
| [src/main.ts](./src/main.ts) | WebGL2 初期化、JSON 読み込み、カメラ操作、カリング、描画ループ |
| [src/pixel-art.ts](./src/pixel-art.ts) | JSON ピクセルアートの検証（サイズ・最大 4 色）・RGBA 展開・レジストリ構築 |
| [src/heightmap.ts](./src/heightmap.ts) | ハイトマップのバイリニア補間・法線計算・地形メッシュ生成 |
| [src/scene-data.ts](./src/scene-data.ts) | 配置セット JSON からビルボード一覧を展開 |
| [src/webgl.ts](./src/webgl.ts) | `TEXTURE_2D_ARRAY` ミップマップ生成、インスタンス VAO、地形 VAO |
| [src/shaders.ts](./src/shaders.ts) | インスタンスビルボード＋DoF シェーダー、ハイトマップ地形シェーダー |
| [src/math.ts](./src/math.ts) | 4×4 行列演算 |
| [src/types.ts](./src/types.ts) | JSON スキーマ・描画関連の型定義 |

---

## セットアップと起動方法

```bash
# 依存パッケージ（TypeScript）のインストール
npm install

# TypeScript のビルド（src/ -> dist/）
npm run build

# ビルド後に静的サーバーを起動（http://localhost:3000）
npm start
```

開発時は以下も利用できます：

```bash
npm run watch   # 自動コンパイル
npm run serve   # 静的サーバーのみ起動（PORT 環境変数でポート変更可）
```

---

## 操作方法

- **上部バー**: 視点プリセット切替（`1. 花畑の小道` / `2. 山村の全景` / `3. 高台からの眺め` / `4. 村の広場`）
- **カメラ移動**:
  - `↑` `↓` `←` `→`: 地形に沿って前後左右へ移動
  - `Q` / `E`: 地面からの高度調整
  - `W` `A` `S` `D` / マウスドラッグ: 視点の向き操作
  - マウスホイール: 慣性付きの前後移動
  - タッチ操作（1本指ドラッグ）: 上下で前後移動、左右でドラッグ方向へカメラ回転
  - タッチ操作（2本指ドラッグ）: カメラ回転のみ（上下左右）
- **左上パネル（`＋` / `−` で開閉）**:
  - DoF 距離・LOD スライダー、ボケ方式切替（ミップマップ / シェーダリサイズ）、補間モード切替
  - アート種類数・総ビルボード数・描画数・Draw Call 数・FPS のリアルタイム表示
