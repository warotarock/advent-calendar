import * as ts from 'typescript';

// `graph.node(...)` 呼び出しかどうかを判定する
export function isGraphNodeCall(call: ts.CallExpression): boolean {
  return ts.isPropertyAccessExpression(call.expression)
    && call.expression.name.text === 'node'
    && ts.isIdentifier(call.expression.expression)
    && call.expression.expression.text === 'graph';
}

// `SG.node(...)` 呼び出しかどうかを判定する（クラスを使わない記述スタイル用）
export function isSgNodeCall(call: ts.CallExpression): boolean {
  return ts.isPropertyAccessExpression(call.expression)
    && call.expression.name.text === 'node'
    && ts.isIdentifier(call.expression.expression)
    && call.expression.expression.text === 'SG';
}

// `<contextParam>.node(...)` 呼び出しかどうかを判定する
export function isContextNodeCall(call: ts.CallExpression, contextParamNames: Set<string>): boolean {
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'node') {
    return false;
  }
  if (ts.isIdentifier(call.expression.expression)
    && contextParamNames.has(call.expression.expression.text)) {
    return true;
  }
  return false;
}

// `graph.group(...)` 呼び出しかどうかを判定する
export function isGraphGroupCall(call: ts.CallExpression): boolean {
  return ts.isPropertyAccessExpression(call.expression)
    && call.expression.name.text === 'group'
    && ts.isIdentifier(call.expression.expression)
    && call.expression.expression.text === 'graph';
}

// `SG.group(...)` 呼び出しかどうかを判定する
export function isSgGroupCall(call: ts.CallExpression): boolean {
  return ts.isPropertyAccessExpression(call.expression)
    && call.expression.name.text === 'group'
    && ts.isIdentifier(call.expression.expression)
    && call.expression.expression.text === 'SG';
}

// `<contextParam>.group(...)` 呼び出しかどうかを判定する
export function isContextGroupCall(call: ts.CallExpression, contextParamNames: Set<string>): boolean {
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'group') {
    return false;
  }
  if (ts.isIdentifier(call.expression.expression)
    && contextParamNames.has(call.expression.expression.text)) {
    return true;
  }
  return false;
}

// `SG.link(...)` または `<contextParam>.link(...)` 呼び出しかどうかを判定する
export function isSgLinkCall(call: ts.CallExpression, contextParamNames?: Set<string>): boolean {
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'link') {
    return false;
  }
  if (!ts.isIdentifier(call.expression.expression)) {
    return false;
  }
  const name = call.expression.expression.text;
  if (name === 'SG') {
    return true;
  }
  if (contextParamNames && contextParamNames.has(name)) {
    return true;
  }
  return false;
}

// SGGraph を拡張したクラスの initialize() メソッドの第1パラメータ名を取得する
export function getInitializeParamName(classDecl: ts.ClassDeclaration): string | undefined {
  const initMethod = classDecl.members.find(
    (m) => ts.isMethodDeclaration(m) && m.name && ts.isIdentifier(m.name) && m.name.text === 'initialize'
  ) as ts.MethodDeclaration | undefined;
  if (!initMethod || initMethod.parameters.length === 0) {
    return undefined;
  }
  const firstParam = initMethod.parameters[0];
  if (ts.isIdentifier(firstParam.name)) {
    return firstParam.name.text;
  }
  return undefined;
}

// ファイル内の全 SGGraph クラスの initialize() パラメータ名を収集する
export function collectContextParamNames(sourceFile: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) && isGraphClassDeclaration(node)) {
      const paramName = getInitializeParamName(node);
      if (paramName) {
        names.add(paramName);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return names;
}

// クラス宣言が `extends SGGraph` または `extends SG.SGGraph` かを判定する
export function isGraphClassDeclaration(classDecl: ts.ClassDeclaration): boolean {
  if (!classDecl.heritageClauses) {
    return false;
  }
  for (const clause of classDecl.heritageClauses) {
    if (clause.token === ts.SyntaxKind.ExtendsKeyword) {
      for (const type of clause.types) {
        if (ts.isIdentifier(type.expression) && type.expression.text === 'SGGraph') {
          return true;
        }
        if (ts.isPropertyAccessExpression(type.expression) && type.expression.name.text === 'SGGraph') {
          return true;
        }
      }
    }
  }
  return false;
}

// ノードを囲む最も近いクラス宣言を検索する
export function findEnclosingClassDeclaration(node: ts.Node): ts.ClassDeclaration | undefined {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isClassDeclaration(current)) {
      return current;
    }
    current = current.parent;
  }
  return undefined;
}

// PropertyName ノードからテキストを取得する
export function getPropertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

// ノードに static 修飾子が付いているかを判定する
export function hasStaticModifier(node: ts.Node): boolean {
  const modifiers = 'modifiers' in node ? (node.modifiers as ts.NodeArray<ts.ModifierLike> | undefined) : undefined;
  return modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword) ?? false;
}

// クラスメンバーの初期化子を名前で取得する（必要なら static 限定）
export function findClassMemberInitializer(
  classLike: ts.ClassLikeDeclarationBase,
  memberName: string,
  staticOnly = false
): ts.Expression | undefined {
  for (const member of classLike.members) {
    if (!ts.isPropertyDeclaration(member) || !member.name || !member.initializer) {
      continue;
    }
    if (staticOnly && !hasStaticModifier(member)) {
      continue;
    }
    const keyName = getPropertyNameText(member.name);
    if (keyName === memberName) {
      return member.initializer;
    }
  }
  return undefined;
}

// 数値リテラル（負数を含む）を解析する
export function parseNumericLiteral(node: ts.Expression, sourceText: string): number | undefined {
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
    return -Number(node.operand.text);
  }
  if (ts.isNumericLiteral(node)) {
    return Number(node.text);
  }

  const raw = sourceText.slice(node.getStart(), node.getEnd());
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}
