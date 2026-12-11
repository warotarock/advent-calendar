# fami-buf-gui コンセプト＆アーキテクチャ

## 1. ライブラリが目指すもの

`fami-buf-gui` は、**レトロゲーム機風の 256×240 ドット画面（8×8 ピクセル × 32×30 ブロック）**と **64色パレット** をベースにした、軽量・高速・ゼロ依存の TypeScript 製 GUI ライブラリです。

一般的な Web UI フレームワークや常時 60fps で全画面を再描画するゲームループとは異なり、**「変更があった最小範囲だけを、変更があった瞬間だけ描画する」**という設計思想を貫いています。

---

## 2. 設計コンセプトの 5 本柱

### ① 8×8 ダーティブロック差分レンダリング＆部分 Canvas 転送
- 画面全体（256×240 = 61,440 ピクセル）を 64 色インデックスの `Uint8Array`（VRAM）として保持し、内部で **32×30 = 960 個の 8×8 ブロック** に分割します。
- `FrameBufferRenderer.flush()` では、前フレームの VRAM と現フレームの VRAM を **`Uint32Array` による 32bit ワード単位（4ピクセル同時）** で比較し、差分が検出されたブロックだけを RGBA バッファ（`ImageData`）へ変換すると同時に、変更領域の外接矩形（`dirtyRect`）を算出します。
- `FrameBufferRenderer.present(dirtyRect)` では、変更面積が画面の 50% 未満の場合は 7 引数版 `putImageData` で変更矩形のみを表画面 Canvas へ部分転送し、50% 以上の広範囲更新時は 3 引数版の全画面転送へ自動フォールバックします（ハイブリッド部分反映）。
- VRAM への書き込み自体が 1 回も発生していないフレームは、`hasPendingWrites` フラグにより **走査すら行わず即座に 0ms で終了** します。

### ② イベント駆動オンデマンド描画
- 描画のために常時 `requestAnimationFrame` を回し続ける必要はありません。
- VRAM へ書き込みが発生すると `renderer.onDirty` コールバックが発火し、ホスト側が次フレームで 1 回だけ `flush()` と `putImageData()` を行います。
- カーソル点滅やゲージ演出などのアニメーションが必要な場合も、`ctx.addTicker(intervalMs, cb)` / `commander.addTicker(intervalMs, cb)` により **Ticker が 1 件以上登録されている間だけ** ループが稼働し、ノード破棄・レイヤー閉鎖・`dispose()` 時に自動停止します。

### ③ 宣言的初期構築 × オブジェクト指向の動的更新
- 初期画面レイアウトは `FamiCommander.mount([...])` へ型安全なツリー定義（`FrameDef`, `TextDef`, `MenuDef`, `IconButtonDef`, `SliderDef`, `CheckboxDef`, カスタムノード `nodeof`）を渡して宣言的に構築します。
- 動的な表示更新は以下の方法をシームレスに併用でき、いずれもマイクロタスクによる一括更新予約（`scheduleUpdate`）によって明示的な `commander.update()` 呼び出しなしで自動反映されます（即時同期実行したい場合は `commander.update()` を直接呼ぶことも可能です）：
  - **状態オブジェクト（`commander.state(init)` / `UiState<T>`）**: `hp()` で現在値を参照し、`hp.set(val)` または `hp.update(prev => ...)` で更新すると、値が変化したときのみ自動で再描画が予約される。`Bindable<T>` プロパティへそのまま直接渡すことも、算出関数内で呼び出すことも可能。
  - **リアクティブバインディング（`Bindable<T>`）**: `text: () => ...` や `visible: () => ...` のようにゲッター関数を渡しておき、更新時に自動同期する。
  - **直接メソッド操作**: `mount()` の戻り値（`id` 付きノードの型付きマップ）から `setText()`, `setPosition()`, `setVisible()` 等を呼び出す。
- UI ツリー側でも `isDirty` フラグと移動前矩形（`prevBounds`）の背景復元・AABB 交差判定（`intersects`）を行い、**変更のあったノードとそれに重なる領域のみ**を再描画します。

### ④ 動的モーダルレイヤーと統一フォーカス管理
- ポップアップやサブメニューは `pushLayer()` / `popLayer()` / `clearLayers()` でスタック管理できます。
- モーダルレイヤー表示中は、背後のフォーカス状態を自動スナップショット保存し、ポインターのヒットテストやキーボード入力を最上位レイヤーへスコープ限定します。
- クリックおよび `Tab` / `Shift+Tab` によるフォーカス移動に対応し、キーボード（矢印キー / Enter / Space / Esc）とマウス（ピクセル精度のドラッグ追従を含む）の両方で一貫した操作性を提供します。
- `COLOR.TRANSPARENT` および `renderer.registerColor(baseColor, alpha)` / `ctx.registerColor(baseColor, alpha)` により、完全透明背景や任意の不透明度を持つ半透明ウィンドウをゲーム画面 Canvas の上へオーバーレイ表示できます（`ctx.registerColor` で登録した色はノード破棄・レイヤー閉鎖時に自動解放されます）。

### ⑤ ランタイム依存ゼロ＆クリーンなパッケージ分離
- ライブラリ本体（`src/lib/`）は外部ランタイム依存を持たず、プレイグラウンド（`src/playground/`）から完全に独立しています。
- 独自コンポーネントは `UiNode` サブクラスを `{ nodeof: ... }` で組み込むか、定義配列を返す関数形式コンポーネントとして再利用できます。
- `npm run build`（`tsconfig.lib.json`）により、`dist/` 配下へ ESM（`.js`）と型定義（`.d.ts`）のみを出力し、そのまま npm パッケージとして利用できます。

---

## 3. アーキテクチャ全体像

```mermaid
flowchart TD
    App["アプリ / プレイグラウンド (イベント駆動)"]
    Cmd["FamiCommander\n(ツリー管理・Bindable同期・フォーカス・レイヤー・Ticker)"]
    Nodes["UiNode 群\n(Frame / Text / Menu / IconButton / Slider / Checkbox / Custom)"]
    Font["FontGlyphCache\n(8x16 / 16x16 1bitグリフキャッシュ)"]
    FB["FrameBufferRenderer\n(256x240 VRAM / 8x8 32bit差分検出 / パレット変換)"]
    Canvas["HTMLCanvasElement\n(ImageData → 2D Context)"]

    App -->|"dispatchKey / dispatchPointer*"| Cmd
    Cmd -->|"ダーティノードのみ render()"| Nodes
    Nodes -->|"文字グリフ参照"| Font
    Nodes -->|"fillBlock / blit8x8Pattern / fillRectPx"| FB
    FB -->|"onDirty 通知"| App
    App -->|"flush() → putImageData()"| Canvas
```

---

## 4. モジュール構成

| レイヤー | パス | 役割 |
| --- | --- | --- |
| 共通定義 | `src/lib/common/` | 64色パレット（`NES_PALETTE_RGBA`, `COLOR`）、座標・統計・`Bindable<T>`・`UiState<T>` 型定義 |
| 低レベル描画 | `src/lib/renderer/` | `FrameBufferRenderer`、9スライス枠パターン（`FRAME_PRESETS`）、`FontGlyphCache` |
| UI コマンダー | `src/lib/commander/` | `FamiCommander`、各種組み込み `UiNode` 実装 |
| 公開エントリ | `src/lib/index.ts` | npm パッケージとしての公開 API バレルエクスポート |
| プレイグラウンド | `src/playground/` | RPG メニューデモ、オーバーレイデモ、UI コンポーネント、カスタム要素、各種テスト、描画ベンチマーク |
