import * as ts from 'typescript';
import { DiscoveredProperty, SymbolResolverContext } from '../shared/internalTypes';
import { getPropertyNameText, findClassMemberInitializer, hasStaticModifier } from '../shared/astPredicates';
import { uniqueByName, getLabelInfoFromArgument } from '../shared/textUtils';
import { parseNumericLiteral } from '../shared/astPredicates';

// `new NodeProperty("label")` 式からデフォルトラベル文字列を抽出する
export function extractNodePropertyDefaultLabel(expr: ts.Expression, sourceText: string): string | undefined {
  if (!ts.isNewExpression(expr)) {
    return undefined;
  }
  const args = expr.arguments;
  if (!args || args.length === 0) {
    return undefined;
  }
  const firstArg = args[0];
  const info = getLabelInfoFromArgument(undefined, sourceText, firstArg);
  return info?.value;
}

// `new NodeProperty("label", { description, width, height })` 式からオプション値を抽出する
export function extractNodePropertyOptions(expr: ts.Expression, sourceText: string): { description?: string; width?: number; height?: number } {
  if (!ts.isNewExpression(expr)) {
    return {};
  }
  const args = expr.arguments;
  if (!args || args.length < 2) {
    return {};
  }
  const secondArg = args[1];
  if (!ts.isObjectLiteralExpression(secondArg)) {
    return {};
  }

  const result: { description?: string; width?: number; height?: number } = {};
  for (const prop of secondArg.properties) {
    if (!ts.isPropertyAssignment(prop)) {
      continue;
    }
    const keyName = getPropertyNameText(prop.name);
    if (!keyName) {
      continue;
    }
    if (keyName === 'description') {
      const info = getLabelInfoFromArgument(undefined, sourceText, prop.initializer);
      if (info) {
        result.description = info.value;
      }
    }
    if (keyName === 'width' || keyName === 'height') {
      const num = parseNumericLiteral(prop.initializer, sourceText);
      if (num !== undefined) {
        result[keyName] = num;
      }
    }
  }
  return result;
}

