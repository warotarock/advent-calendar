# DuplexLang（`.dplx`）パーサ／トランスパイラ・LSP 設計仕様書

> [!NOTE]
> 本ドキュメントは、DuplexLang の VS Code 拡張機能（シンタックスハイライト、リアルタイムエラー表示、定義への移動、階層表示・アウトライン、ホバー情報）を提供するためのコンパイラ／トランスパイラおよび Language Server Protocol (LSP) の設計仕様書です。

---

## 1. 全体アーキテクチャと技術選定

### 1.1 実装言語の選定：TypeScript (Node.js)
コンパイラ本体および LSP サーバーは **TypeScript (Node.js)** で実装します。
- **TypeScript Compiler API (`typescript`) の直接利用**: トランスパイル後の標準 TypeScript コードをインメモリの `ts.LanguageService` に渡し、既存の `.d.ts` 解決、型チェック、定義への移動（Go to Definition）をそのまま活用できます。
- **VS Code 拡張との親和性**: `vscode-languageserver` と同プロセスまたは Node IPC でシームレスに連携でき、開発・配布が単一エコシステムで完結します。

### 1.2 パッケージ構成（モノレポ想定）
```text
duplexlang/
├── packages/
│   ├── core/       # Lexer, Parser (AST), Binder, Task/Lifecycle Analyzer, TS Emitter, SourceMap
│   ├── cli/        # dplxc CLI (build, check, init)
│   ├── lsp/        # Language Server (Diagnostics, Definition, DocumentSymbol, Hover, Folding, SemanticTokens)
│   └── vscode/     # VS Code 拡張 (TextMate文法, language-configuration, LSPクライアント)
└── examples/       # .dplx サンプルコード群
```

### 1.3 コンパイルおよび LSP 解析パイプライン

```mermaid
flowchart TD
    A[".dplx ソースコード"] --> B["1. Lexer / Indentation Scanner"]
    B --> C["2. Error-Tolerant Parser (AST)"]
    C --> D["3. Binder (シンボル・スコープ解決)"]
    C --> E["4. TS Emitter + Bidirectional SourceMap"]
    E --> F["5. ts.LanguageService (型チェック / 外部定義解決)"]
    D --> G["6. Task & Lifecycle Analyzer (CFG / ステップ / Origin解析)"]
    F --> H["結果統合 (Diagnostics / Definition / Hover / Symbols)"]
    G --> H
```

---

## 2. 字句解析（Lexer / Indentation Scanner）

`.dplx` は **2スペース固定のオフサイドルール** と **行末セミコロン禁止** を持つため、通常のトークン化に加えてインデントスタック管理を行います。

### 2.1 インデントトークン化ルール
- **管理状態**: `indentStack: number[]`（初期値 `[0]`）を保持します。
- **行頭の空白計測**:
  - タブ文字（`\t`）がインデント領域に含まれた場合：即座に `LexError(TabIndentationNotAllowed)` を記録し、エラー回復としてタブを2スペース相当とみなして解析を継続します。
  - インデント幅が2の倍数でない場合：`LexError(OddIndentation)` を記録し、最も近い偶数に切り下げて解析を継続します。
- **`INDENT` / `DEDENT` の発行**:
  - 現在行のインデント幅 `w > stack.top` かつ `w === stack.top + 2` の場合：`w` を push し、`INDENT` トークンを発行。
  - `w > stack.top + 2` の場合：`LexError(IndentationTooDeep)` を記録しつつ `w` を push して `INDENT` を発行（後続の構文解析が崩れないようにするため）。
  - `w < stack.top` の場合：`stack.top === w` になるまで pop し、pop した回数分 `DEDENT` トークンを発行。一致するレベルがスタックに存在しない場合は `LexError(InvalidDedent)` を記録。
