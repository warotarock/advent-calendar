import { SG } from "../src";

// よりシンプルなグラフの記述例
// ・グラフクラスを定義せずにSG.nodeとSG.linkを使用してグラフを構築
// ・ノードクラスを定義せずにオブジェクトとSG.NodePropertyを使用してノードを作成
// ・SG.groupを使用してノードの背面に色つき矩形とラベルテキストを表示（グループ表示）

// グループ1: Node1 と Node2 を囲むグループ（Webカラー名で指定、背景・ボーダーは自動設定）
SG.group("データパイプライン", {
	left: 70,
	top: 50,
	width: 445,
	height: 180,
	color: "blue",
});

const node1 = SG.node("Node1", {
	left: 90, top: 99, class: {
		propertyA: new SG.NodeProperty<string>(),
		propertyB: new SG.NodeProperty<number>()
	},
});

const node2 = SG.node("Node2", {
	left: 335, top: 100, class: {
		propertyC: new SG.NodeProperty<string>()
	},
});

// グループ2: Node3 を囲むグループ（Webカラー名で指定、背景・ボーダーは自動設定）
SG.group("出力モジュール", {
	left: 560,
	top: 50,
	width: 220,
	height: 180,
	color: "green",
});

const node3 = SG.node("Node3", {
	left: 590, top: 100, class: {
		result: new SG.NodeProperty<string>()
	},
});

SG.link({ from: node1.properties.propertyA, to: node2 });
SG.link({ from: node1.properties.propertyB, to: node2.properties.propertyC });
SG.link({ from: node2.properties.propertyC, to: node3.properties.result });
