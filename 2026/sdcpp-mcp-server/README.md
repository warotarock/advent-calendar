# sdcpp-mcp-server

2段階の `stable-diffusion.cpp` サーバー（1段目：画像生成、2段目：ポストプロセス編集）を直列連携させ、MCP (Model Context Protocol) ツール `generate_image` として提供する TypeScript 製 MCP サーバーです。

## 主な特徴

- **2段階パイプライン生成**: 1段目の生成結果を 2段目の編集モデル（既定プロンプト: `"Convert to 3D pixel art."`）へ渡し、最終画像を MCP `ImageContent` として返却します。
- **HTTP / stdio 両対応**: DNS rebinding 対策付きの Express HTTP サーバー（`/mcp`、推奨）と、ローカル向け stdio モードの両方をサポートします。
- **非同期ジョブ制御**: `stable-diffusion.cpp` の Native 非同期 API (`/sdcpp/v1/img_gen`) への投入・ポーリング・進捗通知 (`notifications/progress`)・キャンセル伝播 (`AbortSignal`)・タイムアウト制御を備えています。
- **排他制御と自動保存**: 同時生成による GPU 競合を防ぐ排他ロックを備え、1段目・2段目の出力 PNG をタイムスタンプ付きで自動保存します。

## 動作要件

- **Node.js**: v22 以上推奨（`AbortSignal.timeout` / `AbortSignal.any` および組み込みテストランナー `node --test` を使用）
- **stable-diffusion.cpp サーバー × 2**:
  - 1段目（生成用、既定: `http://127.0.0.1:3001`）
  - 2段目（ポストプロセス用、既定: `http://127.0.0.1:3002`）
  - それぞれ Native 非同期 API (`/sdcpp/v1/img_gen`, `/sdcpp/v1/jobs/:id`, `/sdcpp/v1/jobs/:id/cancel`) が有効であること

## セットアップ

```bash
npm install
npm run build
```

## 起動方法

### 画像生成AIサーバーの起動

FLUX.2 klein と FLUX 3 Image Klein の二つの `stable-diffusion.cpp` がサーバーモードで起動している必要があります。

起動コマンド例

```bash
C:\path-to-sdcpp\sd-server --diffusion-model .\flux3-image-klein-Q8_0.gguf --llm .\Qwen3VL-4B-Instruct-Q8_0.gguf --vae .\flux2_ae.safetensors --listen-port 3001

C:\path-to-sdcpp\sd-server --diffusion-model .\flux-2-klein-9b-Q4_0.gguf --llm .\Qwen3-8B-Q4_K_S.gguf --vae .\vae_diffusion_pytorch_model.safetensors --listen-port 3002
```

### HTTP モードの起動（推奨）

```bash
npm start
```

- MCP エンドポイント: `http://127.0.0.1:3000/mcp`
- ヘルスチェック: `GET http://127.0.0.1:3000/`

### stdio モードの起動

```bash
npm run start:stdio
```

### 設定ファイルを指定して起動

`--config` / `-c` オプション（または位置引数）で設定ファイル（JSON）を指定できます。

```bash
node dist/index.js --config ./config.json
node dist/index.js --stdio --config ./config.json
node dist/index.js -c=./config.json
```

## 設定

### 環境変数

| 変数名 | 既定値 | 説明 |
| --- | --- | --- |
| `PORT` | `3000` | HTTP サーバーの待ち受けポート（`1〜65535`） |
| `SDCPP_GEN_URL` | `http://127.0.0.1:3001` | 1段目（画像生成）サーバーの URL |
| `SDCPP_POST_URL` | `http://127.0.0.1:3002` | 2段目（ポストプロセス）サーバーの URL |
| `SDCPP_OUTPUT_DIR` | `./output` | 生成画像の保存先ディレクトリ |
| `SDCPP_POSTPROCESS_PROMPT` | `Convert to 3D pixel art.` | 2段目ポストプロセスで使用するプロンプト |
| `SDCPP_POLL_INTERVAL_MS` | `1000` | ジョブ進捗ポーリング間隔（ms） |
| `SDCPP_JOB_TIMEOUT_MS` | `300000` | 各ステージのタイムアウト（ms） |

### 設定ファイル（JSON）

環境変数より優先して `outputDir` と `postProcessPrompt` を上書きできます。`outputDir` に相対パスを指定した場合は、設定ファイルのあるディレクトリ基準で解決されます。

```json
{
  "outputDir": "./output",
  "postProcessPrompt": "Convert to 3D pixel art."
}
```

### 出力ファイル

生成された画像は `outputDir` に以下のファイル名で保存されます（同一秒内に重複した場合は連番サフィックス `-1`, `-2`... を付けて上書きを防ぎます）。

