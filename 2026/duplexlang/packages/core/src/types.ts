export interface SourcePos {
  line: number   // 0-indexed
  column: number // 0-indexed
  offset: number // 0-indexed character offset
}

export interface SourceSpan {
  start: SourcePos
  end: SourcePos
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info'

export type DiagnosticSource = 'lexer' | 'parser' | 'analyzer' | 'typescript'

export interface Diagnostic {
  code: string
  message: string
  severity: DiagnosticSeverity
  source: DiagnosticSource
  span: SourceSpan
}

export type TokenKind =
  | 'INDENT'
  | 'DEDENT'
  | 'NEWLINE'
  | 'EOF'
  | 'IDENT'
  | 'NUMBER'
  | 'STRING'
  | 'TEMPLATE'
  | 'OPERATOR'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACE'
  | 'RBRACE'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'COLON'
  | 'COMMA'
  | 'DOT'
  | 'SEMICOLON'
  | 'ARROW'
  | 'AMP'
  | 'PIPE'
  | 'GT'
  | 'LT'
  | 'EQ'

export interface CommentTrivia {
  kind: 'line' | 'block' | 'jsdoc'
  text: string
  span: SourceSpan
}

export interface Token {
  kind: TokenKind
  value: string
  span: SourceSpan
  leadingComments?: CommentTrivia[]
}

// ============================================================================
// AST Nodes
// ============================================================================

export type TaskExprNode =
  | { kind: 'TaskRef'; name: string; span: SourceSpan }
  | { kind: 'TaskAnd'; left: TaskExprNode; right: TaskExprNode; span: SourceSpan }
  | { kind: 'TaskOr'; left: TaskExprNode; right: TaskExprNode; span: SourceSpan }
  | { kind: 'TaskGroup'; inner: TaskExprNode; span: SourceSpan }

export interface TaskTarget {
  varName?: string
  varSpan?: SourceSpan
  taskExpr: TaskExprNode
  span: SourceSpan
}

export interface ScopeDirective {
  scopeName: string // 'none' or named scope
  nameSpan?: SourceSpan
  span: SourceSpan
}

export interface StepItem {
  name: string
  isLoop: boolean
  span: SourceSpan
}

export interface StepPath {
  items: StepItem[]
  hasEnds: boolean
  span: SourceSpan
}

export interface StepsBlock {
  paths: StepPath[]
  span: SourceSpan
}

export interface ParamNode {
  name: string
  nameSpan: SourceSpan
  typeText?: string
  doneTask?: TaskExprNode
  jsdoc?: string
  span: SourceSpan
}

export interface BlockNode {
  statements: StatementNode[]
  span: SourceSpan
}

export interface ProgramNode {
  kind: 'Program'
  scopeDirective?: ScopeDirective
  statements: StatementNode[]
  span: SourceSpan
}

export type StatementNode =
  | ImportDeclNode
  | ExportStmtNode
  | TypeAliasDeclNode
  | InterfaceDeclNode
  | FunctionDeclNode
  | ClassDeclNode
  | VarDeclNode
  | IfStmtNode
  | ForStmtNode
  | ReturnStmtNode
  | ThrowStmtNode
  | EndsStmtNode
  | ScopeStmtNode
  | ExprStmtNode
  | ErrorStmtNode

export interface ImportDeclNode {
  kind: 'ImportDecl'
  rawText: string
  span: SourceSpan
}

export interface ExportStmtNode {
  kind: 'ExportStmt'
  declaration?: StatementNode
  rawText?: string
  span: SourceSpan
}

export interface TypeAliasDeclNode {
  kind: 'TypeAliasDecl'
  name: string
  nameSpan: SourceSpan
  isExport: boolean
  rawText: string
  span: SourceSpan
}

export interface InterfaceDeclNode {
  kind: 'InterfaceDecl'
  name: string
  nameSpan: SourceSpan
  isExport: boolean
  membersText: string[]
  span: SourceSpan
}

export interface FunctionDeclNode {
  kind: 'FunctionDecl'
  name: string
  nameSpan: SourceSpan
  isExport: boolean
  isAsync: boolean
  isExtended: boolean
  params: ParamNode[]
  returnTypeText?: string
  todoTask?: TaskExprNode
  argTodos: TaskTarget[]
  completes: TaskTarget[]
  guards: TaskTarget[]
  scopeDirective?: ScopeDirective
  stepsBlock?: StepsBlock
  endsScope?: string
  endsSpan?: SourceSpan
  body: BlockNode
  jsdoc?: string
  span: SourceSpan
}

export interface ClassMemberNode {
  kind: 'property' | 'constructor' | 'method'
  access: 'public' | 'private' | 'protected'
  name: string
  nameSpan: SourceSpan
  isAsync?: boolean
  typeText?: string
  initExpr?: ExprNode
  params?: ParamNode[]
  returnTypeText?: string
  todoTask?: TaskExprNode
  argTodos?: TaskTarget[]
  completes?: TaskTarget[]
  guards?: TaskTarget[]
  scopeDirective?: ScopeDirective
  stepsBlock?: StepsBlock
  endsScope?: string
  endsSpan?: SourceSpan
  body?: BlockNode
  jsdoc?: string
  span: SourceSpan
}

export interface ClassDeclNode {
  kind: 'ClassDecl'
  name: string
  nameSpan: SourceSpan
  isExport: boolean
  extendsList: string[]
  implementsList: string[]
  members: ClassMemberNode[]
  jsdoc?: string
  span: SourceSpan
}

export interface VarDeclNode {
  kind: 'VarDecl'
  declKind: 'const' | 'let'
  isExport: boolean
  name: string
  nameSpan: SourceSpan
  typeText?: string
  init?: ExprNode
  span: SourceSpan
}

export interface IfStmtNode {
  kind: 'IfStmt'
  conditionText: string
  conditionExpr?: ExprNode
  conditionSpan: SourceSpan
  stepLabel?: string
  stepLabelSpan?: SourceSpan
  thenBlock: BlockNode
  elseBranch?: IfStmtNode | BlockNode
  isOneLine: boolean
  span: SourceSpan
}

export interface ForStmtNode {
  kind: 'ForStmt'
  forKind: 'c-style' | 'for-of'
  headerText: string
  loopVar?: string
  loopVarSpan?: SourceSpan
  iterableExpr?: ExprNode
  body: BlockNode
  span: SourceSpan
}

export interface ReturnStmtNode {
  kind: 'ReturnStmt'
  expr?: ExprNode
  span: SourceSpan
}

export interface ThrowStmtNode {
  kind: 'ThrowStmt'
  expr: ExprNode
  span: SourceSpan
}

export interface EndsStmtNode {
  kind: 'EndsStmt'
  scopeName: string
  scopeSpan: SourceSpan
  body?: BlockNode
  callExpr?: ExprNode
  span: SourceSpan
}

export interface ScopeStmtNode {
  kind: 'ScopeStmt'
  scopeName: string
  span: SourceSpan
}

export interface ExprStmtNode {
  kind: 'ExprStmt'
  expr: ExprNode
  span: SourceSpan
}

export interface ErrorStmtNode {
  kind: 'ErrorStmt'
  rawText: string
  span: SourceSpan
}

export type ExprNode =
  | { kind: 'IdentifierExpr'; name: string; span: SourceSpan }
  | { kind: 'LiteralExpr'; raw: string; span: SourceSpan }
  | { kind: 'MemberExpr'; object: ExprNode; property: string; propertySpan: SourceSpan; span: SourceSpan }
  | {
      kind: 'CallExpr'
      callee: ExprNode
      args: ExprNode[]
      endsScope?: string
      endsSpan?: SourceSpan
      style: 'inline' | 'indented-all' | 'indented-trailing'
      span: SourceSpan
    }
  | { kind: 'AwaitExpr'; expr: ExprNode; span: SourceSpan }
  | { kind: 'NewExpr'; callee: ExprNode; args: ExprNode[]; span: SourceSpan }
  | { kind: 'AssignExpr'; target: ExprNode; operator: string; value: ExprNode; span: SourceSpan }
  | { kind: 'ArrayLiteralExpr'; elements: ExprNode[]; style: 'inline' | 'indented'; span: SourceSpan }
  | {
      kind: 'ObjectLiteralExpr'
      properties: Array<{ key: string; keySpan: SourceSpan; value: ExprNode; span: SourceSpan }>
      style: 'inline' | 'indented'
      span: SourceSpan
    }
  | {
      kind: 'ArrowFunctionExpr'
      isAsync: boolean
      isExtended: boolean
      params: ParamNode[]
      returnTypeText?: string
      todoTask?: TaskExprNode
      argTodos: TaskTarget[]
      completes: TaskTarget[]
      guards: TaskTarget[]
      scopeDirective?: ScopeDirective
      stepsBlock?: StepsBlock
      endsScope?: string
      body: BlockNode
      span: SourceSpan
    }
  | { kind: 'RawExpr'; rawText: string; referencedIdents: Array<{ name: string; span: SourceSpan }>; span: SourceSpan }
