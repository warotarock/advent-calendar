export type PortDirection = 'in' | 'out' | 'inout';

export interface EditorProperty {
  name: string;
  label: string;
  direction: PortDirection;
  description?: string;
  width?: number;
  height?: number;
  invalidPrivate?: boolean;
  invalidParam?: boolean;
}

export interface EditorNode {
  id: string;
  label: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  layer: string;
  properties: EditorProperty[];
  privatePropertyNames?: string[];
}

export interface EditorLink {
  fromNodeId: string;
  fromProperty: string;
  fromAccessor?: string;
  toNodeId: string;
  toProperty: string;
  toAccessor?: string;
  fromSide?: string;
  toSide?: string;
  fromCap?: string;
  toCap?: string;
  lineStyle?: string;
}

export interface EditorGroup {
  id?: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  borderColor?: string;
  leftValueRange?: TextRange;
  topValueRange?: TextRange;
  widthValueRange?: TextRange;
  heightValueRange?: TextRange;
  optionsObjectInsertPos?: number;
}

export interface GraphData {
  nodes: EditorNode[];
  links: EditorLink[];
  groups?: EditorGroup[];
}

export interface TextRange {
  start: number;
  end: number;
}

export interface ParsedPropertyConfigEntry {
  labelRange?: TextRange;
  labelQuote?: string;
  labelValue?: string;
  descriptionRange?: TextRange;
  descriptionQuote?: string;
  descriptionValue?: string;
  width?: number;
  height?: number;
  entryObjectRange?: TextRange;
  entryObjectInsertPos?: number;
}

export interface ParsedNode extends EditorNode {
  labelRange: TextRange | undefined;
  labelQuote: string | undefined;
  leftValueRange: TextRange | undefined;
  topValueRange: TextRange | undefined;
  widthValueRange: TextRange | undefined;
  heightValueRange: TextRange | undefined;
  optionsObjectInsertPos: number | undefined;
  propertyConfigs: Map<string, ParsedPropertyConfigEntry>;
  propertyConfigObjectInsertPos: number | undefined;
  classExpressionType?: 'inlineObject' | 'newClass' | 'variable' | 'other';
  classExpressionName?: string;
  classExpressionRange?: TextRange;
  showProperties?: string[];
  hideProperties?: string[];
  privatePropertyNames?: string[];
}

export interface EditorError {
  message: string;
  line?: number;
  column?: number;
}

export interface ParseResult {
  graphData: GraphData;
  nodesById: Map<string, ParsedNode>;
  groupsById?: Map<string, EditorGroup>;
  errors: EditorError[];
}