- 1段目: `YYYY-MM-DD-HHmmss-1.png`
- 2段目: `YYYY-MM-DD-HHmmss-2.png`

## 提供ツール: `generate_image`

| パラメータ | 型 | 必須 | 制約 / 既定値 | 説明 |
| --- | --- | --- | --- | --- |
| `prompt` | `string` | はい | 1文字以上 | 生成する画像のプロンプト |
| `width` | `number` | はい | 整数、`1〜512` | 生成する画像の幅（px） |
| `height` | `number` | はい | 整数、`1〜512` | 生成する画像の高さ（px） |
| `negativePrompt` | `string` | いいえ | 既定: `""` | ネガティブプロンプト |
| `steps` | `number` | いいえ | 整数、`1〜50`（既定: `4`） | 1段目生成のサンプリングステップ数 |
| `cfgScale` | `number` | いいえ | `0` より大きく `10.0` 以下（既定: `1.0`） | 1段目生成の CFG スケール |

## テスト方法

### 1. 単体テストの実行

TypeScript のビルド後、モック `fetch` を用いた単体テストを実行します（`stable-diffusion.cpp` サーバーの起動は不要です）。

```bash
npm test
```

Windows PowerShell でスクリプト実行ポリシーにより `npm` がブロックされる場合は `npm.cmd test` を使用してください。

単体テスト（`handlers.test.ts`）では以下を検証しています。
- CLI 引数パース（`--stdio`, `--config`, `-c`, 未知オプションのエラー）
- 設定ファイルの読み込みと相対パス解決、不正 JSON のエラー
- 2段階生成の正常系・進捗通知・PNG 保存
- HTTP エラー、ジョブ失敗、不正 JSON 応答、別オリジン `poll_url` の拒否
- `AbortSignal` によるジョブキャンセル、および通信ハング時のタイムアウトとロック解放

### 2. MCP クライアントからの基本テスト（256×256）

2台の `stable-diffusion.cpp` サーバーと本 MCP サーバーを起動した状態で、MCP クライアントから `generate_image` を呼び出します。

```json
{
  "prompt": "a cute orange cat sitting on a wooden desk, cozy lighting",
  "width": 256,
  "height": 256
}
```

### 3. JSON レイアウト指定テスト（FLUX 3 Image Klein）

1段目の生成モデルに **FLUX 3 Image Klein** を使用している場合、`プロンプト本文 + " " + レイアウト用JSON配列` の形式で構図・配置を指定できます。

#### 指定ルール

- プロンプト本文中の `<background_1>` や `<person_1>` などのタグ名は、JSON 配列内の各要素の `id` と一致させます。
- `bbox` は `[上端, 左端, 下端, 右端]` の形式で、各値を `0`〜`1000` の整数で指定します。
- 画面全体を覆う背景（`[0, 0, 1000, 1000]`）を必ず 1 つ以上指定します。
- 人物などの前景を配置した場合、残りの領域にも全体背景と重なる形で背景詳細（例: `[0, 350, 1000, 1000]`）を指定すると、前景が指定領域を大きくはみ出すのを防げます。

#### 実行例（320×200・左側 AI キャラクター配置）

- `width`: `320`
- `height`: `200`
- `prompt`:

```text
<background_1> <background_2> を背景に <person_1> がこちらを見て微笑んでいる。アニメ風イラスト。 [
  {"id": "background_1", "bbox": [0, 0, 1000, 1000], "desc": "ユーザーの一人称視点から見た、夜の落ち着いた開発ルームの室内。温かみのある間接照明とモニターの光が心地よく広がるアニメ風の背景。"},
  {"id": "background_2", "bbox": [0, 350, 1000, 1000], "desc": "木製デスクの上に置かれたパソコンモニターにソースコードと画像プレビューが表示され、キーボードと温かいコーヒーのマグカップ、奥の窓越しに夜の街の明かりが見える。"},
  {"id": "person_1", "bbox": [150, 0, 1000, 350], "desc": "アニメ風イラストのAIアシスタントの女性キャラクター、腰から上の姿。銀髪に淡い青のメッシュが入ったショートヘア、スマートなヘッドセットと白と紺のテック風ジャケットを着て、こちらを見て優しく微笑んでいる。"}
]
```

## ファイル構成

- `index.ts`: MCP サーバーのエントリポイント（ツール登録・Zod スキーマ・HTTP/stdio 起動・グレースフルシャットダウン）
- `handlers.ts`: 2段階画像生成ハンドラ、非同期ジョブのポーリング・キャンセル制御、設定ファイル/CLI 引数処理
- `handlers.test.ts`: `handlers.ts` の単体テスト
- `package.json` / `tsconfig.json`: パッケージおよび TypeScript ビルド設定
