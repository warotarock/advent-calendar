import { SG } from "../src";

// グラフを見やすくするための記述の例
// ・width, height, descriptionを指定してノードのサイズや説明を設定

export class NodeClass1 {
  propertyA = new SG.NodeProperty<string>("プロパティA", {
    width: 160,
    height: 40,
    description: "説明",
  });
}

export class MyGraph extends SG.SGGraph {
  initialize(sg: SG.SGContext) {
    const node1 = sg.node("Node1", {
      left: 80,
      top: 80,
      class: new NodeClass1(),
      propertyConfig: {
        propertyA: {
          label: "プロパティA",
        },
      },
    });
  }
}
