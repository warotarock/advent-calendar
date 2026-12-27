# StratGraph / vscode-ext - VSCode拡張機能の実装

## ディレクトリ構成

### src

| パス | 概要 |
|---|---|
| [astGraphDocument/](./src/astGraphDocument/README.md) | TypeScript のパース、グラフデータの構築、および編集結果の書き戻し処理。 |
| [extension.ts](./src/extension.ts) | VSCode拡張機能のエントリーポイント実装。 |
| [graphEditorTypes.ts](./src/graphEditorTypes.ts) | 共通の型定義。 |
| [nodeEditorProvider.ts](./src/nodeEditorProvider.ts) | vscode.CustomTextEditorProviderの実装。 |
