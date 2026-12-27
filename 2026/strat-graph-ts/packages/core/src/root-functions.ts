import { SGGraphGroupOptions, SGGroup } from './group';
import { SGGrapthLinkOptions } from './link';
import { SGGraphNodeOptions, SGNode } from './node';
import { NodeClass } from './property';

export function node<T extends NodeClass, P = {}, M = {}>(label: string, options: SGGraphNodeOptions<T, P, M>): SGNode<T, P, M> {
  // ノード記述用の空の関数
  const node = new SGNode<T, P, M>(options.class, options.privates, options.params);
  node.setLabel(label);
  node.topLeft(options.left, options.top);
  return node;
}

export function group(label: string, options: SGGraphGroupOptions): SGGroup {
  // グループ記述用の空の関数
  const group = new SGGroup(options);
  group.setLabel(label);
  return group;
}

export function link<T1, T2>(options: SGGrapthLinkOptions): void {
  // ノード記述用の空の関数
}