# 新プログラミング言語 言語仕様書

> [!NOTE]
> 本ドキュメントは、**タスクの完了保証（`todo` / `completes` / `done`）とライフサイクル検証**を中核に据えたTypeScriptトランスパイル言語の仕様書です。本言語はランタイムに独自の `Todo` / `Done` オブジェクトを持たず、**既存コードへのメタ情報付加とコンパイル時の静的解析**によってゼロコストで安全性を保証します。

---

## 1. 概要・コンセプト

本言語は、**「やるべきこと（Todo）の発生・前提・完了をコンパイル時に静的に保証する」** ことを最大の特徴とし、インデントベースの簡潔な構文を備えたプログラミング言語です。

- **ベース言語・出力ターゲット**: TypeScript（文法差異以外の機能・型・標準APIはTypeScriptに準拠し、最終的にメタ情報を除去した標準TypeScriptコードへトランスパイルする）
- **型システムのスコープ（初期フェーズ）**: 基本的な型注釈・ジェネリクス・クラス/インターフェースを扱い、高度な型パズル（複雑なConditional Typesや再帰的Mapped Typesなど）は初期対象外とする
- **開発体験**: CLIビルドツールとVisual Studio Code拡張機能（シンタックスハイライト、リアルタイムエラー表示、定義への移動、タスク状態ホバーなど）を提供する

---

## 2. 字句構造と基本文法

### 2.1 インデントブロック構文

本言語では、`{}` によるコードブロックではなく、**インデント（字下げ）によってブロックを表現**します。

- ブロックを開始する構文の次の行から、**半角スペース2つ（2スペース固定）** でインデントを1段階深くしてブロック内の文を記述します。
- インデントが元の深さに戻った時点でブロックが終了します。
- タブ文字や2の倍数以外のインデントは構文エラーとなります。

### 2.2 セミコロンの禁止

- **行末にセミコロン（`;`）を記述しません。**
- 行末にセミコロンが記述されている場合は **構文エラー（コンパイルエラー）** となります。
- 1行に複数の文をセミコロンで繋げて書くことも禁止します。

### 2.3 コメント

TypeScriptと同様に以下のコメント形式をサポートします。
- 単一行コメント: `// コメント`
- 複数行コメント・JSDoc: `/* コメント */`, `/** ドキュメントコメント */`

### 2.4 変数宣言と型定義

TypeScriptと同様に `const`、`let`、および型エイリアス（`type`）を使用します。

```typescript
let x = 10
let y = 20
const z = x + y

type RenderLoopMode = 'loading' | 'ready' | 'closed'
```

### 2.5 条件分岐（`if` / `else if` / `else`）

