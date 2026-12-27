# StratGraph / vscode-ext - VSCode拡張機能の実装

## ディレクトリ構成

| パス | 概要 |
|---|---|
| [editor/](./editor/README.md) | VSCode拡張機能実装のバックエンド部分。TypeScriptのパース、グラフデータの構築。 |
| [editor-media/](./editor-media/README.md) | VSCode拡張機能実装のフロントエンド(WebView)部分。グラフデータを受け取りノードエディタを表示。 |
| media/ | フロントエンド部分のビルド出力先フォルダ。 |

## Node Editor の TS パース仕様

この拡張機能の Node Editor は、TypeScript Compiler API を使って `.ts` ファイルを AST 解析し、
ノードとリンクを可視化可能なデータに変換します。

実装の中心は以下です。

- `editor/src/astGraphDocument.ts` — AST 解析・書き戻しロジック
- `editor/src/graphEditorTypes.ts` — 型定義
- `editor/src/nodeEditorProvider.ts` — VS Code カスタムエディタプロバイダ
- `editor-media/src/nodeEditorLit.ts` — Webview UI（LitElement）
- `editor-media/src/canvasRenderer.ts` — Canvas 2D 描画
- `editor-media/src/graphLayout.ts` — レイアウト定数・座標計算

---

## 1. 全体フロー

1. `NodeEditorProvider` がテキスト全体を取得する。
2. `parseStratGraphDocument(text)` を呼び出す。
3. AST からノード定義を収集する。以下の 2 つのパターンに対応：
   - グラフ関数スタイル: `graph.node(label, { left, top, class })`
   - クラスベーススタイル: `SGGraph`（または `SG.SGGraph`）を拡張したクラスの `initialize(sg)` メソッド内の `sg.node(...)` 呼び出し
4. AST からリンク定義 (`SG.link({ from, to })` または `sg.link({ from, to })`) を収集する。
5. ノードとリンクを `GraphData` に変換して Webview に送信する。
6. Webview 側編集（ラベル変更・位置変更）時は、再度 AST 解析して書き戻し位置を特定し、テキストを更新する。
7. プロパティラベル・説明文編集時は、`propertyConfig` オブジェクトを更新または挿入する。

---

## 2. パースの起点と基準

### 2.1 AST 生成

`ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)`

これにより生テキストを構文木に変換し、以後は `ts.forEachChild` で走査します。

### 2.2 ノード定義の判定基準

ノードとして扱う条件は「変数宣言の初期値が `graph.node(...)` 呼び出し」であることです。

- 判定ロジック: `isGraphNodeCall`
- 基準文字列（識別子）:
	- オブジェクト側: `graph`
	- メソッド名: `node`

具体的には、AST 上で以下を満たす必要があります。

- `CallExpression`
- `PropertyAccessExpression`
- `call.expression.expression` が Identifier `graph`
- `call.expression.name` が `node`

### 2.3 リンク定義の判定基準

リンクとして扱う条件は `SG.link({ from, to })` または `<contextParam>.link({ from, to })` 呼び出しです。
`<contextParam>` は `initialize()` メソッドの第1引数名から自動検出されます。

- 判定ロジック: `isSgLinkCall`
- 基準文字列（識別子）:
	- オブジェクト側: `SG`（固定）または `initialize()` の第1パラメータ名（例: `sg`, `ctx` など）
	- メソッド名: `link`

### 2.4 クラスベースグラフの判定基準

`SGGraph` または `SG.SGGraph` を拡張するクラス定義をグラフとして扱います。

- 判定ロジック: `isGraphClassDeclaration`
- 基準: クラスが `SGGraph` または `SG.SGGraph` を継承
- ノード定義の場所: クラスの `initialize(sg)` メソッド内の `sg.node(...)` 呼び出し（引数名は任意、第1パラメータの名前で自動判定）

具体的には、AST 上で以下を満たす必要があります。

- `ClassDeclaration`
- `heritageClauses` に `ExtendsKeyword` を含む
- その中に Identifier `SGGraph` または `SG.SGGraph`（PropertyAccessExpression）がある
- メンバ内に名前が `initialize` の `MethodDeclaration` がある
- そのメソッドの第1パラメータ名（例: `sg`）を使った `sg.node(...)` 呼び出しが存在

---

## 3. ノード抽出詳細

### 3.1 ノード ID

`const node1 = graph.node(...)` の `node1` をノード ID として採用します。

