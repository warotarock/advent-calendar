# DuplexLang (`.dplx`)

DuplexLang は、**タスクの完了保証（`todo` / `completes` / `done`）とライフサイクル検証**をコンパイル時に静的に行う TypeScript トランスパイル言語です。

- **ゼロコストの静的検証**: ランタイムに独自のオーバーヘッドを持たず、コンパイル時の静的解析後に標準の TypeScript / JavaScript へトランスパイルされます。
- **インデントベース構文**: 2スペース固定のインデントでブロックを表現し、行末セミコロンを禁止します。
- **開発支援**: CLI コンパイラ（`dplxc`）、Language Server（LSP）、VS Code 拡張機能を含みます。

## パッケージ構成

- `packages/core` (`@duplexlang/core`): 字句解析・構文解析・タスクライフサイクル解析・TypeScript トランスパイラ
- `packages/cli` (`@duplexlang/cli`): `dplxc` CLI ツール（`check` / `build` / `init`）
- `packages/lsp` (`@duplexlang/lsp`): Language Server Protocol サーバー
- `packages/vscode` (`duplexlang-vscode`): VS Code 拡張機能
- `examples/`: 言語仕様のサンプルコードおよび最小プロジェクト例（`examples/minimal-project`）

## セットアップとビルド

```bash
npm install
npm run build
npm test
```

## CLI (`dplxc`) の使い方

```bash
# 静的解析・型チェック
node packages/cli/dist/cli.js check examples/01_syntax_basics.dplx

# TypeScript / JavaScript へビルド
node packages/cli/dist/cli.js build examples/minimal-project/src --js-only --outDir dist

# 設定ファイル (dplxconfig.json) の生成
node packages/cli/dist/cli.js init
```

最小構成のサンプルプロジェクトは [examples/minimal-project](examples/minimal-project/README.md) を参照してください。

## ドキュメント

- [言語仕様書 (language_spec.md)](language_spec.md)
- [コンパイラ・LSP 設計仕様書 (compiler_design.md)](compiler_design.md)