// class 式を再帰的に辿ってプロパティ名一覧を解決する（循環参照防止付き）
export function resolvePropertyNamesFromClassExpression(
  expr: ts.Expression,
  context: SymbolResolverContext,
  sourceText: string,
  seen = new Set<string>()
): DiscoveredProperty[] {
  if (ts.isClassExpression(expr)) {
    return resolvePropertiesFromClassMembers(expr.members, sourceText);
  }

  if (ts.isObjectLiteralExpression(expr)) {
    const result: DiscoveredProperty[] = [];
    for (const property of expr.properties) {
      if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) {
        continue;
      }
      const keyName = getPropertyNameText(property.name);
      if (!keyName) {
        continue;
      }
      const defaultLabel =
        ts.isPropertyAssignment(property)
          ? extractNodePropertyDefaultLabel(property.initializer, sourceText)
          : undefined;
      const options =
        ts.isPropertyAssignment(property)
          ? extractNodePropertyOptions(property.initializer, sourceText)
          : {};
      result.push({ name: keyName, defaultLabel, ...options });
    }
    return uniqueByName(result);
  }

  if (ts.isNewExpression(expr) && ts.isIdentifier(expr.expression)) {
    const classDecl = context.classDecls.get(expr.expression.text);
    if (!classDecl) {
      return [];
    }
    const declSourceText = context.sourceTextByDecl.get(classDecl) ?? sourceText;
    return resolvePropertiesFromClassDeclaration(classDecl, declSourceText);
  }

  if (
    ts.isNewExpression(expr)
    && ts.isPropertyAccessExpression(expr.expression)
    && ts.isIdentifier(expr.expression.expression)
  ) {
    const className = expr.expression.expression.text;
    const memberName = expr.expression.name.text;
    const key = `${className}.${memberName}`;
    if (seen.has(key)) {
      return [];
    }
    seen.add(key);
    const classDecl = context.classDecls.get(className);
    if (!classDecl) {
      return [];
    }
    const initializer = findClassMemberInitializer(classDecl, memberName, true);
    if (!initializer) {
      return [];
    }
    return resolvePropertyNamesFromClassExpression(initializer, context, sourceText, seen);
  }

  if (ts.isCallExpression(expr)) {
    const callee = expr.expression;
    const isInstantiateCall =
      (ts.isPropertyAccessExpression(callee) && callee.name.text === 'instantiate')
      || (ts.isIdentifier(callee) && callee.text === 'instantiate');
    const isInstantiateStaticCall =
      (ts.isPropertyAccessExpression(callee) && callee.name.text === 'instantiateStatic')
      || (ts.isIdentifier(callee) && callee.text === 'instantiateStatic');
    if ((isInstantiateCall || isInstantiateStaticCall) && expr.arguments.length >= 1) {
      const arg = expr.arguments[0];
      if (ts.isIdentifier(arg)) {
        const classDecl = context.classDecls.get(arg.text);
        if (classDecl) {
          const declSourceText = context.sourceTextByDecl.get(classDecl) ?? sourceText;
          return resolvePropertiesFromClassDeclaration(classDecl, declSourceText, isInstantiateStaticCall);
        }
        const interfaceDecl = context.interfaceDecls.get(arg.text);
        if (interfaceDecl && !isInstantiateStaticCall) {
          return resolvePropertiesFromInterfaceDeclaration(interfaceDecl);
        }
      }
    }
    return [];
  }

  if (ts.isPropertyAccessExpression(expr) && expr.expression.kind === ts.SyntaxKind.ThisKeyword) {
    const memberName = expr.name.text;
    const key = `this.${memberName}`;
    if (seen.has(key)) {
      return [];
    }
    seen.add(key);
    const initializer = context.thisMemberInitializers.get(memberName);
    if (initializer) {
      return resolvePropertyNamesFromClassExpression(initializer, context, sourceText, seen);
    }
    return [];
  }

  if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
    const className = expr.expression.text;
    const memberName = expr.name.text;
    const key = `${className}.${memberName}`;
    if (seen.has(key)) {
      return [];
    }
    seen.add(key);
    const classDecl = context.classDecls.get(className);
    if (!classDecl) {
      return [];
    }
    const initializer = findClassMemberInitializer(classDecl, memberName, true);
    if (!initializer) {
      return [];
    }
    return resolvePropertyNamesFromClassExpression(initializer, context, sourceText, seen);
  }

  if (ts.isIdentifier(expr)) {
    if (seen.has(expr.text)) {
      return [];
    }
    seen.add(expr.text);
    const decl = context.variableDecls.get(expr.text);
    if (!decl || !decl.initializer) {
      return [];
    }
    return resolvePropertyNamesFromClassExpression(decl.initializer, context, sourceText, seen);
  }

  return [];
}

// クラス宣言のメンバーからプロパティ一覧を抽出する
export function resolvePropertiesFromClassDeclaration(
  classDecl: ts.ClassDeclaration,
  sourceText: string,
  staticOnly = false
): DiscoveredProperty[] {
  return resolvePropertiesFromClassMembers(classDecl.members, sourceText, staticOnly);
}

// クラスメンバー配列からプロパティ一覧を抽出する
export function resolvePropertiesFromClassMembers(
  members: ts.NodeArray<ts.ClassElement>,
  sourceText: string,
  staticOnly = false
): DiscoveredProperty[] {
  const result: DiscoveredProperty[] = [];
  for (const member of members) {
    if (staticOnly && !hasStaticModifier(member)) {
      continue;
    }
    if (ts.isPropertyDeclaration(member) && member.name) {
      const keyName = getPropertyNameText(member.name);
      if (!keyName) {
        continue;
      }
      const defaultLabel = member.initializer
        ? extractNodePropertyDefaultLabel(member.initializer, sourceText)
        : undefined;
      const options = member.initializer
        ? extractNodePropertyOptions(member.initializer, sourceText)
        : {};
      result.push({ name: keyName, defaultLabel, ...options });
      continue;
    }
    if (ts.isMethodDeclaration(member) && member.name) {
      const keyName = getPropertyNameText(member.name);
      if (!keyName) {
        continue;
      }
      result.push({ name: keyName, defaultLabel: undefined });
    }
  }
  return uniqueByName(result);
}

