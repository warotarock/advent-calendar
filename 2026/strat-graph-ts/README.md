# StratGraph
複雑な構造を持つあらゆるプログラムの開発を支援するため、プログラムの要件・設計思想・コード解析・実装を記述・同期し、不整合を自動検知するビルドシステムおよびノードエディタの構築を目指す。

ノードエディタは.tsファイルで記述されたノードグラフ定義をASTとして解析して表示し、マウス操作などでグラフィカルに編集可能にする。編集結果は.tsファイルに書き戻される。

## ディレクトリ構成

### /packages

| パス | 概要 |
|---|---|
| [core/](./packages/core/README.md) | コア機能、TypeScript記述用型情報の実装。 |
| [npm-lib/](./packages/npm-lib/README.md) | npm公開用ライブラリの実装。TypeScript記述用型情報の提供。 |
| [vscode-ext/](./packages/vscode-ext/README.md) | VSCode拡張機能の実装。AST解析、ノードエディタ表示、編集処理。 |

## ユーザープロジェクトへの導入方法

npm install -D ..\..\..\vscode\strat-graph-ts\packages\core

import { SG } from "@strat-graph-ts/core";

## VS Code上での実行方法

F5キーで実行できます。
実行の設定は .vscode\launch.json に記載。
