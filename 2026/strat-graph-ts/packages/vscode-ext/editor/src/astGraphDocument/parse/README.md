# astGraphDocument / parse

TS ソーステキストを TypeScript Compiler API で AST 解析し、グラフのノード、グループ、およびリンクを抽出する処理をまとめたディレクトリ。

## ファイル

| ファイル | 概要 |
|---|---|
| [parseStratGraphDocument.ts](./parseStratGraphDocument.ts) | メインエントリ。TS ソーステキスト全体を走査し、ノード一覧・グループ一覧・リンク一覧を含む `ParseResult` を返す。トップレベル記述スタイルとクラスベーススタイルの両方に対応する。 |
| [parseGraphNodeCall.ts](./parseGraphNodeCall.ts) | `graph.node()`／`sg.node()` 呼び出し 1 件から `ParsedNode` を構築する。ラベル・座標・propertyConfig・class 式に加え、クラスノードのプライベートメンバー照合（`invalidPrivate` 判定）、関数ノード（`params` オプションと引数照合による `invalidParam` 判定）、変数ノード（ヘッダのみ）の解析を行う。 |
| [parseGroup.ts](./parseGroup.ts) | `graph.group()`／`SG.group()`／`sg.group()` 呼び出し 1 件から `EditorGroup` を構築する。ラベル、位置（`left`, `top`）、サイズ（`width`, `height`）、および色設定（`color`, `borderColor`）を解析する。 |
| [parseLink.ts](./parseLink.ts) | `SG.link({ from, to, ... })` のオブジェクト引数を解析し、リンク端点（ノード ID・ポート名・アクセサ: `properties` / `privates` / `params`）と付属オプション（`fromPort`・`toPort`・`lineStyle` など）を抽出する。 |
| [parseNodeOptions.ts](./parseNodeOptions.ts) | ノードオプションオブジェクト `{ left, top, class, privates, params, propertyConfig, showProperties, hideProperties }` を解析し、各値のソース範囲も保持する。 |