// class 式からバッキングクラス宣言を解決する（privateメンバー検証用）
export function resolveSourceClassDeclaration(
  expr: ts.Expression,
  context: SymbolResolverContext,
  seen = new Set<string>()
): ts.ClassDeclaration | undefined {
  // new SomeClass()
  if (ts.isNewExpression(expr) && ts.isIdentifier(expr.expression)) {
    return context.classDecls.get(expr.expression.text);
  }

  // instantiate(SomeClass) / instantiateStatic(SomeClass) または SG.instantiate(SomeClass) / SG.instantiateStatic(SomeClass)
  if (ts.isCallExpression(expr)) {
    const callee = expr.expression;
    const isInstantiateCall =
      (ts.isPropertyAccessExpression(callee) && (callee.name.text === 'instantiate' || callee.name.text === 'instantiateStatic'))
      || (ts.isIdentifier(callee) && (callee.text === 'instantiate' || callee.text === 'instantiateStatic'));
    if (isInstantiateCall && expr.arguments.length >= 1) {
      const arg = expr.arguments[0];
      if (ts.isIdentifier(arg)) {
        return context.classDecls.get(arg.text);
      }
    }
    return undefined;
  }

  // 変数参照
  if (ts.isIdentifier(expr)) {
    if (seen.has(expr.text)) {
      return undefined;
    }
    seen.add(expr.text);
    const decl = context.variableDecls.get(expr.text);
    if (decl?.initializer) {
      return resolveSourceClassDeclaration(decl.initializer, context, seen);
    }
    return undefined;
  }

  // this.xxx
  if (ts.isPropertyAccessExpression(expr) && expr.expression.kind === ts.SyntaxKind.ThisKeyword) {
    const memberName = expr.name.text;
    const key = `this.${memberName}`;
    if (seen.has(key)) {
      return undefined;
    }
    seen.add(key);
    const initializer = context.thisMemberInitializers.get(memberName);
    if (initializer) {
      return resolveSourceClassDeclaration(initializer, context, seen);
    }
    return undefined;
  }

  // ClassName.memberName
  if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
    const className = expr.expression.text;
    const memberName = expr.name.text;
    const key = `${className}.${memberName}`;
    if (seen.has(key)) {
      return undefined;
    }
    seen.add(key);
    const classDecl = context.classDecls.get(className);
    if (!classDecl) {
      return undefined;
    }
    const initializer = findClassMemberInitializer(classDecl, memberName, true);
    if (initializer) {
      return resolveSourceClassDeclaration(initializer, context, seen);
    }
    return undefined;
  }

  return undefined;
}

