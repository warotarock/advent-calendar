import { SG } from "../../core/src";
import { NodeProperty } from "../../core/src/property";
import { GraphNode, PortDirection } from "../editor-media/src/dto";

class _NodeProperty implements SG.NodeClassOf<NodeProperty<any>> {
  label = new SG.NodeProperty<string>();
  description = new SG.NodeProperty<string>();
  direction = new SG.NodeProperty<PortDirection>();
  width = new SG.NodeProperty<number>();
  height = new SG.NodeProperty<number>();
}

class _GraphNode implements SG.NodeClassOf<GraphNode> {
  id = new SG.NodeProperty<string>("id", { description: "ノードのID。グラフ内で定義された変数名がそのまま使用される。", width: 160, height: 24 });
  label = new SG.NodeProperty<string>();
  layer = new SG.NodeProperty<string>();
  x = new SG.NodeProperty<number | string>();
  y = new SG.NodeProperty<number | string>();
  properties = new SG.NodeProperty<NodeProperty<any>[]>();
}

export class MyGraph extends SG.SGGraph {

  initialize(sg: SG.SGContext) {
    const graphNode = sg.node("GraphNode", { left: 40, top: 30, class: new _GraphNode() });
    const nodeProperty = sg.node("NodeProperty", { left: 300, top: 30, class: new _NodeProperty() });
    sg.link({ from: graphNode.properties.properties, to: nodeProperty.properties.description, toPortCap: 'circle' });
  }
}
