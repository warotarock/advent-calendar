# astGraphDocument / resolver

シンボル（クラス・変数・インポート先）の解決と、ノードの class 式を辿ったプロパティ名の探索処理をまとめたディレクトリ。

## ファイル

| ファイル | 概要 |
|---|---|
| [symbolResolverContext.ts](./symbolResolverContext.ts) | ファイル内の変数・クラス・インターフェース宣言に加え、関数宣言やトップレベル変数宣言を収集して `SymbolResolverContext` を構築する。クラスベーススタイル用の `this.xxx` 解決コンテキストも提供する。 |
| [propertyDiscovery.ts](./propertyDiscovery.ts) | class 式（オブジェクトリテラル・`new MyClass()`・識別子・`this.xxx`・`SG.instantiateFunction`・`SG.instantiateVariable` など）を辿り、プロパティ名や関数の引数名リストを収集・解決する。循環参照を防止する `seen` セットを持つ。 |
| [importResolver.ts](./importResolver.ts) | ソースファイルの相対 import 文を解析し、インポート先ファイルからクラス・インターフェース・関数・変数宣言を読み込んで `SymbolResolverContext` に追加する。インポート越しのシンボル・プロパティ解決を実現する。 |
