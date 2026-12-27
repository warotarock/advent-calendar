import * as ts from 'typescript';
import * as path from 'path';
import * as fs from 'fs';

// 相対 import 先のクラス・インターフェース・関数・変数宣言を読み込んで収集する
export function collectImportedDeclarations(
  sourceFile: ts.SourceFile,
  filePath: string,
  classDecls: Map<string, ts.ClassDeclaration>,
  interfaceDecls: Map<string, ts.InterfaceDeclaration>,
  sourceTextByDecl: Map<ts.Declaration, string>,
  functionDecls?: Map<string, ts.FunctionDeclaration>,
  variableDecls?: Map<string, ts.VariableDeclaration>
): void {
  const dir = path.dirname(filePath);

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.moduleSpecifier) {
      continue;
    }
    if (!ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }

    const specifier = statement.moduleSpecifier.text;

    // Only resolve relative imports
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
      continue;
    }

    const importedNames = getImportedNames(statement);
    if (importedNames.size === 0) {
      continue;
    }

    const resolvedPath = resolveImportFilePath(dir, specifier);
    if (!resolvedPath) {
      continue;
    }

    let importedText: string;
    try {
      importedText = fs.readFileSync(resolvedPath, 'utf-8');
    } catch {
      continue;
    }

    const importedSourceFile = ts.createSourceFile(
      resolvedPath, importedText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS
    );

    const visitImported = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node) && node.name && importedNames.has(node.name.text)) {
        if (!classDecls.has(node.name.text)) {
          classDecls.set(node.name.text, node);
          sourceTextByDecl.set(node, importedText);
        }
      }
      if (ts.isInterfaceDeclaration(node) && node.name && importedNames.has(node.name.text)) {
        if (!interfaceDecls.has(node.name.text)) {
          interfaceDecls.set(node.name.text, node);
          sourceTextByDecl.set(node, importedText);
        }
      }
      if (functionDecls && ts.isFunctionDeclaration(node) && node.name && importedNames.has(node.name.text)) {
        if (!functionDecls.has(node.name.text)) {
          functionDecls.set(node.name.text, node);
          sourceTextByDecl.set(node, importedText);
        }
      }
      if (variableDecls && ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && importedNames.has(node.name.text)) {
        if (!variableDecls.has(node.name.text)) {
          variableDecls.set(node.name.text, node);
          sourceTextByDecl.set(node, importedText);
        }
      }
      ts.forEachChild(node, visitImported);
    };

    visitImported(importedSourceFile);
  }
}

// import 文から名前付きインポートの識別子一覧を取得する
export function getImportedNames(importDecl: ts.ImportDeclaration): Set<string> {
  const names = new Set<string>();
  const clause = importDecl.importClause;
  if (!clause) {
    return names;
  }

  if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
    for (const element of clause.namedBindings.elements) {
      names.add(element.name.text);
    }
  }

  if (clause.name) {
    names.add(clause.name.text);
  }

  return names;
}

// 相対 import の specifier を .ts/.tsx ファイルパスに解決する
export function resolveImportFilePath(dir: string, specifier: string): string | undefined {
  const base = path.resolve(dir, specifier);
  const candidates = [
    base + '.ts',
    base + '.tsx',
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // file doesn't exist, try next
    }
  }
  return undefined;
}
