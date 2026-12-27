import * as ts from 'typescript';

export interface LinkEndpoint {
  nodeId: string;
  propertyName: string;
  accessor?: 'properties' | 'privates' | 'params';
}

export interface LinkObjectArgumentParseResult {
  from: LinkEndpoint;
  to: LinkEndpoint;
  fromSide?: string;
  toSide?: string;
  fromCap?: string;
  toCap?: string;
  lineStyle?: string;
  fromRange?: { start: number; end: number };
  toRange?: { start: number; end: number };
}

export interface SymbolResolverContext {
  variableDecls: Map<string, ts.VariableDeclaration>;
  classDecls: Map<string, ts.ClassDeclaration>;
  interfaceDecls: Map<string, ts.InterfaceDeclaration>;
  functionDecls: Map<string, ts.FunctionDeclaration>;
  thisMemberInitializers: Map<string, ts.Expression>;
  sourceTextByDecl: Map<ts.Declaration, string>;
}

export interface StringLiteralInfo {
  start: number;
  end: number;
  quote: string;
  value: string;
}

export interface PropertyConfigEntryInfo {
  label?: StringLiteralInfo;
  description?: StringLiteralInfo;
  width?: number;
  height?: number;
  entryObjectRange?: { start: number; end: number };
  entryObjectInsertPos?: number;
}

export interface NodeOptionsParseResult {
  left: number | undefined;
  top: number | undefined;
  width: number | undefined;
  height: number | undefined;
  leftValueRange: { start: number; end: number } | undefined;
  topValueRange: { start: number; end: number } | undefined;
  widthValueRange: { start: number; end: number } | undefined;
  heightValueRange: { start: number; end: number } | undefined;
  classExpression: ts.Expression | undefined;
  classExpressionType: 'inlineObject' | 'newClass' | 'variable' | 'other' | undefined;
  classExpressionName: string | undefined;
  classExpressionRange: { start: number; end: number } | undefined;
  privatesExpression: ts.Expression | undefined;
  paramsExpression: ts.Expression | undefined;
  propertyConfigs: Map<string, PropertyConfigEntryInfo>;
  propertyConfigObjectInsertPos: number | undefined;
  showProperties: string[] | undefined;
  hideProperties: string[] | undefined;
}

export interface GraphNodeCallInfo {
  variableDeclaration: ts.VariableDeclaration;
  callExpression: ts.CallExpression;
  optionsObject?: ts.ObjectLiteralExpression;
  classExpression?: ts.Expression;
}

export interface DiscoveredProperty {
  name: string;
  defaultLabel: string | undefined;
  description?: string;
  width?: number;
  height?: number;
  invalidPrivate?: boolean;
  invalidParam?: boolean;
}