// クラス宣言の private または protected メンバー名のセットを返す
export function getPrivateOrProtectedMemberNames(classDecl: ts.ClassDeclaration): Set<string> {
  const names = new Set<string>();
  for (const member of classDecl.members) {
    if (!member.name) {
      continue;
    }
    const keyName = getPropertyNameText(member.name as ts.PropertyName);
    if (!keyName) {
      continue;
    }
    const modifiers = 'modifiers' in member
      ? (member.modifiers as ts.NodeArray<ts.ModifierLike> | undefined)
      : undefined;
    if (!modifiers) {
      continue;
    }
    const isPrivateOrProtected = modifiers.some(
      (m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword
    );
    if (isPrivateOrProtected) {
      names.add(keyName);
    }
  }
  return names;
}

// インターフェース宣言のメンバーからプロパティ一覧を抽出する
export function resolvePropertiesFromInterfaceDeclaration(
  interfaceDecl: ts.InterfaceDeclaration
): DiscoveredProperty[] {
  const result: DiscoveredProperty[] = [];
  for (const member of interfaceDecl.members) {
    if (ts.isPropertySignature(member) && member.name) {
      const keyName = getPropertyNameText(member.name);
      if (!keyName) {
        continue;
      }
      result.push({ name: keyName, defaultLabel: undefined });
      continue;
    }
    if (ts.isMethodSignature(member) && member.name) {
      const keyName = getPropertyNameText(member.name);
      if (!keyName) {
        continue;
      }
      result.push({ name: keyName, defaultLabel: undefined });
    }
  }
  return uniqueByName(result);
}

// `instantiateFunction(...)` 呼び出し判定
export function isInstantiateFunctionCall(expr: ts.Expression): boolean {
  if (!ts.isCallExpression(expr)) return false;
  const callee = expr.expression;
  return (
    (ts.isPropertyAccessExpression(callee) && callee.name.text === 'instantiateFunction') ||
    (ts.isIdentifier(callee) && callee.text === 'instantiateFunction')
  );
}

// `instantiateVariable(...)` 呼び出し判定
export function isInstantiateVariableCall(expr: ts.Expression): boolean {
  if (!ts.isCallExpression(expr)) return false;
  const callee = expr.expression;
  return (
    (ts.isPropertyAccessExpression(callee) && callee.name.text === 'instantiateVariable') ||
    (ts.isIdentifier(callee) && callee.text === 'instantiateVariable')
  );
}

export type FunctionLikeDeclaration =
  | ts.FunctionDeclaration
  | ts.ArrowFunction
  | ts.FunctionExpression
  | ts.MethodDeclaration;

// 式からバッキング関数宣言（FunctionDeclaration / ArrowFunction / FunctionExpression / MethodDeclaration）を解決する
export function resolveSourceFunctionDeclaration(
  expr: ts.Expression,
  context: SymbolResolverContext,
  seen = new Set<string>()
): FunctionLikeDeclaration | undefined {
  if (isInstantiateFunctionCall(expr)) {
    const call = expr as ts.CallExpression;
    if (call.arguments.length >= 1) {
      const arg = call.arguments[0];
      return resolveSourceFunctionDeclaration(arg, context, seen);
    }
    return undefined;
  }

  if (ts.isIdentifier(expr)) {
    if (seen.has(expr.text)) return undefined;
    seen.add(expr.text);
    const fnDecl = context.functionDecls?.get(expr.text);
    if (fnDecl) return fnDecl;

    const varDecl = context.variableDecls?.get(expr.text);
    if (varDecl?.initializer) {
      if (ts.isArrowFunction(varDecl.initializer) || ts.isFunctionExpression(varDecl.initializer)) {
        return varDecl.initializer;
      }
      return resolveSourceFunctionDeclaration(varDecl.initializer, context, seen);
    }
    return undefined;
  }

  // ClassName.methodName などの static メソッド解決
  if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
    const className = expr.expression.text;
    const memberName = expr.name.text;
    const key = `${className}.${memberName}`;
    if (seen.has(key)) return undefined;
    seen.add(key);

    const classDecl = context.classDecls.get(className);
    if (classDecl) {
      for (const member of classDecl.members) {
        if (!member.name) continue;
        const nameText = getPropertyNameText(member.name as ts.PropertyName);
        if (nameText !== memberName) continue;

        // static メソッド宣言
        if (ts.isMethodDeclaration(member)) {
          return member;
        }

        // static プロパティに代入された関数（アロー関数など）
        if (ts.isPropertyDeclaration(member) && member.initializer) {
          return resolveSourceFunctionDeclaration(member.initializer, context, seen);
        }
      }
    }
    return undefined;
  }

  if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
    return expr;
  }

  return undefined;
}

// 関数宣言から引数名のセットを取得する
export function getFunctionParameterNames(fnDecl: FunctionLikeDeclaration): Set<string> {
  const names = new Set<string>();
  for (const param of fnDecl.parameters) {
    if (ts.isIdentifier(param.name)) {
      names.add(param.name.text);
    }
  }
  return names;
}