- **空行・コメントのみの行**:
  - 空行および `//`・`/* */` のみの行は `INDENT` / `DEDENT` の判定を行わずスキップします。ただしコメントは Trivia として保持し、JSDoc 変換やホバー表示に利用します。

### 2.2 セミコロン禁止の検証
- 行末（改行または `EOF` の直前、コメントを除く）に `;` トークンが現れた場合、`LexError(SemicolonNotAllowed)` を報告します。
- `for let i = 0; i < 10; i++` のヘッダ内に出現する `;` は、パーサ側で `ForStmt` ヘッダの区切りとして許容します（行末セミコロンのみを禁止）。

### 2.3 位置情報（`SourceSpan`）
すべてのトークンおよび AST ノードは以下の位置情報を保持します。
```typescript
interface SourcePos {
  line: number    // 0-indexed (LSP 準拠)
  column: number  // 0-indexed UTF-16 offset
  offset: number  // ファイル先頭からの文字オフセット
}

interface SourceSpan {
  start: SourcePos
  end: SourcePos
}
```

---

## 3. 構文解析（Parser）とエラー回復設計

VS Code 上で編集中の不完全なコードを扱うため、再帰下降パーサ（Recursive Descent Parser）を採用し、**構文エラーがあってもファイル全体の階層構造を失わないエラー回復（Error Recovery）** を行います。

### 3.1 エラー回復戦略（Synchronization）
- **ブロック内同期**: 文のパース中に予期しないトークンに遭遇した場合、診断エラーを記録し、次の `NEWLINE` または現在のブロックを閉じる `DEDENT` までトークンをスキップして `ErrorStmt` ノードを生成します。
- **不完全ノードの許容**: `function myFunc(` のように引数リストや `body` が書きかけの場合でも、`MissingNode` を補って `FunctionDecl` ノードを構築します。これにより「アウトライン（階層表示）」や「他の正常な関数の型・タスク解析」が停止しません。

### 3.2 主要 AST ノード設計

#### モジュール・宣言系
- `ProgramNode`: `scopeDirective?: ScopeAnnotation`, `statements: StatementNode[]`
- `FunctionDeclNode` / `ArrowFunctionNode`:
  - `isExtended: boolean`（通常形式か、`arguments`/`returns`/`body` 等を持つ拡張インデント形式か）
  - `params: ParamNode[]`（各パラメータに `done?: TaskExprNode` を保持可能）
  - `returnType?: TypeNode`
  - `todoAnnotation?: TaskExprNode`
  - `completesAnnotations: CompletesTarget[]`（`targetVar?: Identifier`, `taskExpr: TaskExprNode`）
  - `guardsAnnotations: GuardsTarget[]`
  - `scopeAnnotation?: ScopeAnnotation`（`ScopeName` または `'none'`）
  - `stepsBlock?: StepsBlockNode`
  - `endsAnnotation?: Identifier`（定義側での `ends <Scope名>`）
  - `body: BlockNode`
- `ClassDeclNode`:
  - `extendsList: TypeNode[]`
  - `implementsList: TypeNode[]`
  - `members: ClassMemberNode[]`（`public` / `private` / `protected` ブロック内の各メンバーにアクセス修飾子を付与して保持）

#### 制御構造・式系
- `IfStmtNode`: `condition`, `stepLabel?: Identifier`（`steps <Step名>`）, `thenBlock`, `elseBranch?`
- `ForStmtNode`: `kind: 'c-style' | 'for-of'`, `header`, `body`
- `EndsStmtNode`: `scopeName: Identifier`, `body?: BlockNode`, `callExpr?: CallExprNode`（ブロック形式と呼び出し側付与形式の両方を表現）
- `CallExprNode`: `callee`, `args: ExprNode[]`, `callStyle: 'inline' | 'indented-all' | 'indented-trailing'`
- `ArrayLiteralNode` / `ObjectLiteralNode`: `style: 'inline' | 'indented'`

