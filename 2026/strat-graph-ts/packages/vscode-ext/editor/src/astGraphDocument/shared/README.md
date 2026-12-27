# astGraphDocument / shared

モジュール内の複数のサブディレクトリから共通利用される型定義・定数・ユーティリティをまとめたディレクトリ。

## ファイル

| ファイル | 概要 |
|---|---|
| [internalTypes.ts](./internalTypes.ts) | モジュール内部でのみ使用する型定義（`SymbolResolverContext`・`LinkEndpoint`・`NodeOptionsParseResult`・`DiscoveredProperty` など）。関数や変数の解決、`params` オプション・アクセサをサポートする。 |
| [constants.ts](./constants.ts) | モジュール共通の定数（`DEFAULT_LAYER`・`NODE_LINK_PORT_NAME`）。 |
| [astPredicates.ts](./astPredicates.ts) | TypeScript AST の判定・探索に関するユーティリティ関数。ノード呼び出し・リンク呼び出し・クラス継承の判定や、関数宣言・変数宣言、クラスメンバ・プロパティ名の取得などを提供する。 |
| [textUtils.ts](./textUtils.ts) | テキスト・文字列処理に関するユーティリティ関数。行インデントの取得、クォートエスケープ、プロパティキー変換、重複排除、文字列リテラル情報の抽出などを提供する。 |
