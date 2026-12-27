// ============================================================
// Data types for rendering (normalized – all numbers, no undefined)
// ============================================================

export interface DrawProperty {
  name: string;
  label: string;
  description: string;
  direction: 'in' | 'out';
  width?: number;
  height: number;
  invalidPrivate?: boolean;
  invalidParam?: boolean;
}

export interface DrawNode {
  id: string;
  label: string;
  layer: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  properties: DrawProperty[];
}

export interface DrawLink {
  fromNodeId: string;
  toNodeId: string;
  fromProperty: string;
  toProperty: string;
  fromSide: string;
  toSide: string;
  fromCap?: string;
  toCap?: string;
  lineStyle?: string;
}

export interface DrawGroup {
  id?: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  borderColor?: string;
}

// ============================================================
// Mode & Handle types
// ============================================================

export type EditorInteractionMode = 'default' | 'resize';
export type ResizeHandleKind = 'nw' | 'ne' | 'se' | 'sw' | 'n' | 'e' | 's' | 'w';

export interface ResizeTargetRect {
  type: 'group' | 'node' | 'property';
  id: string;
  subId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

// ============================================================
// Render state
// ============================================================

export interface LinkDragState {
  fromNodeId: string;
  fromProperty: string;
  fromSide: 'left' | 'right';
  currentX: number;
  currentY: number;
}

export interface LinkEndpointDragState {
  link: DrawLink;
  end: 'from' | 'to';
  fixedX: number;
  fixedY: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

/** A port circle to be rendered on a property row. */
export interface DrawPort {
  nodeId: string;
  propertyName: string;
  side: 'left' | 'right';
  isSelected: boolean;
}

export interface RenderState {
  panX: number;
  panY: number;
  scale: number;
  selectedNodeId: string;
  selectedPropertyName: string;
  selectedGroupId: string;
  selectedLink: DrawLink | null;
  interactionMode: EditorInteractionMode;
  resizeTarget: ResizeTargetRect | null;
  linkDrag: LinkDragState | null;
  isLinkDragActive: boolean;
  linkEndpointDrag: LinkEndpointDragState | null;
  isLinkEndpointDragActive: boolean;
  suppressedLink: DrawLink | null;
  colorMode: string;
  activePorts: DrawPort[];
  /** Node id whose header should be highlighted as a drop target during link-endpoint drag */
  nodeAnchorTargetId: string;
}
