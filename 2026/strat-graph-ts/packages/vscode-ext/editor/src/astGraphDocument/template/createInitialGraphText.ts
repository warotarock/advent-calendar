// 新規グラフ文書の初期テンプレートテキストを生成する
export function createInitialGraphText(): string {
  return `import { SG } from "strat-graph";

export class NodeClass1 {
  propertyA = new SG.NodeProperty<string>("プロパティA", {
    width: 160, height: 24,
    description: "説明",
  });
}

export class MyGraph extends SG.SGGraph {
  initialize(ctx: SG.SGContext) {
    const node1 = ctx.node("Node1", {
      left: 80, top: 80, class: new NodeClass1()
    });
  }
}
`;
}