#### タスク・ステップメタノード
- `TaskExprNode`:
  - `TaskRefNode` (`name: Identifier`)
  - `TaskAndNode` (`left: TaskExprNode`, `right: TaskExprNode`)
  - `TaskOrNode` (`left: TaskExprNode`, `right: TaskExprNode`)
  - `TaskGroupNode` (`inner: TaskExprNode`)
- `StepsBlockNode`: `paths: StepPathNode[]`
  - `StepPathNode`: `nodes: Array<{ name: Identifier, isLoop: boolean }>`, `hasEnds: boolean`

---

## 4. トランスパイル（TS Emitter）と双方向 Source Map

### 4.1 `.dplx` → `.ts` 変換ルール
静的解析の完了後（または型チェックのために先行して）、AST からメタ情報を除去した標準 TypeScript コードを生成します。

| `.dplx` 構文 | 出力 TypeScript 構文 |
| :--- | :--- |
| インデントブロック | `{ ... }` および各文末へのセミコロン補完 |
| インデント配列 `[]` / オブジェクト `{}` | カンマ区切りの `[ ... ]` / `{ ... }` |
| 拡張インデント関数 (`arguments`/`returns`/`body`) | JSDoc コメント付き標準関数 / アロー関数 |
| 全引数・残余引数インデント呼び出し | `func(arg1, arg2)` 形式への展開 |
| `class` 内の `public` / `private` ブロック | 各フィールド・メソッドへの修飾子展開 |
| `todo` / `completes` / `done` / `guards` / `scope` / `steps` / `loops` | **出力コードからは完全除去**（ゼロコスト） |
| `ends <Scope>` ブロック | ブロック内の文をそのまま展開（`ends` ラベルは除去） |

### 4.2 双方向 Source Map（Span Mapping Table）
通常のソースマップ（行単位）ではなく、LSP の「定義への移動」や「正確な波線エラー表示」のために **AST ノード／トークン単位の双方向オフセット対応表（`MappingEntry[]`）** を構築します。
```typescript
interface MappingEntry {
  dplxSpan: SourceSpan
  tsSpan: SourceSpan
}
```
- **フォワード変換（`.dplx` → `.ts`）**: エディタ上でユーザーがホバー／定義ジャンプした `.dplx` 位置を `.ts` 位置へ変換し、`ts.LanguageService` に問い合わせます。
- **リバース変換（`.ts` → `.dplx`）**: `ts.LanguageService` が返した型エラー位置や定義先位置を `.dplx` 位置へ逆変換して VS Code に返却します（外部 `.d.ts` や `.ts` ファイルが定義先の場合は変換せずそのまま返却）。

---

## 5. 静的タスク・ライフサイクル解析エンジン

### 5.1 Phase 1: シンボル・スコープ解決（Binder）
1. **シンボルテーブル構築**: ファイル・関数・ブロックスコープごとの変数・関数・型・タスク識別子・スコープ名を登録します。
2. **スコープ所属の決定**:
   - 関数個別の `scope <Name>` / `scope none` を最優先し、未指定時はファイル先頭のデフォルト指定を参照します。
   - 未指定関数についてはコールグラフを走査し、単一スコープからのみ呼ばれる場合や固有状態変数・`steps`・`ends` を扱う場合はそのスコープへ自動帰属させます。
   - 複数スコープから呼ばれつつ共有変数を読み書きする関数は `ScopeAmbiguityError` としてエラー報告します。
   - `scope none`（純粋・共有関数）へタスク付き変数を渡す場合は「借用（Borrow）」として扱い、呼び出し元でのタスク消費は発生させません。