### 3.2 ラベル

`graph.node` の第 1 引数をラベルとして解釈します。

- 対応: `StringLiteral`, `NoSubstitutionTemplateLiteral`
- 未対応: 式展開を含むテンプレート文字列、連結式など

ラベルは表示用の値だけでなく、後で書き戻すために以下も保持します。

- 文字列リテラル範囲 (`start`, `end`)
- 引用符種別 (`'`, `"`, `` ` ``)

### 3.3 ノード位置とサイズ (`left` / `top` / `width` / `height`)

`graph.node` の第 2 引数オブジェクトから `left`, `top`, `width`, `height` を読み取ります。

- 対象: ObjectLiteralExpression
- 判定条件:
	- `PropertyAssignment`
	- プロパティ名が `left`, `top`, `width`, `height`
	- 値が数値として解釈可能

`left` / `top` が無い場合は自動配置を使います。

- 初期値: `(80, 80)`
- 増分: `x += 140`
- 折返し: `x > 760` で `x = 80`, `y += 110`

`width` や `height` が指定されている場合は手動による値が優先されます。ノードの `height` はノードのヘッダ部分の高さを指定します。指定がない場合、幅はデフォルト値（160px）、ヘッダ高さはデフォルト値（32px）となります。ノード全体の高さはヘッダ高さと各プロパティ行の高さの合計となります。サイズ変更モード時のリサイズハンドル・枠線もノードのヘッダ部分のサイズに合わせて表示されます。

### 3.4 概念的モデルレイヤー(Layer)

StratGraphがグラフで表現する対象の代表となるものに、TypeScriptのソースコードがあります。
StratGraphはユーザーがソースコードを解析するのを助けるだけでなく、ソースコードが本来実現しようしている
プログラムに関する理想をもグラフで表現します。

全体としては、以下の階層構造として整理されます。

1.  **要件の理想 (Requirement Ideal)**: 抽象度：最大。機能・価値の定義。
2.  **実装の理想 (Technical Ideal)**: 抽象度：高。設計パターン・理想構造。
3.  **解析結果 (Analysis)**: 抽象度：中。コードからの事実抽出。
4.  **現状のコード (Actual Code)**: 抽象度：低。具体的な実装ソース。

各ノードがどの階層にあたるかは、ノードごとに記述します。

この機能は現段階では実装途中であるため、固定で `ActualCode` を設定します。

### 3.5 プロパティ一覧とプロパティラベル

`graph.node(label, { left, top, class })` の `class` からプロパティ名を推定して表示します。

- `class` が object literal の場合: プロパティキーを列挙
- `class` が `new MyClass()` の場合: `MyClass` の `PropertyDeclaration` を列挙
- `class` が識別子（例: `myNode2`）の場合: 変数初期化子をたどって解決
- `class` が `this.memberName` の場合: クラスメンバを参照して解決（サイクル検出付き）
- `class` が `MyGraph.memberName` / `new MyGraph.memberName()` の場合: static クラスメンバ初期化子をたどって解決（サイクル検出付き）
- `class` が `SG.instantiate(MyClass)` / `instantiate(MyClass)` の場合: 引数クラスの `PropertyDeclaration` を列挙
- `class` が `SG.instantiate(ImportedClass)` の場合: 開いているファイルから直接インポートしているファイルを解析し、該当クラスまたはインターフェースの `PropertyDeclaration` / `PropertySignature` を列挙
- `class` が `SG.instantiateFunction(myFunction)` の場合: 対象関数の宣言（`FunctionDeclaration` 等）を解析して引数一覧を特定。ノードオプションの `params` に記述されたプロパティをポートとして表示し、実際の関数の引数名に存在しないキーは `invalidParam`（エディタ上で赤文字表示）として警告。
- `class` が `SG.instantiateVariable(myVariable)` の場合: トップレベル変数・定数ノードとして扱い、プロパティ行を持たない（ヘッダのみ）ノードとして解決。

#### プライベートメンバーと引数の指定（`privates` / `params`）

- **`privates`**: クラスノードにおいて、クラスの `private` / `protected` メンバーをプロパティ（ポート）として追加・可視化します。バッキングクラスに存在しないメンバー名や `private`/`protected` でないメンバー名が指定された場合は、エディタ上で**赤文字表示（警告）**されます。
- **`params`**: 関数ノードにおいて、関数の引数をプロパティ（ポート）として指定します。実際の関数の引数名に存在しないキーが指定された場合は、同様にエディタ上で**赤文字表示（警告）**されます。

プロパティラベルや説明文の上書き・指定は、ノードオプション内の `propertyConfig` を使います。

- `SG.NodeProperty` の追加オプション `description`, `width`, `height` をサポート
  - `description`: ポート説明テキストとしてポート表示に反映
  - `width` と `height`: ポートの描画時メタデータ（高さはノードの行高に反映）

```ts
graph.node("Node1", {
	left: 100,
	top: 100,
	class: myNode1,
	propertyConfig: {
		propertyA: {
			label: "入力A",
			description: "主要な入力データ",
		},
	},
});
```

クラスベーススタイルでは `sg.node()` でも同様に使用できます。

```ts
// クラスノード（privates で private/protected メンバーを追加可能）
sg.node("Node1", {
	left: 100,
	top: 100,
	class: nodeClassForExisting,
	privates: {
		method02: new SG.NodeProperty<() => void>(), // 存在しない場合は赤文字表示
	},
	propertyConfig: {
		propertyA: {
			label: "入力A",
		},
	},
});

// 関数ノード（params で引数を指定）
sg.node("CalcNode", {
	left: 300,
	top: 100,
	class: SG.instantiateFunction(calculateTotal),
	params: {
		price: new SG.NodeProperty<number>("金額"),
		rate: new SG.NodeProperty<number>("税率"), // 存在しない引数名は赤文字表示
	},
});

// 変数ノード（プロパティなし・ヘッダのみ）
sg.node("RateNode", {
	left: 100,
	top: 250,
	class: SG.instantiateVariable(DEFAULT_RATE),
});
```

`propertyConfig` が無い場合、エディタ側でラベルや説明文を編集すると自動挿入されます。

---

## 4. リンク抽出詳細

`SG.link({ from, to })` のオブジェクト引数から `from` / `to` プロパティを取り出し、`parseLinkEndpoint` で解釈します。  
あわせて `fromPort` / `toPort` / `fromPortCap` / `toPortCap` / `lineStyle` も抽出し、ノードエディタ描画に反映します（`lineStyle`: `solid` / `dashed` / `dashDot` / `dot`）。

### 4.1 対応エンドポイント形式

1. ノード直リンク

- 形式: `node4`
- 解釈: `nodeId = "node4"`, `portName = "__node__"`（ノードヘッダに接続）

2. プロパティリンク / 引数リンク

- 形式:
  - `node1.properties.propertyA`（`accessor = "properties"`）
  - `node1.privates.propertyB`（`accessor = "privates"`）
  - `node1.params.arg1`（`accessor = "params"`）
- 解釈: `nodeId = "node1"`, `propertyName = "propertyA"`（または `"arg1"` 等）

### 4.2 取り込み条件

`from.nodeId` と `to.nodeId` がどちらも解析済みノードとして存在する場合のみリンクとして採用します。

### 4.3 ポート方向推定

リンク取り込み時にノードのポート方向を更新します。

- 送信側: `out`
- 受信側: `in`
- 同一ポートに両方向が現れたら `inout`

---

## 5. 書き戻し（編集反映）

Node Editor からの編集イベントは、全文を再解析して安全な置換位置を得てから適用します。

### 5.1 ラベル更新

`updateNodeLabelText(text, id, label)`

1. `id` でノードを再特定
2. 保存済み `labelRange` を使って文字列リテラルを置換
3. 引用符に応じてエスケープ (`escapeForQuote`)

### 5.2 位置・サイズ更新
 
`updateNodePositionText(text, id, x, y)` / `updateNodeRectText(text, id, x, y, width, height)`
 
1. `left` / `top` / `width` / `height` の値範囲がある場合: 数値リテラルを直接置換
2. 存在しない場合: 第2引数オブジェクト終端 (`}` 直前) にプロパティを挿入
 
`updateGroupRectText(text, id, x, y, width, height)`
 
1. `id` または一致するグループ呼び出しの第2引数オブジェクト内の `left`, `top`, `width`, `height` を置換・更新

### 5.3 プロパティラベル・設定更新

`updateNodePropertyLabelText(text, id, propertyName, label)`
`updateNodePropertyDescriptionText(text, id, propertyName, description)`
`updateNodePropertyConfigText(text, id, propertyName, config)`

1. 対象ノードと対象プロパティを再特定
2. 既存 `propertyConfig.<propertyName>.<field>` があれば文字列リテラルを置換
3. `propertyConfig.<propertyName>` があるが対象フィールドが無ければ、そのオブジェクトにキーを追加
4. `propertyConfig` はあるがプロパティ設定が無ければ、新しい設定オブジェクトを追加
5. `propertyConfig` 自体が無ければ、ノードオプションオブジェクトへ新規挿入

### 5.4 リンク追加

`addLinkText(text, fromNode, fromPort, toNode, toPort, fromAccessor?, toAccessor?)`

ソース末尾に `SG.link({ from, to })` 呼び出し文を追記します。クラスベーススタイルの場合はコンテキスト引数名を使用します。アクセサ（`properties` / `privates` / `params`）が指定されている場合は `${nodeName}.${accessor}.${propertyName}` の形式で生成されます。

### 5.5 リンク削除

`removeLinkText(text, fromNode, fromPort, toNode, toPort)`

一致するリンク呼び出しの `ExpressionStatement` を検出して削除します。

### 5.6 プロパティ追加

`addNodePropertyText(text, id, propertyName, defaultLabel, description?, width?, height?)`

ノードのクラス定義にプロパティを追加し、クラス定義側で更新できない場合（`SG.instantiate` 等）は `propertyConfig` を更新します。

### 5.7 プロパティ削除

`removeNodePropertyText(text, id, propertyName)`

ノードのクラス定義（オブジェクトリテラル）からプロパティを削除します。

### 5.8 インポート追加

`addImportText(text, symbol, modulePath)`

インポート文を追加します（重複チェック付き）。最後のインポート文の後ろ、またはファイル先頭に挿入します。

### 5.9 初期グラフファイル生成

`createInitialGraphText()`

サンプルノードとプロパティを含むテンプレートテキストを生成します。

---

## 6. ビルドとアーキテクチャ

Webview UI は **LitElement** (lit@^2.8.0) で実装されており、**esbuild** で単一バンドルファイルにビルドされます。

### 6.1 ビルドパイプライン

- `editor/src/` → `build-extension.js` (esbuild) → VS Code 拡張本体
- `editor-media/src/nodeEditorLit.ts` → esbuild (ESM, browser) → `media/nodeEditorLit.bundle.js`
- ビルドコマンド: `npm run build`（拡張本体とメディアの両方をビルド）

### 6.2 描画技術

- **Canvas 2D API** を使用（SVG ではない）
- デバイスピクセル比に対応した高解像度描画
- ジオメトリベースのヒットテスト（矩形・円・ポリライン）
- ビューポート変換: `ctx.setTransform(scale * dpr, 0, 0, scale * dpr, panX * dpr, panY * dpr)`

### 6.3 確認事項

- ビルド後は Developer Tools でコンソールエラーがないことを確認してください。

## 7. 操作方法

### 7.1 要素（ノード・プロパティ・グループ）の選択
- ノード・プロパティ・グループをクリックすると選択状態になります。
- 背景をクリックすると選択が解除されます。

### 7.2 ノードおよびグループの移動
- 通常モード時、要素本体をドラッグ移動すると、`left`/`top` が更新されます。
- マウス中ボタンドラッグでキャンバス全体をパンできます。
- マウスホイールでズーム操作（0.5x〜2.5x、カーソル位置を中心）ができます。

### 7.3 サイズ変更モード (Resize Mode)
- 選択状態の要素（ノード／プロパティ／グループ）を**もう一度クリック（またはタッチ）**することで、サイズ変更モードへ切り替わります。
- サイズ変更モードでは、対象要素の矩形の4頂点（円形マーク）および4辺（正方形マーク）にハンドルがズーム倍率に関わらず一定サイズで表示されます。
  - **4頂点ドラッグ**: 頂点方向に**縦横比を維持**したままサイズを変更します。左側・上側の頂点操作時は位置も同時に調整されます。
  - **4辺ドラッグ**: 辺のある方向に**縦横比を維持せず**サイズを変更します。左辺・上辺操作時は位置も同時に調整されます。
- 背景をクリックすると、要素の選択解除と同時にサイズ変更モードもデフォルト（通常モード）に戻ります。
- 手動で変更されたサイズ値は、自動計算値よりも常に優先されます。

### 7.4 リンク操作
- 「ポート円（丸）」をドラッグ開始するとリンク作成モードになります（3px 以上の移動で有効化）。
- 別ノードのポート上でマウスボタンを離すと、リンクが追加されます。
- ノード本体上でマウスボタンを離すと、ノード直リンク（`__node__` ポート）が作成されます。
- リンクの線をクリックして選択し、<kbd>Delete</kbd> または <kbd>Backspace</kbd> キーで削除できます。

### 7.5 ツールバー・エラー表示・カラーモード
- 画面右上の横ツールバーから「再読込（`↻`）」および「ダーク/ライトモード切替（`☀`）」を実行できます。カラーモード設定はワークスペースごとに保存されます。
- パースエラーやグラフ定義の不整合がある場合は、ツールバーに「`！`」ボタンが表示されます。ボタンを押すとツールバー下の画面右側にエラー一覧（行番号・メッセージ）がフロート表示されます。

---

## 8. 代表的な対象コード

### 8.1 トップレベル記述スタイル

`SG` の提供する関数をトップレベルコードで記述します。

```ts
const node1 = SG.node("Node1", {
	left: 100,
	top: 100,
	class: myNode1,
});

