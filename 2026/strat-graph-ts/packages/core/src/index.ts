import * as _Graph from './graph';
import * as _Group from './group';
import * as _Node from './node';
import * as _Property from './property';
import * as _RootFunctions from './root-functions';
import * as _Types from './types';

export namespace SG {
  // types
  export type NodeClassOf<T> = _Types.NodeClassOf<T>;
  export type SGGraphNodeOptions<T extends _Property.NodeClass, P = {}, M = {}> = _Node.SGGraphNodeOptions<T, P, M>;
  export type PropertyConfig = _Node.PropertyConfig;
  export type SGGraphGroupOptions = _Group.SGGraphGroupOptions;
  export type SGColorName = _Group.SGColorName;
  export type NodeProperty<T> = _Property.NodeProperty<T>;
  export type NodeClassInstance<T> = _Property.NodeClassInstance<T>;
  export type NodeClassStatic<C> = _Property.NodeClassStatic<C>;
  export type NodeClassCombined<C> = _Property.NodeClassCombined<C>;
  export type SGContext = _Graph.SGContext;
  // graph definition
  export const SGGraph = _Graph.SGGraph;
  export const SGGroup = _Group.SGGroup;
  export const SGNode = _Node.SGNode;
  export const NodeClass = _Property.NodeClass;
  export const NodeProperty = _Property.NodeProperty;
  export const SGContext = _Graph.SGContext;
  // graph construction operations
  export const instantiate = _Property.instantiate;
  export const instantiateStatic = _Property.instantiateStatic;
  export const instantiateFunction = _Property.instantiateFunction;
  export const instantiateVariable = _Property.instantiateVariable;
  export const link = _RootFunctions.link;
  export const node = _RootFunctions.node;
  export const group = _RootFunctions.group;
}