### 5.2 Phase 2: 制御フローグラフ（CFG）とステップ遷移グラフの構築
- **関数内 CFG**: `if` / `else` / `for` / `return` / `throw` を基本ブロック（Basic Block）と有向辺（Edge）に分解します。
- **ステップ遷移グラフ（`steps` 指定時）**:
  - `steps` ブロック内の遷移パス（例：`Loading > loops Render > ends`, `Loading > ends`）を解析し、ステップ間の遷移グラフを構築します。
  - 各 `if ... steps <Step名>` 分岐を対応するステップノードに紐づけ、宣言された全遷移パスに沿って状態が引き継がれるよう連結します。

### 5.3 Phase 3: データフロー解析とタスク簡約
各実行ポイントにおいて、変数およびコレクションに対するタスク状態マップ `TaskEnv` を追跡します。

```typescript
type OriginId = string // 例: "file.dplx:42:10"

// タスク論理式（ブール式）
type TaskFormula =
  | { kind: 'true' } // 完了済み
  | { kind: 'ref', name: string }
  | { kind: 'and', left: TaskFormula, right: TaskFormula }
  | { kind: 'or', left: TaskFormula, right: TaskFormula }

interface ResourceState {
  origin: OriginId
  formula: TaskFormula
  consumed: boolean
}
```

#### 状態遷移と検査ルール
1. **`todo` による発生**: 新しい `OriginId` を発行し、`TaskEnv[var]` に登録します（配列への `push` 時は配列の `OriginId[]` リストに積み上げます）。
2. **上書き代入チェック**: 変数へ新しい値を代入する際、既存の `ResourceState` が `consumed === false`（未完了）であれば `OverwriteLeakError` を報告します。
3. **`completes` による簡約と消費**:
   - 既に `consumed === true` のリソースに対する `completes` は `DoubleCompleteError` を報告します。
   - `formula` 内の該当 `TaskRef(name)` を `{ kind: 'true' }` に置換し、ブール簡約（`True & R → R`, `True | R → True`）を実行します。
   - 簡約結果が `{ kind: 'true' }` になった時点で `consumed = true` に遷移します。
4. **消費後の参照チェック（Use-after-complete）**: `consumed === true` の変数を関数引数や式で参照した場合、`UseAfterCompleteError` を報告します（`guards` 関数を除く）。
5. **`done` 前提条件チェック**: 引数に `done <Task>` が指定されている場合、その変数の到達可能状態において該当タスクが過去の経路で完了済み（`formula` 上に未完了として残っていない、かつ `done` 履歴に含まれる）であることを検証します。
6. **`guards` による分岐絞り込み**: `if !isClosed(x)` のように `guards` 関数でガードされた分岐では、`true` 側ブランチ（または早期 `return` 後の合流側）で対象タスクを `consumed = true` として伝播させます。
7. **合流（Join）と終了境界チェック**:
   - `if` / `else` の合流点で、いずれかの経路で未消費タスクが残っていれば「未消費の可能性あり」としてエラーを報告します。
   - `return` / `throw`（戻り値としてリソースを返却・委譲する場合を除く）および `ends <Scope>` 到達時に未消費の `ResourceState` が残存していれば `UnconsumedTaskError` を報告します。
   - `loops <Step名>` が付いた反復ステップ内で、ループ外（親スコープ）の変数へタスクを上書き生成する代入を検出した場合は `LoopOverwriteLeakError` を報告します。

---

## 6. VS Code 拡張機能および LSP 連携設計

### 6.1 シンタックスハイライト
1. **TextMate 文法（`syntaxes/dplx.tmLanguage.json`）**:
   - 制御・TS キーワード（`if`, `else`, `for`, `const`, `let`, `function`, `class`, `import`, `export`, `async`, `await` 等）。
   - DuplexLang 固有キーワード（`todo`, `completes`, `done`, `guards`, `scope`, `steps`, `loops`, `ends`, `arguments`, `returns`, `body`）。
   - タスク演算子（`&`, `|`, `>`）およびコメント・文字列リテラル。
2. **Semantic Tokens（`textDocument/semanticTokens/full`）**:
   - TextMate では区別が難しい文脈依存の識別子（タスク型名、スコープ名、ステップ名、借用引数、型名）を AST/Binder の情報をもとにセマンティックハイライトします。
