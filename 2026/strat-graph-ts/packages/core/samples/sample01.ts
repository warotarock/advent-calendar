import { SG } from "../src";
import { ExistingClass, ExistingInterface } from "./sample01-extern";

// ノードの同一性を担保するためのオブジェクトを定義
const myNode1Class = {
    propertyA: new SG.NodeProperty<string>("プロパティA"),
};

// ノードクラスを定義したうえで同一性を担保するオブジェクトを定義する例
class MyNode2Class extends SG.NodeClass {
    propertyB = new SG.NodeProperty<string>("プロパティB");
    propertyC = new SG.NodeProperty<number>("プロパティC");
}

// 既存のクラスをもとにノードクラスを定義する例
// NodeClassOfで手動定義する方法
class MyNodeXClass implements SG.NodeClassOf<ExistingInterface> {
    propertyZ = new SG.NodeProperty<string>();
    propertyW = new SG.NodeProperty<number>();
}
// インポートしたクラスから自動的にノードクラスを定義する方法
const nodeClassForExisting = SG.instantiate(ExistingClass);

export class MyGraph extends SG.SGGraph {

  // ノードの同一性を担保するためのオブジェクトを定義
  myNode2Class = new MyNode2Class();

  initialize(sg: SG.SGContext) {
    const node1 = sg.node("Node1", { left: 46, top: 51, class: myNode1Class,
      propertyConfig: {
        propertyA: { label: "プロパティA（別名）", description: "説明文です。" },
      },
    });
    // 基本的なノードの使い方2
    const node2 = sg.node("Node2", { left: 107, top: 165, class: this.myNode2Class,
      propertyConfig: {
        propertyB: { description: "ラベルを変更せず説明文のみ記述することもできます。" },
      },
    });
    // ノードクラスの定義なしでノードを作成する例
    const node3 = sg.node("Node3", { left: 347, top: 62,
      class: { propertyD: new SG.NodeProperty<string>(), propertyE: new SG.NodeProperty<number>() },
    });
    // プロパティではなくノードにリンクする例
    const node4 = sg.node("Node4", { left: 589, top: 127,
      class: { propertyF: new SG.NodeProperty<string>() },
    });
    // 既存のクラスからのリンクの例
    const nodeX = sg.node("NodeX", { left: 351, top: 221, class: new MyNodeXClass() });
    // リンクの無いノードの例、表示したいプロパティだけ指定する例
    const nodeXAuto1 = sg.node("NodeXAuto1", { left: 351, top: 343,
      class: nodeClassForExisting,
      privates: { method02: new SG.NodeProperty<() => void>() },
      showProperties: ['method02'] });
    // リンクの無いノードの例、非表示にしたいプロパティだけ指定する例
    const nodeXAuto2 = sg.node("NodeXAuto2", { left: 613, top: 332, class: nodeClassForExisting, hideProperties: ['propertyY'] });
    // リンク
    sg.link({ from: node1.properties.propertyA, to: node2.properties.propertyB, fromPort: 'right', toPort: 'right' });
    sg.link({ from: node2.properties.propertyC, to: node3.properties.propertyD, lineStyle: 'dot' });
    sg.link({ from: node3.properties.propertyE, to: node4, fromPort: 'right' });
    sg.link({ from: nodeX.properties.propertyW, to: node4.properties.propertyF, fromPort: 'right', toPort: 'left' });
    sg.link({ from: nodeXAuto1.privates.method02, to: nodeXAuto2, fromPort: 'right' });
  }
}
