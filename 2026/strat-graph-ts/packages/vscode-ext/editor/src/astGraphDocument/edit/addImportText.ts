import { escapeRegExp } from '../shared/textUtils';
import * as ts from 'typescript';

// import 文を追加する（重複チェック付き）
export function addImportText(text: string, symbol: string, modulePath: string): string {
  const importPattern = new RegExp(`import\\s+\\{[^}]*\\b${escapeRegExp(symbol)}\\b[^}]*\\}\\s+from\\s+["']${escapeRegExp(modulePath)}["']`);
  if (importPattern.test(text)) {
    return text;
  }

  const sourceFile = ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let insertPos = 0;
  let lastImportEnd = -1;
  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      lastImportEnd = statement.getEnd();
    }
  }
  if (lastImportEnd >= 0) {
    insertPos = lastImportEnd;
  }

  const importStatement = `${lastImportEnd >= 0 ? '\n' : ''}import { ${symbol} } from "${modulePath}";\n`;
  return text.slice(0, insertPos) + importStatement + text.slice(insertPos);
}