3. **`language-configuration.json`**:
   - インデントルール（`increaseIndentPattern` / `decreaseIndentPattern`）、`//`・`/* */` コメントトグル、自動括弧閉じを設定します。

### 6.2 階層の表示（Outline / Breadcrumbs / Folding）
1. **ドキュメントシンボル（`textDocument/documentSymbol`）**:
   - AST から階層構造（`DocumentSymbol[]`）を構築して返却し、VS Code のアウトラインビューおよびパンくずリスト（Breadcrumbs）に表示します。
   - **階層マッピング例**:
     - `ClassDecl` (`SymbolKind.Class`) → `public`/`private` メンバー (`Property` / `Method`)
     - `FunctionDecl` (`SymbolKind.Function`) → 拡張形式の場合は `arguments`, `returns`, `scope`, `steps`, `completes`, `body` を子シンボルとして表示可能
     - `TypeAliasDecl` (`SymbolKind.TypeParameter`) / `InterfaceDecl` (`SymbolKind.Interface`)
2. **コード折りたたみ（`textDocument/foldingRange`）**:
   - Lexer が生成した `INDENT` / `DEDENT` ペア、および複数行コメント `/* ... */` の範囲を `FoldingRange` として返却します。

### 6.3 リアルタイムエラー表示（Diagnostics）
`textDocument/didOpen` / `didChange` をトリガーにデバウンス付きで解析パイプラインを実行し、以下を統合して `textDocument/publishDiagnostics` で送信します。
- Lexer エラー（タブ文字、奇数インデント、行末セミコロン）
- Parser エラー（構文不正）
- Task / Lifecycle Analyzer エラー（未消費、二重消費、解放後参照、上書きリーク、`done` 違反、`steps`/`scope` 違反）
- TypeScript 型エラー（`ts.LanguageService.getSemanticDiagnostics` の結果を Source Map で `.dplx` 位置へ逆変換）

### 6.4 定義への移動（Go to Definition）とホバー（Hover）
- **`textDocument/definition`**:
  1. カーソル位置の AST ノードを特定します。
  2. `.dplx` 固有のシンボル（Task 識別子、Scope 名、Step 名、同一/他 `.dplx` ファイル内の関数・変数・クラス）は `.dplx` の Binder から直接定義位置を返却します。
  3. 外部 `.ts` / `.d.ts` モジュール（Node.js や DOM API 等）のシンボルは、Source Map で `.ts` 位置へ変換して `ts.LanguageService.getDefinitionAtPosition` に問い合わせ、定義先ファイルと範囲を返却します。
- **`textDocument/hover`**:
  - `ts.LanguageService.getQuickInfoAtPosition` から取得した TypeScript の型情報・JSDoc に加え、Task Analyzer が保持している**「現在の未完了タスク式」「Origin ID」「所属スコープ」**を Markdown 形式で統合表示します。

---

## 7. インメモリ増分解析とパフォーマンス方針

VS Code 上での入力レスポンスを維持するため、LSP サーバーはプロジェクト単位で以下をキャッシュします。
- **AST / Binder キャッシュ**: 変更された `.dplx` ファイルのみ再 Lex・再 Parse します。
- **仮想 TS ファイルシステム（`ts.LanguageServiceHost`）**: 出力された `.ts` 文字列とバージョン番号をメモリ上に保持し、ファイル変更時のみ `getScriptVersion` をインクリメントすることで、TypeScript 側の型チェックを差分実行させます。
- **解析の2段階化（推奨）**:
  - キー入力直後（~100ms）：Lexer / Parser + 単一ファイル内タスク解析（即座に構文・ローカルタスクエラーとアウトラインを更新）。
  - アイドル時（~300ms）：TS 型チェック + クロスファイル・コールグラフ解析を実行。
