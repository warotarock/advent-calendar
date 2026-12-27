import * as ts from 'typescript';
import { LinkEndpoint } from '../shared/internalTypes';
import { NODE_LINK_PORT_NAME } from '../shared/constants';
import {
  isGraphNodeCall,
  isContextNodeCall,
  isSgNodeCall,
  isSgLinkCall,
  collectContextParamNames,
} from '../shared/astPredicates';
import { getLineIndent, escapeRegExp } from '../shared/textUtils';
import { parseLinkObjectArgument } from '../parse/parseLink';

// リンク端点のコード文字列を生成する
function linkEndpointExpression(nodeName: string, propertyName: string, accessor?: string): string {
  if (propertyName === NODE_LINK_PORT_NAME) return `${nodeName}`;
  const acc = accessor === 'privates' ? 'privates' : accessor === 'params' ? 'params' : 'properties';
  return `${nodeName}.${acc}.${propertyName}`;
}

// ノード変数定義ステートメントの最後の終了位置とインデントを探す
function findLastNodeVariableStatementEnd(
  sourceFile: ts.SourceFile,
  text: string,
  contextParamNames: Set<string>
): { end: number; indent: string } | undefined {
  let lastEnd: number | undefined;
  let lastIndent = '';

  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      (isGraphNodeCall(node.initializer) || isContextNodeCall(node.initializer, contextParamNames) || isSgNodeCall(node.initializer))
    ) {
      const declList = node.parent;
      if (declList && ts.isVariableDeclarationList(declList)) {
        const stmt = declList.parent;
        if (stmt && ts.isVariableStatement(stmt)) {
          const end = stmt.getEnd();
          if (lastEnd === undefined || end > lastEnd) {
            lastEnd = end;
            lastIndent = getLineIndent(text, stmt.getStart(sourceFile));
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return lastEnd !== undefined ? { end: lastEnd, indent: lastIndent } : undefined;
}

// `<contextParam>.link({...})` コードをソースに追記する
export function addLinkText(
  text: string,
  fromNode: string,
  fromProperty: string,
  toNode: string,
  toProperty: string,
  fromAccessor?: string,
  toAccessor?: string
): string {
  const sourceFile = ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const contextParamNames = collectContextParamNames(sourceFile);
  const linkPrefix = contextParamNames.size > 0 ? [...contextParamNames][0] : 'SG';
  const linkCode = `${linkPrefix}.link({ from: ${linkEndpointExpression(fromNode, fromProperty, fromAccessor)}, to: ${linkEndpointExpression(toNode, toProperty, toAccessor)} });`;
  // 既存のリンク定義がある場合は、その最後に挿入する
  const linkPattern = contextParamNames.size > 0
    ? new RegExp(`(?:SG|${[...contextParamNames].map(escapeRegExp).join('|')})\\.link\\s*\\(.*?\\);`, 'gs')
    : /SG\.link\s*\(.*?\);/gs;
  const lastLinkMatch = [...text.matchAll(linkPattern)].pop();
  if (lastLinkMatch) {
    const insertPos = lastLinkMatch.index! + lastLinkMatch[0].length;
    const indent = getLineIndent(text, lastLinkMatch.index!);
    return text.slice(0, insertPos) + '\n' + indent + linkCode + text.slice(insertPos);
  }
  // 既存のリンクがない場合は、最後のノード変数定義の後に挿入する
  const lastNodeInfo = findLastNodeVariableStatementEnd(sourceFile, text, contextParamNames);
  if (lastNodeInfo) {
    return text.slice(0, lastNodeInfo.end) + '\n' + lastNodeInfo.indent + linkCode + text.slice(lastNodeInfo.end);
  }
  // ノード定義もリンク定義もない場合は、ファイルの最後に追加する
  return text + '\n' + linkCode + '\n';
}

// 対象の `SG.link({...})` 文をソースから除去する
export function removeLinkText(
  text: string,
  fromNode: string,
  fromProperty: string,
  toNode: string,
  toProperty: string
): string {
  const sourceFile = ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const contextParamNames = collectContextParamNames(sourceFile);
  const matches = [] as Array<{ start: number; end: number }>;

  const target = { fromNode, fromProperty, toNode, toProperty };
  const isSameEndpoint = (endpoint: LinkEndpoint | undefined, expectedNode: string, expectedProperty: string): boolean => {
    if (!endpoint) return false;
    return endpoint.nodeId === expectedNode && endpoint.propertyName === expectedProperty;
  };

  function checkLinkCall(callExpression: ts.CallExpression): boolean {
    if (!isSgLinkCall(callExpression, contextParamNames)) return false;
    if (callExpression.arguments.length < 1) return false;
    const arg = callExpression.arguments[0];
    const parsed = parseLinkObjectArgument(arg);
    if (!parsed) return false;
    return (
      isSameEndpoint(parsed.from, target.fromNode, target.fromProperty) &&
      isSameEndpoint(parsed.to, target.toNode, target.toProperty)
    );
  }

  const checkNode = (node: ts.Node): void => {
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      if (checkLinkCall(node.expression)) {
        matches.push({ start: node.getStart(sourceFile), end: node.getEnd() });
        return; // stop at first found node
      }
    } else if (ts.isCallExpression(node) && checkLinkCall(node)) {
      let start = node.getStart(sourceFile);
      let end = node.getEnd();
      if (ts.isExpressionStatement(node.parent)) {
        start = node.parent.getStart(sourceFile);
        end = node.parent.getEnd();
      }
      matches.push({ start, end });
      return;
    }
    ts.forEachChild(node, checkNode);
  };

  checkNode(sourceFile);

  if (matches.length === 0) {
    return text;
  }

  const match = matches[0];
  const before = text.slice(0, match.start).replace(/[ \t]*$/, '');
  const after = text.slice(match.end).replace(/^[ \t]*(?:\r?\n|$)/, '');
  return `${before}${after}`;
}

// 対象のリンクを削除して新しいリンクを追加する（端点の繋ぎ変え）
export function reconnectLinkText(
  text: string,
  oldFromNode: string,
  oldFromProperty: string,
  oldToNode: string,
  oldToProperty: string,
  newFromNode: string,
  newFromProperty: string,
  newToNode: string,
  newToProperty: string,
  newFromAccessor?: string,
  newToAccessor?: string
): string {
  const sourceFile = ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const contextParamNames = collectContextParamNames(sourceFile);
  const isSameEndpoint = (endpoint: LinkEndpoint | undefined, expectedNode: string, expectedProperty: string): boolean => {
    if (!endpoint) return false;
    return endpoint.nodeId === expectedNode && endpoint.propertyName === expectedProperty;
  };

  let targetLink: ReturnType<typeof parseLinkObjectArgument> | undefined;
  const findTargetLink = (node: ts.Node): void => {
    if (targetLink) return;
    if (ts.isCallExpression(node) && isSgLinkCall(node, contextParamNames) && node.arguments.length >= 1) {
      const parsed = parseLinkObjectArgument(node.arguments[0], sourceFile);
      if (
        parsed
        && isSameEndpoint(parsed.from, oldFromNode, oldFromProperty)
        && isSameEndpoint(parsed.to, oldToNode, oldToProperty)
      ) {
        targetLink = parsed;
        return;
      }
    }
    ts.forEachChild(node, findTargetLink);
  };

  findTargetLink(sourceFile);
  if (!targetLink) {
    return text;
  }

  const replacements: Array<{ range: { start: number; end: number }; value: string }> = [];
  const nextFromExpr = linkEndpointExpression(newFromNode, newFromProperty, newFromAccessor);
  const nextToExpr = linkEndpointExpression(newToNode, newToProperty, newToAccessor);

  if (targetLink.fromRange) {
    replacements.push({ range: targetLink.fromRange, value: nextFromExpr });
  }
  if (targetLink.toRange) {
    replacements.push({ range: targetLink.toRange, value: nextToExpr });
  }
  if (replacements.length === 0) {
    return text;
  }

  return replacements
    .sort((a, b) => b.range.start - a.range.start)
    .reduce((acc, replacement) => (
      acc.slice(0, replacement.range.start)
      + replacement.value
      + acc.slice(replacement.range.end)
    ), text);
}
