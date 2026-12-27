import { SG } from "../src";
import { INITIAL_PRICE, TAX_RATE, calcTax, calcTotal, DisplayService } from "./sample04-extern";

// 変数と関数をノードとして定義する例
// ・SG.instantiateVariableを使用して変数をノードとして表示
// ・SG.instantiateFunctionを使用して関数をノードとして表示

// --- 変数ノード（ヘッダのみ表示） ---
const priceNode = SG.node("本体価格", {
  left: 60,
  top: 80,
  class: SG.instantiateVariable(INITIAL_PRICE),
});

const rateNode = SG.node("消費税率", {
  left: 60,
  top: 240,
  class: SG.instantiateVariable(TAX_RATE),
});

// --- 関数ノード（引数は params で指定、存在しない引数は赤文字表示） ---
const taxCalcNode = SG.node("消費税計算", {
  left: 320,
  top: 145,
  class: SG.instantiateFunction(calcTax),
  params: {
    price: new SG.NodeProperty<number>("金額"),
    rate: new SG.NodeProperty<number>("税率"),
    // 存在しない引数名（エディタ上で赤文字警告表示されることを確認）
    unknownArg: new SG.NodeProperty<string>("無効引数"),
  },
});

const totalCalcNode = SG.node("合計金額計算", {
  left: 580,
  top: 80,
  class: SG.instantiateFunction(calcTotal),
  params: {
    price: new SG.NodeProperty<number>("税抜金額"),
    tax: new SG.NodeProperty<number>("税額"),
  },
});

// --- クラスノード（privates に存在しないプロパティを指定して赤文字警告確認） ---
const displayNode = SG.node("画面表示", {
  left: 840,
  top: 100,
  class: SG.instantiate(DisplayService),
  privates: {
    // 存在しないプライベートメンバ（エディタ上で赤文字警告表示されることを確認）
    invalidMethod: new SG.NodeProperty<() => void>("無効メソッド"),
  },
});

// --- リンク定義 ---
// 1. 変数ノード（ヘッダ直リンク） -> 関数引数ポート
SG.link({ from: priceNode, to: taxCalcNode.params.price });
SG.link({ from: rateNode, to: taxCalcNode.params.rate });
SG.link({ from: priceNode, to: totalCalcNode.params.price });

// 2. 関数戻り値（ノードヘッダ直リンク） -> 関数引数ポート
SG.link({ from: taxCalcNode, to: totalCalcNode.params.tax });

// 3. 関数戻り値（ノードヘッダ直リンク） -> クラスメソッドポート
SG.link({ from: totalCalcNode, to: displayNode.properties.show });
