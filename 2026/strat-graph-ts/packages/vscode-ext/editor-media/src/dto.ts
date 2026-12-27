
// ============================================================
// Data transfer objects (as received from VS Code)
// ============================================================

export type PortDirection = 'in' | 'out';
export type PositionSpec = 'left' | 'right' | 'top' | 'bottom';
export type PortPositionSide = PositionSpec | 'auto';

export interface NodeProperty {
  name: string;
  label?: string;
  description?: string;
  direction: PortDirection;
  width?: number;
  height?: number;
  invalidPrivate?: boolean;
  invalidParam?: boolean;
}

export interface GraphNode {
  id: string;
  label?: string;
  layer?: string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  properties: NodeProperty[];
  privatePropertyNames?: string[];
}

export interface GraphLink {
  fromNodeId: string;
  toNodeId: string;
  fromProperty: string;
  fromAccessor?: string;
  toProperty: string;
  toAccessor?: string;
  fromSide?: string;
  toSide?: string;
  fromCap?: string;
  toCap?: string;
  lineStyle?: string;
}

export interface GraphGroup {
  id?: string;
  label?: string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  color?: string;
  borderColor?: string;
}

export interface EditorError {
  message: string;
  line?: number;
  column?: number;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
  groups?: GraphGroup[];
}
