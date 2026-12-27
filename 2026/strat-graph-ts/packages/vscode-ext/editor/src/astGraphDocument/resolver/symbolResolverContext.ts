import * as ts from 'typescript';
import { SymbolResolverContext } from '../shared/internalTypes';
import { getPropertyNameText } from '../shared/astPredicates';
import { collectImportedDeclarations } from './importResolver';

// ファイル内の変数・クラス・インターフェース・関数宣言を収集し、解決コンテキストを構築する
export function buildSymbolResolverContext(sourceFile: ts.SourceFile, sourceText: string, filePath?: string): SymbolResolverContext {
  const variableDecls = new Map<string, ts.VariableDeclaration>();
  const classDecls = new Map<string, ts.ClassDeclaration>();
  const interfaceDecls = new Map<string, ts.InterfaceDeclaration>();
  const functionDecls = new Map<string, ts.FunctionDeclaration>();
  const sourceTextByDecl = new Map<ts.Declaration, string>();

  // まずトップレベルのステートメントから宣言を優先して収集（ローカル変数による上書きを防止）
  for (const statement of sourceFile.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          variableDecls.set(decl.name.text, decl);
          sourceTextByDecl.set(decl, sourceText);
        }
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      functionDecls.set(statement.name.text, statement);
      sourceTextByDecl.set(statement, sourceText);
    } else if (ts.isClassDeclaration(statement) && statement.name) {
      classDecls.set(statement.name.text, statement);
      sourceTextByDecl.set(statement, sourceText);
    } else if (ts.isInterfaceDeclaration(statement) && statement.name) {
      interfaceDecls.set(statement.name.text, statement);
      sourceTextByDecl.set(statement, sourceText);
    }
  }

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (!variableDecls.has(node.name.text)) {
        variableDecls.set(node.name.text, node);
      }
    }
    if (ts.isClassDeclaration(node) && node.name) {
      if (!classDecls.has(node.name.text)) {
        classDecls.set(node.name.text, node);
        sourceTextByDecl.set(node, sourceText);
      }
    }
    if (ts.isInterfaceDeclaration(node) && node.name) {
      if (!interfaceDecls.has(node.name.text)) {
        interfaceDecls.set(node.name.text, node);
        sourceTextByDecl.set(node, sourceText);
      }
    }
    if (ts.isFunctionDeclaration(node) && node.name) {
      if (!functionDecls.has(node.name.text)) {
        functionDecls.set(node.name.text, node);
        sourceTextByDecl.set(node, sourceText);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  if (filePath) {
    collectImportedDeclarations(sourceFile, filePath, classDecls, interfaceDecls, sourceTextByDecl, functionDecls, variableDecls);
  }

  return { variableDecls, classDecls, interfaceDecls, functionDecls, thisMemberInitializers: new Map(), sourceTextByDecl };
}

// クラスメンバーの初期化子を `this.xxx` 解決用に収集し、拡張コンテキストを構築する
export function buildClassResolverContext(
  baseContext: SymbolResolverContext,
  classDecl: ts.ClassDeclaration
): SymbolResolverContext {
  const thisMemberInitializers = new Map<string, ts.Expression>();
  for (const member of classDecl.members) {
    if (ts.isPropertyDeclaration(member) && member.name && member.initializer) {
      const name = getPropertyNameText(member.name);
      if (name) {
        thisMemberInitializers.set(name, member.initializer);
      }
    }
  }
  return {
    variableDecls: baseContext.variableDecls,
    classDecls: baseContext.classDecls,
    interfaceDecls: baseContext.interfaceDecls,
    functionDecls: baseContext.functionDecls,
    thisMemberInitializers,
    sourceTextByDecl: baseContext.sourceTextByDecl,
  };
}
