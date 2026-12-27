import { SGGrapthLinkOptions } from './link';
import { SGGraphGroupOptions, SGGroup } from './group';
import { SGGraphNodeOptions, SGNode } from './node';
import { NodeClass } from './property';
import { link } from './root-functions';
import { GraphObject, LabelObject, LocationObject } from './types';

export abstract class SGGraph implements LocationObject, LabelObject, GraphObject {
  location: number[] = [0, 0];
  label: string = '';
  topLeft(left: number, top: number) {
    this.location = [left, top];
  }
  setLabel(label: string) {
    this.label = label;
  }
  node<T extends NodeClass, P = {}, M = {}>(label: string, options: SGGraphNodeOptions<T, P, M>): SGNode<T, P, M> {
    const node = new SGNode<T, P, M>(options.class, options.privates, options.params);
    node.setLabel(label);
    node.topLeft(options.left, options.top);
    if (options.width !== undefined && options.height !== undefined) {
      node.setSize(options.width, options.height);
    }
    return node;
  }
  group(label: string, options: SGGraphGroupOptions): SGGroup {
    const group = new SGGroup(options);
    group.setLabel(label);
    return group;
  }
  abstract initialize(sg: SGContext): void;
}

export class SGContext {
  private graph: SGGraph;
  constructor(graph: SGGraph) {
    this.graph = graph;
  }
  node<T extends NodeClass, P = {}, M = {}>(label: string, options: SGGraphNodeOptions<T, P, M>): SGNode<T, P, M> {
    return this.graph.node(label, options);
  }
  group(label: string, options: SGGraphGroupOptions): SGGroup {
    return this.graph.group(label, options);
  }
  link(options: SGGrapthLinkOptions) {
    return link(options);
  }
}

/** 現在使われていない */
export class SGView implements LocationObject, LabelObject {
  location: number[] = [0, 0];
  label: string = ''
  topLeft(left: number, top: number) {
    this.location = [left, top];
  }
  setLabel(label: string) {
    this.label = label;
  }
}
