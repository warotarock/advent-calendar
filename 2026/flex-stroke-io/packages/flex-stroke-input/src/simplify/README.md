# simplify

入力点列から形状を保ったまま冗長な頂点を削減する頂点間引き・単純化モジュールです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 頂点間引きモジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | 頂点間引きアルゴリズムのオプション型定義。 |
| [ramer-douglas-peucker.ts](./ramer-douglas-peucker.ts) | Ramer–Douglas–Peucker アルゴリズムによるポリライン頂点間引き (`ramerDouglasPeucker`, `ramerDouglasPeuckerIndices`)。 |