- 条件式を囲む `()` は不要です（演算子の優先順位を明示するなど条件式の一部として `()` を書くことは可能です）。
- **インデントブロック形式**: ブレース `{}` を使わない場合は、必ず改行してインデントブロック構文で記述します。
- **1行ブレース形式**: `{}` を使用することで1行で記述することも可能です。
- **ステップラベルの付与**: ライフサイクルスコープ内では、条件式の後ろに `steps <Step名>` を付与できます（詳細は [4.3節](#43-定期実行とステップ遷移宣言steps--loops) を参照）。

```typescript
// インデントブロック形式
if x > 10
  let y = 20
  let z = x + y
else if x === 10
  console.log('equal')
else
  console.log('less')

// 1行ブレース形式
if x > 10 { console.log('hello') }
```

### 2.6 繰り返し（`for`）

`for` 文も `()` は不要で、インデントブロック構文で本体を記述します。

```typescript
// カウンターループ
for let i = 0; i < 10; i++
  console.log(i)

// for-of ループ
for const item of items
  console.log(item.value)
```

### 2.7 配列・オブジェクトリテラル

配列（`[]`）およびオブジェクト / JSON（`{}`）は、通常のJavaScript/TypeScript形式とインデントブロック形式の2通りで記述できます。

- **インデントブロック形式**:
  - `[]` または `{}` の直後に改行し、インデントブロックとして要素・プロパティを記述します。
  - **1行が1項目**となり、**項目区切りのカンマは記述しません**。
  - 空行やコメントのみの行は無視されます（配列において空行が `undefined` を生成することはありません。`undefined` が必要な場合は明記します）。

```typescript
// 配列（インデントブロック形式）
let array = []
  'first item'
  'second item'
  []
    'nested array'

// オブジェクト（インデントブロック形式）
let obj = {}
  key: 'value'
  nested: {}
    key2: 'value2'
```

### 2.8 関数定義・アロー関数

#### 通常形式
関数名と引数リスト `(...)` を1行に書き、本体をインデントブロックで記述します。アロー関数でメタセクションを持たない場合は、`() => {}` の直下から本体を記述します。

```typescript
function myFunction(arg1: string)
  console.log('hello' + arg1 + '!')
```

#### 拡張インデント形式（`function` およびアロー関数 `=> {}`）
引数リスト部分を `()` とのみ記述して改行するか、アロー関数の本体を `() => {}` と記述して改行し、インデントブロック内で `arguments`（引数）、`returns`（戻り値）、`scope`（所属スコープ）、`steps`（遷移宣言）、`completes`（完了宣言）、`todo`（引数・`this` への追加タスク宣言）、`guards`（ガード宣言）、`body`（本体）などのセクションに分けて記述できます。

```typescript
function myFunction()
  arguments
    /** 名前 */
    arg1: string
    /** 番号 */
    arg2: number
  returns
    /** 戻り値無し */
    void
  body
    console.log('hello' + arg1 + ' No. ' + arg2.toFixed(2) + '!')
```

### 2.9 関数呼び出し

通常の `func(arg1, arg2)` 形式に加え、インデントブロック形式での呼び出しが可能です。

1. **全引数インデントブロック形式**:
   - 関数呼び出しの括弧を `()` とのみ記述して改行し、インデントブロックで引数を1行ごとに記述します（カンマ不要）。
   - **構文制約**: `()` の後ろ、および各項目の後ろには空白とコメント以外は記述できません。空行やコメントのみの行は無視されます。
2. **残余引数インデントブロック形式（トレイリング引数構文）**:
   - 先頭の引数を括弧内に記述し、残りの引数（コールバック関数など）を次の行からインデントブロックで渡すことができます。

```typescript
// 全引数インデントブロック形式
myFunction()
  arg1
  arg2

// 残余引数インデントブロック形式
getElement('release').addEventListener('click')
  () => {}
    closeBitmap(bitmap)
```

### 2.10 クラス定義

`class` キーワードに続き、継承（`extends`）、実装（`implements`）、アクセス修飾子ブロック（`public`, `private` 等）、`constructor`、メソッドをインデントブロック構文で記述します。

```typescript
class MyClass
  extends
    Class1
  implements
    Interface1
    Interface2

  public
    publicValue1 = 0
    publicValue2 = 'hello!'

  private
    privateValue: number

  constructor()
    this.privateValue = 0

  method()
    console.log(this.publicValue1)
    console.log(this.publicValue2)
    console.log(this.privateValue)
```

### 2.11 モジュール（`import` / `export`）

`import` および `export` は TypeScript と同様に記述します（行末セミコロンは記述しません）。

---

## 3. タスク状態管理とライフサイクル修飾

### 3.1 基本思想（メタ情報付加と静的解析モデル）

通常のプログラミングでは「後片付けの呼び出し忘れ」「未初期化リソースの使用」「処理順序の取り違え」といったミスが実行時まで発覚しません。本言語では、**線形型（Linear Types）/ アフィン型（Affine Types）** や **型状態（Typestate）** に近いアプローチを、**既存コードへのメタ情報付加と静的解析**によって実現します。

- ランタイムに専用の `Todo` / `Done` インスタンスは存在しません。
- 通常の値（例：`BitmapImage`、`GPUTexture`）を受け取る変数や関数シグネチャに対し、コンパイラが内部的に**「未完了のタスク（Todo状態）」**や**「完了済みのタスク（Done状態）」**のメタ情報を付与して追跡します。
- 未完了のタスクが消費されないままスコープや終了境界を抜けると、コンパイルエラーとなります。

```mermaid
flowchart LR
    A["todo によりタスク発生"] --> B{"completes で消費されたか？"}
    B -->|"はい（全条件を満たした）"| C["正常終了（コンパイル成功）"]
    B -->|"いいえ（スコープ・ends到達）"| D["コンパイルエラー（未完了のタスクが存在）"]
```

### 3.2 `todo` 修飾（責務の発生）

関数の戻り値型に続けて `todo <Task型式>` を記述すると、その関数・メソッドの戻り値を受け取った変数に `<Task型式>` の未完了タスク（および生成元 Origin）が付与されます。

> [!IMPORTANT]
> **`todo` の明示必須ルール**: 関数内部で生成した未完了タスク付きリソースを `return` で呼び出し元に委譲する場合、その関数自身の戻り値型にも `todo <Task型式>` を**明示的に記述する必要があります**（呼び出し先からの自動継承は行われず、`todo` が明記されていない場合はコンパイルエラーとなります）。

```typescript
// 通常関数での例
function createSafeImageBitmap(src: ImageBitmapSource): BitmapImage todo CloseBitmapTask
  // ... 生成処理

// 非同期関数での例
async function openSafeFile(path: string): Promise<SafeFile> todo CloseFileTask
  // ... ファイルを開く処理

// 拡張インデント形式での例（戻り値への todo）
function createSafeImageBitmap()
  arguments
    src: ImageBitmapSource
  returns
    BitmapImage todo CloseBitmapTask
  body
    // ... 生成処理

// ミュータブルな状態遷移の例（既存の引数 tex に ReleaseTextureTask を付与）
function initializeTexture()
  arguments
    tex: GPUTexture
  completes
    tex: CreateTextureTask
  todo
    tex: ReleaseTextureTask
  body
    tex.initialized = true
```

> [!NOTE]
> **引数・`this` への `todo`（ミュータブル状態遷移）**: 戻り値ではなく既存の引数やメソッドのレシーバ `this` に新しいタスクを付与する場合は、通常形式でも拡張形式でも `todo <変数名>: <Task型式>`（例：`todo tex: ReleaseTextureTask`、`todo this: ReleaseTextureTask`）のように対象変数名を明記します。これにより、戻り値への `todo` との曖昧さを防ぎます。

### 3.3 `completes` 修飾（責務の消費）

関数・メソッドのシグネチャの後ろ（または拡張インデント形式の `completes` セクション）に、完了させるタスクを **`<変数名>: <Task型式>`** の形式で明記します（メソッドのレシーバが対象の場合は `this: <Task型式>` と記述します）。

```typescript
// 関数の場合（引数 bitmap の CloseBitmapTask を消費する）
function closeBitmap(bitmap: BitmapImage) completes bitmap: CloseBitmapTask
  // ... 解放処理

// メソッドの場合（レシーバ this の CloseBitmapTask を消費する）
class SafeImageBitmap
  close() completes this: CloseBitmapTask
    // ... 解放処理

// 複数引数がある場合（src の CloseBitmapTask のみを消費し、dst には影響を与えない）
function copyAndClose(src: BitmapImage, dst: BitmapImage) completes src: CloseBitmapTask
  // ... コピーと src の解放処理

// 拡張インデント形式で複数変数の複合タスクを同時に完了する例
function closeBatch()
  arguments
    bmp1: BitmapImage
    bmp2: BitmapImage
  completes
    bmp1: CloseBitmapTask
    bmp2: TaskA & TaskB
  body
    // ...
```

### 3.4 `done` 修飾（先行完了の要求）とタスクの連鎖

`todo` が「発生源から未来に向けた義務」であるのに対し、WebGPUのテクスチャのように「利用する前に初期化が完了していなければならない」といった**過去（上流）に向けた順序要求**を、引数型への **`done <Task型式>`** で表現します。

- ローカルな `if` ガードだけでは「初期化処理自体を書き忘れたままスキップされる」不具合を見逃しますが、引数に `done` を要求することで、**上流の経路で実際に該当タスクが完了しているかをスコープを越えて静的に検証**できます。
- また、「未初期化枠の用意（`todo CreateTexture`）→ 実体生成（`completes CreateTexture` かつ `todo ReleaseTexture`）→ 描画利用（`done CreateTexture`）→ 解放（`completes ReleaseTexture`）」のようにタスクを連鎖させることで、未初期化利用・解放前の利用・解放漏れを一貫して防げます。

```typescript
// 描画利用側：呼び出し時点で CreateTexture が完了済みであることを要求する
function drawFrame(texture: GPUTexture done CreateTexture)
  // ... 描画処理
```

### 3.5 `guards` 修飾（完了状態の型ガード）

`if !isBitmapClosed(bitmap) return` のようなガード判定を行う関数に `guards <変数名>: <Task型式>` を付与することで、型システムが「`true` と判定された分岐側では該当タスクが完了済み（消費済み）である」と認識できます（言語組み込みの判定関数 `isCompleted` 等も同様の扱いとなります）。

```typescript
function isBitmapClosed(bitmap: BitmapImage): boolean guards bitmap: CloseBitmapTask
  // ... 完了済みかどうかを返す

// 複数引数がある場合の指定例
function isTargetClosed(target: BitmapImage, fallback: BitmapImage): boolean guards target: CloseBitmapTask
  // ...
```

### 3.6 複合タスク演算（`&` / `|` / `()`）

1つの処理に対して複数の必須タスクが発生したり、排他的な選択肢が発生したりする場合、TypeScriptの型演算子と同じ **`&`（AND）**、**`|`（OR）**、および **括弧 `()` によるグルーピング** を用いて複合タスクを表現します。

1. **AND複合タスク（`TaskA & TaskB`）**: `TaskA` と `TaskB` の**両方**を完了する必要があります。別々の関数・タイミングで1つずつ `completes` によって部分消費でき、すべてのタスクが消滅した時点で完了となります。
2. **OR複合タスク（`TaskA | TaskB`）**: `TaskA` と `TaskB` の**どちらか一方**を完了すれば全体が完了となります（片方を完了した後に他方を呼ぶと二重消費エラーになります）。
3. **括弧 `()` を用いたネスト演算**: `(CommitTask & WriteAuditLogTask) | RollbackTask` のように、AND と OR を組み合わせて複雑な完了条件を表現できます。

```typescript
// 複合タスクの例：「コミットして監査ログを書く」か「ロールバックする」かのどちらかが必須
function beginTransaction(): Transaction todo (CommitTask & WriteAuditLogTask) | RollbackTask
  // ...

function commit(tx: Transaction) completes tx: CommitTask
  // ...
function writeAuditLog(tx: Transaction) completes tx: WriteAuditLogTask
  // ...
function rollback(tx: Transaction) completes tx: RollbackTask
  // ...

// 利用例1：commit した場合は WriteAuditLogTask が残るため、両方呼ぶ必要がある
const tx1 = beginTransaction()
commit(tx1)         // 残りタスク: WriteAuditLogTask
writeAuditLog(tx1)  // 残りタスク: なし（完了！）

// 利用例2：rollback した場合は OR の右辺が満たされるため、即座に全体が完了する
const tx2 = beginTransaction()
rollback(tx2)       // 残りタスク: なし（完了！）
```

- **静的解析における簡約**: コンパイラは各リソースの未完了タスクを論理式として保持し、`completes TaskX` が呼ばれるたびに該当タスクを「完了（`True`）」として式を簡約します（例：`True & Rest → Rest`、`True | Rest → True`）。最終的に式が `True` に簡約されれば完了とみなされます。

### 3.7 既存 API との連携（ラッパー方式）

既存のブラウザ API や Node.js API（`.d.ts`）は元々タスク情報を持たないため、標準ライブラリやアダプタモジュール（例：`std/dom`、`std/fs`）側で既存 API をラップし、関数シグネチャに `todo` / `completes` / `done` / `guards` を付与します。

| カテゴリ | 発生（`todo`） | 必須となる後続処理（`completes`） |
| :--- | :--- | :--- |
| **リソース解放** | `createSafeImageBitmap()`、ファイル/ストリームを開く、WebGLバッファ生成 | `closeBitmap()`、`file.close()`、`buffer.destroy()` |
| **トランザクション・排他制御** | DBトランザクション開始、ロック取得 | `commit()` / `rollback()`、`lock.release()` |
| **サーバーレスポンス・Ack** | HTTPリクエスト受信、メッセージキュー受信 | `res.send()`、`msg.ack()` / `msg.nack()` |
| **イベント・購読解除** | `addEventListener()`、`subscribe()` | `removeEventListener()`、`unsubscribe()` |

---

## 4. スコープと実行順序の検証

### 4.1 ライフサイクルスコープ（`scope`）と終了宣言（`ends`）

UIイベントや非同期コールバックのように、実行順序がコードの記述順だけでは一意に決まらないプログラムにおいて「解放処理の前にシステムが終了する」といった不具合を静的に防ぐため、**名前付きライフサイクルスコープ**を導入します。

- **`scope <Scope名>`**: 関数やファイルがどのライフサイクルに属するかを宣言します。その内部で発生した未完了タスクは指定されたスコープに紐づきます。
- **`ends <Scope名>`**: 指定スコープの「終了点」を宣言します。コンパイラは **`ends` で示された終了処理を終えるすべてのパス上で、そのスコープ内のタスクが完了済み（または中断ガード済み）であること** を検証します。用途に応じて以下の3通りの記述方法を使い分けます。
  1. **定義側での指定（専用関数）**: `function closeAppWindow() ends WindowsScope` のように、スコープ専用の終了関数に1度だけ記述します。
  2. **呼び出し側での指定（汎用関数）**: `closeWindow() ends WindowsScope` のように、汎用関数を終了点として呼び出す箇所に記述します。
  3. **インデントブロック形式**: 複数の文からなる終了処理を `ends <Scope名>` のブロックとしてまとめて記述します。

```typescript
const main = () => {}
  scope WindowsScope
  body
    // createSafeImageBitmap が todo CloseBitmapTask を発生させる
    const bitmap = createSafeImageBitmap('')

    getElement('release').addEventListener('click')
      () => {}
        closeBitmap(bitmap)

    getElement('exit').addEventListener('click')
      () => {}
        // このガード（および return）が無い場合、closeWindow() の行で未解決エラーになる
        if !isBitmapClosed(bitmap)
          return

        // 汎用関数を呼び出す側で WindowsScope の終了を明示
        closeWindow() ends WindowsScope

addEventListener('DOMContentLoaded', main)
```

### 4.2 スコープ所属の自動判定と明記（ファイル単位・関数単位）

コールグラフ内の関数がどのスコープに属するかは、**自動判定を基本とし、曖昧な場合はエラーとして明記を要求**します。

1. **明記構文（最優先）**: 関数単位の指定（`function foo() scope RenderLoop` / `scope none`）が最優先され、次にファイル先頭のデフォルト指定（`scope RenderLoop` / `scope none`）が適用されます。
2. **サードパーティー製関数**: スコープに含めません（解析対象外）。
3. **スコープ内への自動取り込み**: 単一スコープのコールグラフ配下からのみ呼ばれる関数や、そのスコープ固有の状態変数・`steps`・`ends` を扱う関数は、明記なしでも自動的にそのスコープの一部として解析されます。
4. **共有関数・純粋関数（スコープ外）**:
   - 引数のみで完結する関数や副作用のない純粋関数は、特定のスコープには属しません（タスクを発生・消費せず、スコープも終了させない）。
   - 未完了タスクを持つ変数を引数に渡した場合は**借用（所有権は呼び出し元に残る）**として扱われ、引数に対する前提条件（`done` 等）のみが呼び出し側の各スコープ文脈で照合されます。また、戻り値がリソース型の場合は引数の生成元（Origin）を引き継ぎます。
   - `scope none` が指定された関数からは、特定スコープに属する外部のタスク付き変数を直接変更・消費することはできません。
5. **曖昧なケースのエラー化**: 複数スコープから呼ばれるにもかかわらず外部の共有変数を直接読み書きしているなど、所属を一意に決められない関数はコンパイルエラーとし、明記を促します。

```typescript
// ファイル先頭でのデフォルト指定（このファイル内の関数を原則スコープ外とする）
scope none

export function normalizeVector(v: Vec3): Vec3
  // ...

// 関数単位での個別指定（ファイル先頭の指定より優先される）
export function onRenderTick() scope RenderLoop
  // ...
```

### 4.3 定期実行とステップ遷移宣言（`steps` / `loops`）

`requestAnimationFrame` などの定期実行プログラムでは、状態変数（`mode` 等）に応じて実行される処理が切り替わるため、コードの記述順と実行順が一致しません。本言語では専用クラスを強制せず、**既存のコード構造（変数・`if` 文・クロージャ）にステップ順序のメタ情報を付加するゼロコスト方式**で順序検証を行います。

#### ステップ遷移の記述ルール
- **遷移パス（`>`）の列挙**: `steps` ブロック内に `A > B > C` の形式で実行順序を宣言します。途中終了や分岐・複数ステップを跨ぐ戻りがある場合は、複数行に分けて遷移パスを列挙できます。
- **反復ステップ（`loops <Step名>`）**: 無印のステップは「1回実行」とみなされます。アニメーションループのように同一ステップが繰り返し実行される箇所は `loops Render` と記述します（内部的には `Render > Render` の自己ループと同義です）。
  - `loops` が付いた反復ステップ内で、ループ外の変数に新しくタスクを上書き代入する処理を書いた場合、「次フレームでの上書きリークの恐れあり」としてコンパイルエラーになります。
- **終了遷移（`ends`）**: パスの末尾に `ends` と記述することで、その経路が `ends <Scope名>` によるスコープ終了へ到達することを表します。

```typescript
type RenderLoopMode = 'loading' | 'ready' | 'closed'
let mode: RenderLoopMode = 'loading'
let shouldClose = false
let texture = initEmptyTexture() // todo CreateTexture が発生

function startApp()
  addEventListener('close', onClose)
  renderLoop()

function renderLoop()
  scope RenderLoop
    steps
      Loading > loops Render > ends
      Loading > ends
  body
    onFrame()
    if mode !== 'closed'
      requestAnimationFrame(renderLoop)

// renderLoop 配下で使用されているため自動的に RenderLoop スコープとして解析される
function onFrame()
  if mode === 'loading' steps Loading
    // Loading は1回実行ステップ。古い枠の CreateTexture を消費し、新たに ReleaseTexture が発生
    texture = initTexture(texture)
    if shouldClose
      ends RenderLoop
        releaseTexture(texture)
        mode = 'closed'
    else
      mode = 'ready'
  else if mode === 'ready' steps Render
    // Render より前の Loading で CreateTexture が消費済みであるため OK
    drawFrame(texture)
    if shouldClose
      // 複数ステートメントからなる終了処理を ends ブロックで記述
      ends RenderLoop
        releaseTexture(texture) // ReleaseTexture を消費しないとエラー
        mode = 'closed'

function onClose()
  shouldClose = true
```

> [!IMPORTANT]
> **信頼境界（プログラマーの責任範囲）**: コンパイラは `mode` などの状態変数の値そのものは追跡せず、プログラマーが付与した `steps` ラベルと遷移宣言に基づいてタスクの発生・前提（`done`）・消費（`completes`）・終了（`ends`）の整合性を検査します。したがって、条件式とラベルの対応（例：`mode === 'loading'` に正しく `Loading` を対応させること、および状態変数の更新）は実装者が担保する信頼境界となります。

---

## 5. 静的解析仕様

### 5.1 個別インスタンスの同一性保証（生成元IDの静的追跡）

単なるタスク型名の一致だけでは、`bitmap1` と `bitmap2` の2つを生成したときに「`bitmap1` だけを閉じて `bitmap2` がリークする」といった取り違えを防げません。これを防ぐため、**コンパイラによる生成元ID（Origin / Provenance）の静的追跡**を行います。

`const bitmap = createSafeImageBitmap('')` のように変数で受け取ると、コンパイラ内部ではその変数の型に「生成元（ファイル名・行番号等）に紐づく未完了タスク情報」が付加された状態として追跡されます。

### 5.2 配列・コレクションへの格納とタスク情報の積み上げ

未完了タスクを持つ変数を配列に格納した場合、その配列自体にタスク情報が受け継がれます。このとき発生元を1つに集約せず、**配列に対して各要素の生成元（Origin）をすべて積み上げて保持**し、コンパイル対象の全コードを通した静的解析で消費漏れを検出します。

```typescript
const bitmaps = []
bitmaps.push(createSafeImageBitmap(src1)) // Origin #1 が積まれる
bitmaps.push(createSafeImageBitmap(src2)) // Origin #2 が積まれる

// 配列内のすべての要素（積まれたタスク）が消費されない限りエラー
for const bmp of bitmaps
  closeBitmap(bmp)
```

### 5.3 制御フローおよびステップ解析ルール

コンパイラの制御フロー解析（Control Flow Analysis）およびステップ解析では、以下を厳密に検査します。

1. **分岐（`if` / `else`）とステップ経路**:
   - `if` ブロック内でタスクを消費し、`else` ブロック内で消費しない場合、合流時点で未消費の可能性があるとしてエラーとする（`guards` による型ガード付きの早期 `return` は除く）。
   - `steps` で宣言されたすべての遷移パス（通常終了ルート・途中終了ルート等）において、終了地点までにタスクの未消費や未初期化解放がないかを検査する。
2. **ループ（`for` および `loops` ステップ）**:
   - ループ内でタスクを生成した場合、同じイテレーション内で消費されるか、配列等に積み上げてループ外で消費される必要がある。反復ステップ内での外部変数への無防備なタスク上書き生成は禁止する。
3. **上書き代入によるリークの禁止**:
   - 未消費のタスクを保持している変数に対し、そのタスクを消費しないまま別の値を再代入（上書き）して消費不能にすることはコンパイルエラーとする。
4. **早期リターン / 例外 / 終了境界**:
   - `return` や `throw`、および `ends <Scope名>` 到達（または `ends` ブロック完了）時点で未消費のタスクが残っていればエラーとする（そのリソースを戻り値として呼び出し元に委譲する場合は除く）。
5. **解放・消費後の参照および二重消費の禁止（Use-after-complete の禁止）**:
   - 1度消費・解放したリソース変数を、その後再び参照（利用）したり、二重に消費・解放しようとした場合はエラーとする（ただし、`completes` と同時に同じ引数へ新しい `todo` が付与された場合は新たな未完了状態として再活性化される）。
6. **未完了タスクを持つ変数のエイリアス禁止**:
   - 未完了タスクを保持する変数を単純に別の変数へ代入して別名（エイリアス）を作ることは禁止する（ミュータブル状態遷移時に別名との状態不整合を防ぐため）。

---

## 6. TypeScriptへのトランスパイル方針

本言語のソースコード（仮拡張子: `.td` 等）は、コンパイラによって標準的なTypeScript（`.ts`）へ変換されます。

- **構文の変換**:
  - インデントブロック → `{ ... }` への変換、および適切なセミコロンの補完
  - インデント配列 `[]`・インデントJSON `{}` → カンマ区切りの標準リテラルへの変換
  - 拡張関数定義・アロー関数（`arguments` / `returns` / `body`） → JSDoc付き標準TypeScript関数・アロー関数への変換
  - 残余引数インデントブロック → 標準の関数呼び出し引数リストへの展開
  - クラス内の `public` / `private` ブロック → 各メンバーへのアクセス修飾子の展開
  - `todo` / `completes` / `done` / `guards` / `scope` / `steps` (`loops`) / `ends` 等のメタ情報・ブロック → 静的解析で検証したのち、出力TS上はメタ情報を除去した標準のTypeScriptコード・シグネチャへ変換（`ends` ブロックは内部の文を展開）
- **ゼロコスト抽象化**:
  - コンパイラが未消費・二重消費・解放後参照・上書きリーク・先行条件（`done`）違反・スコープ終了時残存を静的に検証するため、出力されるTypeScriptコードにはランタイムオーバーヘッドが一切残りません。

---

## 7. 開発環境とツールチェイン

### 7.1 コンパイラとCLI

- **実装言語の候補**: TypeScript (Node.js) または Rust
  - TypeScriptで実装する場合、TypeScript Compiler API (`typescript` パッケージ) を直接利用して、生成されたTSコードの型チェックやSource Map生成、LSP連携を容易に構築できるメリットがあります。
- **CLIコマンド（イメージ）**:
  - `langc build`: ソースコードを解析・静的タスク検証・TypeScriptへトランスパイル（必要に応じて `tsc` でJSまで出力）
  - `langc check`: 型チェックおよびタスク未消費・順序チェックのみを実行
  - `langc init`: プロジェクト設定ファイル（`tsconfig.json` 相当）の生成

### 7.2 Visual Studio Code 拡張機能

快適なコーディング体験を提供するため、以下の機能を実装します。

1. **シンタックスハイライト**:
   - TextMate文法（`.tmLanguage.json`）によるキーワード（`todo`, `completes`, `done`, `guards`, `scope`, `steps`, `loops`, `ends` 等）、インデント構造、コメントのハイライト。
2. **Language Server Protocol (LSP)**:
   - **リアルタイムエラー表示（Diagnostics）**: セミコロン混入、インデント不整合、型エラー、および**タスクの未消費・二重消費・解放後参照・順序違反エラー**をエディタ上で赤波線表示。
   - **定義への移動（Go to Definition）**: 変数・関数・クラス・型の定義元へのジャンプ（TypeScriptの型定義 `.d.ts` へのジャンプを含む）。
   - **ホバー情報・補完（Hover / Completion）**: 変数に現在付着している未完了／完了済みタスク状態や所属スコープのホバー表示、利用可能なメソッド・タスク名の補完。

---

## 8. 今後の検討課題（Open Questions）

実装フェーズに進む前に、以下の点について方針を確定させることを推奨します。

1. **キーワードの品詞・単数形／複数形の統一**:
   - 名詞系（`todo`, `done`, `scope`, `steps`, `arguments`）と三人称単数動詞系（`completes`, `guards`, `ends`, `loops`, `returns`, `extends`, `implements`）が混在しているため、セクション見出しとインライン修飾子の文法役割に応じて命名規則を統一する。
2. **タスク識別子のコンパイラ内部表現と宣言方法**:
   - 実行時の値を持たないタスク識別子（`CloseBitmapTask` 等）を、コンパイラ内部でどのように表現・登録するか（専用宣言キーワードを設けるか、型識別子として扱うか）。
3. **生成元ID（Origin）の静的追跡と解析コストの最適化**:
   - 配列やオブジェクトにタスクを積み上げた際の消費ルール（ループ一括消費や部分消費の扱い）。
   - 全コードを通した静的解析の計算コストと、純粋関数・関数境界での契約（Modular Checking）による分割解析のバランス。
4. **副作用のある関数をまたぐタスクの受け渡しルール**:
   - 純粋関数・共有関数への受け渡しは「借用」を基本とする一方、副作用のある別スコープやデータ構造へタスク付き変数を渡した際の「所有権の移動（委譲）」と「借用」の明示ルール。
5. **ファイル拡張子と言語名**:
   - 言語の名称、ファイル拡張子（例: `.todo`, `.td`, `.tsn` など）。
6. **細かい文法仕様（現時点では保留）**:
   - `while`、`try` / `catch`、`switch`、インターフェース（`interface`）、空行のインデント許容ルール等の詳細な構文仕様。

