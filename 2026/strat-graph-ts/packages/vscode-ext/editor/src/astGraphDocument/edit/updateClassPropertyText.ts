import * as ts from 'typescript';
import { getPropertyNameText, findClassMemberInitializer, findEnclosingClassDeclaration } from '../shared/astPredicates';
import { getLineIndent, escapeForQuote, toObjectPropertyKey, escapeRegExp } from '../shared/textUtils';
import { buildSymbolResolverContext } from '../resolver/symbolResolverContext';

// オブジェクトリテラルに NodeProperty を挿入する
export function insertPropertyIntoObjectLiteral(
  text: string,
  objectRange: { start: number; end: number },
  propertyName: string,
  defaultLabel: string,
  description?: string,
  width?: number,
  height?: number
): string {
  const content = text.slice(objectRange.start + 1, objectRange.end - 1).trim();
  const hasProperties = content.length > 0;
  const indent = getLineIndent(text, objectRange.end);
  const nameKey = toObjectPropertyKey(propertyName);
  const propText = `\n${indent}  ${nameKey}: new SG.NodeProperty<string>("${escapeForQuote(defaultLabel || propertyName, '"')}", { description: ${JSON.stringify(description ?? '')}, width: ${width ?? 160}, height: ${height ?? 24} })${hasProperties ? ',' : ''}`;
  return text.slice(0, objectRange.end - 1) + propText + text.slice(objectRange.end - 1);
}

// クラス宣言内のプロパティ初期化子を書き換える
export function updatePropertyInClassDeclaration(
  text: string,
  classDecl: ts.ClassDeclaration,
  propertyName: string,
  defaultLabel: string,
  description?: string,
  width?: number,
  height?: number
): string | undefined {
  for (const member of classDecl.members) {
    if (!ts.isPropertyDeclaration(member) || !member.name || !member.initializer) {
      continue;
    }
    const keyName = getPropertyNameText(member.name);
    if (keyName !== propertyName) {
      continue;
    }
    const initStart = member.initializer.getStart();
    const initEnd = member.initializer.getEnd();
    const newInit = `new SG.NodeProperty<string>("${escapeForQuote(defaultLabel || propertyName, '"')}", { description: ${JSON.stringify(description ?? '')}, width: ${width ?? 160}, height: ${height ?? 24} })`;
    return text.slice(0, initStart) + newInit + text.slice(initEnd);
  }
  return undefined;
}

// オブジェクトリテラル内のプロパティ値を書き換える
export function updatePropertyInObjectLiteral(
  text: string,
  classExpr: ts.ObjectLiteralExpression,
  propertyName: string,
  defaultLabel: string,
  description?: string,
  width?: number,
  height?: number
): string | undefined {
  for (const prop of classExpr.properties) {
    if (!ts.isPropertyAssignment(prop)) {
      continue;
    }
    const keyName = getPropertyNameText(prop.name);
    if (keyName !== propertyName) {
      continue;
    }
    const initStart = prop.initializer.getStart();
    const initEnd = prop.initializer.getEnd();
    const newInit = `new SG.NodeProperty<string>("${escapeForQuote(defaultLabel || propertyName, '"')}", { description: ${JSON.stringify(description ?? '')}, width: ${width ?? 160}, height: ${height ?? 24} })`;
    return text.slice(0, initStart) + newInit + text.slice(initEnd);
  }
  return undefined;
}

// class 式の種別（オブジェクト/new/変数/this.xxx）を再帰的に辿ってプロパティを書き換える
export function updateNodePropertyInClassExpression(
  text: string,
  expr: ts.Expression,
  propertyName: string,
  defaultLabel: string,
  description: string | undefined,
  width: number | undefined,
  height: number | undefined,
  sourceFile: ts.SourceFile,
  filePath?: string
): string | undefined {
  const context = buildSymbolResolverContext(sourceFile, text, filePath);

  if (ts.isObjectLiteralExpression(expr)) {
    const updated = updatePropertyInObjectLiteral(text, expr, propertyName, defaultLabel, description, width, height);
    if (updated !== undefined) {
      return updated;
    }
  }

  if (ts.isNewExpression(expr) && ts.isIdentifier(expr.expression)) {
    const classDecl = context.classDecls.get(expr.expression.text);
    if (classDecl) {
      return updatePropertyInClassDeclaration(text, classDecl, propertyName, defaultLabel, description, width, height);
    }
  }

  if (
    ts.isNewExpression(expr)
    && ts.isPropertyAccessExpression(expr.expression)
    && ts.isIdentifier(expr.expression.expression)
  ) {
    const classDecl = context.classDecls.get(expr.expression.expression.text);
    if (classDecl) {
      const initializer = findClassMemberInitializer(classDecl, expr.expression.name.text, true);
      if (initializer) {
        return updateNodePropertyInClassExpression(
          text,
          initializer,
          propertyName,
          defaultLabel,
          description,
          width,
          height,
          sourceFile,
          filePath
        );
      }
    }
  }

  if (ts.isIdentifier(expr)) {
    const variableDecl = context.variableDecls.get(expr.text);
    if (variableDecl && variableDecl.initializer) {
      return updateNodePropertyInClassExpression(
        text,
        variableDecl.initializer,
        propertyName,
        defaultLabel,
        description,
        width,
        height,
        sourceFile,
        filePath
      );
    }
  }

  if (ts.isPropertyAccessExpression(expr) && expr.expression.kind === ts.SyntaxKind.ThisKeyword) {
    const classDecl = findEnclosingClassDeclaration(expr);
    if (classDecl) {
      const memberName = expr.name.text;
      for (const member of classDecl.members) {
        if (!ts.isPropertyDeclaration(member) || !member.name || !member.initializer) {
          continue;
        }
        const keyName = getPropertyNameText(member.name);
        if (keyName !== memberName) {
          continue;
        }
        const initializer = member.initializer;
        if (ts.isObjectLiteralExpression(initializer)) {
          return updatePropertyInObjectLiteral(text, initializer, propertyName, defaultLabel, description, width, height);
        }
        return updateNodePropertyInClassExpression(
          text,
          initializer,
          propertyName,
          defaultLabel,
          description,
          width,
          height,
          sourceFile,
          filePath
        );
      }
    }
  }

  if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
    const classDecl = context.classDecls.get(expr.expression.text);
    if (classDecl) {
      const initializer = findClassMemberInitializer(classDecl, expr.name.text, true);
      if (initializer) {
        return updateNodePropertyInClassExpression(
          text,
          initializer,
          propertyName,
          defaultLabel,
          description,
          width,
          height,
          sourceFile,
          filePath
        );
      }
    }
  }

  return undefined;
}

// オブジェクトリテラルからプロパティを正規表現で除去する
export function removePropertyFromObjectLiteral(text: string, start: number, end: number, propertyName: string): string {
  const segment = text.slice(start, end);
  const pattern = new RegExp(`\\s*${escapeRegExp(propertyName)}\\s*:\\s*[^,}]+\\s*,?`);
  const replaced = segment.replace(pattern, '');
  if (replaced === segment) {
    return text;
  }
  return text.slice(0, start) + replaced + text.slice(end);
}
