# astGraphDocument / edit

ノードエディタからの編集操作をソーステキストに書き戻す処理をまとめたディレクトリ。
AST を使って書き戻し位置を特定し、テキスト置換・挿入・削除を行う。

## ファイル

| ファイル | 概要 |
|---|---|
| [addImportText.ts](./addImportText.ts) | import 文をソースに追加する（重複チェック付き）。最後の import 文の後ろ、またはファイル先頭に挿入する。 |
| [updateClassPropertyText.ts](./updateClassPropertyText.ts) | ノードの class 式を辿り、クラス宣言またはオブジェクトリテラル内のプロパティ定義を書き換え・追加・削除する。 |
| [updateLinkText.ts](./updateLinkText.ts) | `SG.link({...})` 呼び出しのソースへの追加・削除・端点の繋ぎ変えを行う（`properties` / `privates` / `params` アクセサに対応）。 |
| [updateNodeText.ts](./updateNodeText.ts) | ノードのラベル文字列と `left`/`top`/`width`/`height` 座標・サイズ値をソース上で書き換える。プロパティが存在しない場合は挿入する。 |
| [updateGroupText.ts](./updateGroupText.ts) | グループのラベル文字列と `left`/`top`/`width`/`height` 座標・サイズ値をソース上で書き換える。 |
| [updatePropertyLabelText.ts](./updatePropertyLabelText.ts) | `propertyConfig` 内のラベル・説明文をソース上で書き換え・新規追加する。クラス定義へのプロパティ追加・削除も担当する。 |
