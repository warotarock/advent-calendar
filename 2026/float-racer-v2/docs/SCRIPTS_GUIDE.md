# CLI スクリプト利用ガイド（SCRIPTS GUIDE）

本プロジェクト（HYPER FLOAT GP）に含まれる開発・ビルド・アセット生成・検証用 CLI スクリプトの使い方まとめです。

> [!NOTE]
> **Windows PowerShell で `npm run ...` が実行ポリシーエラーになる場合**
> `npm.ps1` の実行が制限されている環境では、`npm run <name> -- <args>` の代わりに `node scripts/<script>.mjs <args>` または `npm.cmd run ...` で直接実行できます。

---

## 1. 開発サーバー・ビルド

| 用途 | `npm` コマンド | `node` 直接実行 |
| :--- | :--- | :--- |
| 開発サーバー起動（`http://localhost:5173`） | `npm run dev` | `node ./node_modules/vite/bin/vite.js --host 0.0.0.0 --port 5173` |
| 型チェック＋本番ビルド（`dist/` 出力） | `npm run build` | `node ./node_modules/typescript/bin/tsc --noEmit` → `node ./node_modules/vite/bin/vite.js build` |
| ビルド結果プレビュー（`http://localhost:4173`） | `npm run preview` | `node ./node_modules/vite/bin/vite.js preview --host 0.0.0.0 --port 4173` |

---

## 2. 6面図 3Dボクセルモデル生成 (`generate-model`)

- **実体**: `scripts/generate-machine-model.mjs`（内部エンジン: `src/voxel/SixViewVoxelEngine.ts`）
- **機能**: 6面図ドット絵（PNG / JPG）から 64×64×64 の 3D ボクセルモデル（`.vmodel.json`）および左側面 64×64 サムネイル（`_thumb.png`）を生成します。

### 基本コマンド

```bash
# assets/machines 内の全画像を public/models へ一括変換（デフォルト）
npm run generate-model
node scripts/generate-machine-model.mjs

# 特定の1機だけ再生成する（例: machine_003.png）
npm run generate-model -- --input assets/machines/machine_003.png --out public/models/machine_003.vmodel.json
node scripts/generate-machine-model.mjs --input assets/machines/machine_003.png --out public/models/machine_003.vmodel.json
```

### オプション一覧

| オプション | デフォルト | 説明 |
| :--- | :--- | :--- |
| `--input <path>` | `assets/machines` | 入力ディレクトリまたは単一画像ファイル（`.png` / `.jpg` / `.jpeg`） |
| `--out <file>` | （自動決定） | 単一ファイル指定時の出力 `.vmodel.json` パス（同ディレクトリに `*_thumb.png` も出力） |
| `--out-dir <dir>` | `public/models` | ディレクトリ一括変換時の出力先フォルダ |
| `--grid <n>` | `64` | ボクセル解像度（`64` で 64×64×64、アトラス 192×128） |
| `--tolerance <n>` | `10` | 背景透過処理（外周フラッドフィル）の色許容値（透過済みPNGの場合は自動スキップ） |

### 備考
- 各機体（`machine_001` 〜 `machine_042`）のスラスター配置・炎カラーは `scripts/generate-machine-model.mjs` 内のプリセット定義で管理されています。
- 新規マシンをゲーム内一覧に追加する場合は、`src/entities/machines.ts` にエントリを追加してください（性能は既存4プリセット `PERF_BALANCED` / `PERF_SPEED` / `PERF_AGILE` / `PERF_HEAVY` のいずれかを割り当てます）。

---

## 3. コース設計・バランス検証 (`analyze-course`)

- **実体**: `scripts/analyze-course.mjs`（ロジック本体: `src/tools/courseAnalyzer.ts`）
- **機能**: 実物理エンジン（`MachinePhysics` / `CollisionSystem` / `CpuController`）を用いたヘッドレスシミュレーションにより、建物干渉・微小浮き（マイクロホップ）・復帰不能コースアウト・イン／アウトライン差・40台レースの4性能プリセット別バランスを自動検証します。

### 基本コマンド

```bash
# 全6コースを検証
npm run analyze-course
node scripts/analyze-course.mjs

# 特定コースのみ検証（高速）
npm run analyze-course -- --course skyline-circuit
node scripts/analyze-course.mjs --course skyline-circuit

# JSON 形式でレポート出力
npm run analyze-course -- --course skyline-circuit --json
node scripts/analyze-course.mjs --course skyline-circuit --json
```

### 指定できる主なコース ID
- `skyline-circuit` / `hyper-helix-loop` / `solar-canyon` / `orbital-ring` / `tempest-jungle` / `arctic-aurora`（定義元: `src/track/courses.ts`）

---

## 4. BGM 品質チェック (`lint-bgm`)

- **実体**: `scripts/lint-bgm.mjs`（ロジック本体: `src/tools/bgmLinterCli.ts` / `src/audio/MusicLinter.ts`）
- **機能**: `src/audio/songs/*.ts` の楽曲データを音楽理論・SFC風チープサウンド設計ルールに基づいて採点・検証します。

### 基本コマンド

```bash
# 全曲を検証
npm run lint-bgm
node scripts/lint-bgm.mjs

# 特定曲のみ検証
npm run lint-bgm -- --song title
node scripts/lint-bgm.mjs --song skyline-circuit

# JSON 形式で出力
npm run lint-bgm -- --json
node scripts/lint-bgm.mjs --json

# リンター自体のセルフテストを実行
npm run lint-bgm -- --self-test
node scripts/lint-bgm.mjs --self-test
```

詳細なルール仕様は `docs/MUSIC_LINTER_SPEC.md` および `docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md` を参照してください。
