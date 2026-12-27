# StratGraph / core - コア機能の実装

## 概要

コア機能の実装です。ノードグラフ記述用の型定義やAPIを提供します。

## 主な提供機能

- **`SG.node(label, options)`**: ノードを定義する。
- **`SG.group(label, options)`**: グループ（背面に表示する色つき矩形とラベル）を定義する。
- **`SG.link(options)`**: ノードまたはプロパティ間のリンクを定義する。
- **`SG.instantiate(ctor)`**: 既存のクラスからノード用プロパティセット（インスタンスおよびstaticメンバー）を生成する。
- **`SG.instantiateStatic(ctor)`**: 既存のクラスからstaticメンバーのみのノード用プロパティセットを生成する。
- **`SG.instantiateFunction(fn)`**: 既存の関数からノード用定義を生成する。
- **`SG.instantiateVariable(val)`**: 既存の変数・定数からノード用定義を生成する。
- **`SG.NodeProperty`**: ノードが持つプロパティ・ポートの定義。
- **`SGGraphNodeOptions`**: ノード定義用オプション（`left`, `top`, `width`, `height`, `class`, `privates`（クラスのprivate/protectedメンバー指定用）, `params`（関数の引数指定用）, `showProperties`, `hideProperties` 等）。
- **`SGGraphGroupOptions`**: グループ定義用オプション（`left`, `top`, `width`, `height`, `color`, `borderColor` 等）。
