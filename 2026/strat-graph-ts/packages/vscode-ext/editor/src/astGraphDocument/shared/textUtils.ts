import * as ts from 'typescript';
import { DiscoveredProperty, StringLiteralInfo } from './internalTypes';

// 指定位置の行のインデント文字列を取得する
export function getLineIndent(text: string, pos: number): string {
  const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1));
  const start = lineStart >= 0 ? lineStart + 1 : 0;
  const line = text.slice(start, pos);
  const indentMatch = /^\s*/.exec(line);
  return indentMatch ? indentMatch[0] : '';
}

// クォート種別に応じたエスケープ処理を行う
export function escapeForQuote(value: string, quote: string): string {
  const escapedBackslash = value.replace(/\\/g, '\\\\');
  if (quote === '"') {
    return escapedBackslash.replace(/"/g, '\\"');
  }
  if (quote === '\'') {
    return escapedBackslash.replace(/'/g, "\\'");
  }
  return escapedBackslash.replace(/`/g, '\\`');
}

// 正規表現メタ文字をエスケープする
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// プロパティ名を有効なオブジェクトキー文字列に変換する
export function toObjectPropertyKey(name: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : `"${name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

// 指定位置の前に末尾カンマがあるかを判定する
export function hasTrailingComma(text: string, pos: number): boolean {
  let i = pos - 1;
  while (i >= 0 && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) {
    i--;
  }
  return i >= 0 && text[i] === ',';
}

// ラベルが空の場合はプロパティ名をフォールバックとして返す
export function parsedLabelOrDefault(propertyName: string, label: string | undefined): string {
  return label && label.length > 0 ? label : propertyName;
}

// プロパティ一覧を名前で重複排除する
export function uniqueByName(items: DiscoveredProperty[]): DiscoveredProperty[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.name)) {
      return false;
    }
    seen.add(item.name);
    return true;
  });
}

// 配列リテラル式から文字列リテラルの値一覧を抽出する
export function parseStringArrayLiteral(expr: ts.ArrayLiteralExpression): string[] {
  const result: string[] = [];
  for (const element of expr.elements) {
    if (ts.isStringLiteral(element)) {
      result.push(element.text);
    }
  }
  return result;
}

// 文字列リテラル / テンプレートリテラルからラベル情報（値＋ソース範囲）を抽出する
export function getLabelInfoFromArgument(
  sourceFile: ts.SourceFile | undefined,
  sourceText: string,
  arg: ts.Expression
): StringLiteralInfo | undefined {
  if (ts.isStringLiteral(arg)) {
    const start = sourceFile ? arg.getStart(sourceFile) : arg.getStart();
    const end = arg.getEnd();
    const quote = sourceText[start];
    if (quote !== '\'' && quote !== '"') {
      return undefined;
    }
    return {
      start,
      end,
      quote,
      value: arg.text,
    };
  }

  if (ts.isNoSubstitutionTemplateLiteral(arg)) {
    const start = sourceFile ? arg.getStart(sourceFile) : arg.getStart();
    const end = arg.getEnd();
    return {
      start,
      end,
      quote: '`',
      value: arg.text,
    };
  }

  return undefined;
}