SG.link({ from: node1.properties.propertyA, to: node2.properties.propertyC });
SG.link({ from: node3.properties.propertyF, to: node4 });
```

### 8.2 クラス記述スタイル

`SGGraph` を拡張したクラス内で `initialize(sg)` メソッドを使用する構造に対応しています。

```ts
export class MyGraph extends SG.SGGraph {
  myNode1 = {
    propertyA: new SG.NodeProperty<string>("プロパティA"),
  };

  initialize(sg: SG.SGContext) {
    const node1 = sg.node("Node1", {
      left: 100,
      top: 100,
      class: this.myNode1,
    });

    const node2 = sg.node("Node2", {
      left: 200,
      top: 100,
      class: { propertyC: new SG.NodeProperty<string>() },
    });

    sg.link({ from: node1.properties.propertyA, to: node2.properties.propertyC });
  }
}
```

### 8.3 関数ノード・変数ノード記述スタイル

`SG.instantiateFunction` および `SG.instantiateVariable` を使用して、関数や変数をノードとして定義します。

```ts
function add(a: number, b: number): number {
  return a + b;
}

const DEFAULT_OFFSET = 10;

export class MyGraph extends SG.SGGraph {
  initialize(sg: SG.SGContext) {
    // 関数ノード: 引数は params で指定、戻り値はノードヘッダにリンク
    const addNode = sg.node("加算", {
      left: 300,
      top: 100,
      class: SG.instantiateFunction(add),
      params: {
        a: new SG.NodeProperty<number>("A"),
        b: new SG.NodeProperty<number>("B"),
      },
    });

    // 変数ノード: ヘッダのみのコンパクト表示
    const offsetNode = sg.node("オフセット", {
      left: 100,
      top: 150,
      class: SG.instantiateVariable(DEFAULT_OFFSET),
    });

    // 変数ノードから関数の引数 B へリンク
    sg.link({ from: offsetNode, to: addNode.params.b });
  }
}
```

### 8.4 描画構造

描画は Canvas 2D API を使用し、以下の順序でレイヤリングされます。

1. **グループ**: 背面の色つき矩形およびグループ名ラベル（最背面）
2. **リンク**: ベジェ曲線（ノードの下に描画）
3. **ノードヘッダ**: 角丸矩形（ノード名と概念的モデル階層名を表示）
4. **ポート行背景**: プロパティごとに矩形を縦に連続して表示（変数ノードなどプロパティがない場合は省略）
5. **ポート円 + ラベル**: 各プロパティ矩形にポートラベルと説明テキストを表示
6. **リンクドラッグプレビュー**: 破線ベジェ曲線（最前面）

---

## 9. 既知の制約

- ラベルは単純文字列/テンプレート（式なし）のみ確実に対応します。
- `left` / `top` は数値として解釈できる値のみ反映されます。
- 概念的モデルレイヤーは現状固定 (`ActualCode`) です。
- インポート解決は直接インポートに限定されます（再帰的な解決は行いません）。
- インポート解決は相対パス（`./`, `../`）のクラス・インターフェース・関数・変数宣言のみ対応します。
- テキスト更新はすべて全文置換方式（`vscode.WorkspaceEdit` で全文を差し替え）です。
