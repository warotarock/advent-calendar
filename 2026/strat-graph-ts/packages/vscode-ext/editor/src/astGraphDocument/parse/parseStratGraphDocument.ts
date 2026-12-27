import * as ts from 'typescript';
import { EditorError, EditorGroup, EditorLink, ParseResult, ParsedNode, PortDirection } from '../../graphEditorTypes';
import { NODE_LINK_PORT_NAME } from '../shared/constants';
import {
  isGraphNodeCall,
  isSgNodeCall,
  isContextNodeCall,
  isGraphGroupCall,
  isSgGroupCall,
  isContextGroupCall,
  isSgLinkCall,
  isGraphClassDeclaration,
  collectContextParamNames,
} from '../shared/astPredicates';
import { buildSymbolResolverContext, buildClassResolverContext } from '../resolver/symbolResolverContext';
import { parseGraphNodeCall } from './parseGraphNodeCall';
import { parseGroupCall } from './parseGroup';
import { parseLinkObjectArgument } from './parseLink';

// ノードのプロパティを追加、またはリンク方向に応じて inout に更新する
function upsertProperty(node: ParsedNode, name: string, direction: PortDirection): void {
  const existing = node.properties.find((p) => p.name === name);
  if (!existing) {
    node.properties.push({ name, label: name, direction });
    return;
  }
  if (existing.direction !== direction) {
    existing.direction = 'inout';
  }
}

// メインエントリ: TS ソーステキストを解析してグラフ構造を返す
export function parseStratGraphDocument(text: string, filePath?: string): ParseResult {
  const sourceFile = ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

  const nodesById = new Map<string, ParsedNode>();
  const errors: EditorError[] = [];
  let autoX = 80;
  let autoY = 80;

  // TypeScript 構文エラーを収集
  const parseDiagnostics = (sourceFile as ts.SourceFile & { parseDiagnostics?: ts.DiagnosticWithLocation[] }).parseDiagnostics;
  if (Array.isArray(parseDiagnostics)) {
    for (const diag of parseDiagnostics) {
      const msg = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
      if (diag.start !== undefined) {
        const lc = sourceFile.getLineAndCharacterOfPosition(diag.start);
        errors.push({
          message: `構文エラー: ${msg}`,
          line: lc.line + 1,
          column: lc.character + 1,
        });
      } else {
        errors.push({ message: `構文エラー: ${msg}` });
      }
    }
  }

  const sourceText = sourceFile.getFullText();
  const resolverContext = buildSymbolResolverContext(sourceFile, sourceText, filePath);
  const contextParamNames = collectContextParamNames(sourceFile);

  const visitNodeDeclarations = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isCallExpression(node.initializer)) {
      if (isGraphNodeCall(node.initializer) || isSgNodeCall(node.initializer)) {
        const id = node.name.text;
        const parsedNode = parseGraphNodeCall(sourceFile, sourceText, id, node.initializer, autoX, autoY, resolverContext);
        nodesById.set(id, parsedNode.node);
        errors.push(...parsedNode.errors);
        autoX = parsedNode.nextAutoX;
        autoY = parsedNode.nextAutoY;
      }
    }

    ts.forEachChild(node, visitNodeDeclarations);
  };

  visitNodeDeclarations(sourceFile);

  // Also parse class-based graphs (classes extending SGGraph)
  const visitClassGraphs = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) && isGraphClassDeclaration(node)) {
      // Collect class member initializers for this.XXX resolution
      const classResolverContext = buildClassResolverContext(resolverContext, node);

      const initMethod = node.members.find((m) => ts.isMethodDeclaration(m) && m.name && ts.isIdentifier(m.name) && m.name.text === 'initialize') as ts.MethodDeclaration | undefined;
      if (initMethod && initMethod.body) {
        const parseClassNodeCalls = (methodNode: ts.Node): void => {
          if (ts.isVariableDeclaration(methodNode) && ts.isIdentifier(methodNode.name) && methodNode.initializer && ts.isCallExpression(methodNode.initializer)) {
            if (isContextNodeCall(methodNode.initializer, contextParamNames)) {
              const id = methodNode.name.text;
              if (!nodesById.has(id)) {
                const parsedNode = parseGraphNodeCall(sourceFile, sourceText, id, methodNode.initializer, autoX, autoY, classResolverContext);
                nodesById.set(id, parsedNode.node);
                errors.push(...parsedNode.errors);
                autoX = parsedNode.nextAutoX;
                autoY = parsedNode.nextAutoY;
              }
            }
          }
          ts.forEachChild(methodNode, parseClassNodeCalls);
        };
        parseClassNodeCalls(initMethod.body);
      }
    }
    ts.forEachChild(node, visitClassGraphs);
  };

  visitClassGraphs(sourceFile);

  const links: EditorLink[] = [];
  const groups: EditorGroup[] = [];

  // Top-level groups
  const visitGroups = (node: ts.Node): void => {
    let callExpr: ts.CallExpression | undefined;
    let id: string | undefined;

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isCallExpression(node.initializer)) {
      id = node.name.text;
      callExpr = node.initializer;
    } else if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      callExpr = node.expression;
    }

    if (callExpr && (isGraphGroupCall(callExpr) || isSgGroupCall(callExpr))) {
      const parsedGroup = parseGroupCall(sourceFile, sourceText, callExpr, id);
      if (parsedGroup) {
        groups.push(parsedGroup);
      }
    }

    ts.forEachChild(node, visitGroups);
  };

  visitGroups(sourceFile);

  // Class-based groups (inside initialize method)
  const visitClassGroups = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) && isGraphClassDeclaration(node)) {
      const initMethod = node.members.find((m) => ts.isMethodDeclaration(m) && m.name && ts.isIdentifier(m.name) && m.name.text === 'initialize') as ts.MethodDeclaration | undefined;
      if (initMethod && initMethod.body) {
        const parseClassGroupCalls = (methodNode: ts.Node): void => {
          let callExpr: ts.CallExpression | undefined;
          let id: string | undefined;

          if (ts.isVariableDeclaration(methodNode) && ts.isIdentifier(methodNode.name) && methodNode.initializer && ts.isCallExpression(methodNode.initializer)) {
            id = methodNode.name.text;
            callExpr = methodNode.initializer;
          } else if (ts.isExpressionStatement(methodNode) && ts.isCallExpression(methodNode.expression)) {
            callExpr = methodNode.expression;
          }

          if (callExpr && isContextGroupCall(callExpr, contextParamNames)) {
            const parsedGroup = parseGroupCall(sourceFile, sourceText, callExpr, id);
            if (parsedGroup) {
              groups.push(parsedGroup);
            }
          }
          ts.forEachChild(methodNode, parseClassGroupCalls);
        };
        parseClassGroupCalls(initMethod.body);
      }
    }
    ts.forEachChild(node, visitClassGroups);
  };

  visitClassGroups(sourceFile);

  const visitLinks = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isSgLinkCall(node, contextParamNames) && node.arguments.length >= 1) {
      const linkArgs = parseLinkObjectArgument(node.arguments[0], sourceFile);
      if (!linkArgs) {
        const lc = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        errors.push({
          message: 'リンク定義の引数 (from / to) を解析できませんでした。',
          line: lc.line + 1,
          column: lc.character + 1,
        });
        ts.forEachChild(node, visitLinks);
        return;
      }
      const { from, to, fromSide, toSide, fromCap, toCap, lineStyle, fromRange, toRange } = linkArgs;

      if (!nodesById.has(from.nodeId)) {
        const pos = fromRange?.start ?? node.getStart(sourceFile);
        const lc = sourceFile.getLineAndCharacterOfPosition(pos);
        errors.push({
          message: `リンク元ノード "${from.nodeId}" が見つかりません。`,
          line: lc.line + 1,
          column: lc.character + 1,
        });
      }
      if (!nodesById.has(to.nodeId)) {
        const pos = toRange?.start ?? node.getStart(sourceFile);
        const lc = sourceFile.getLineAndCharacterOfPosition(pos);
        errors.push({
          message: `リンク先ノード "${to.nodeId}" が見つかりません。`,
          line: lc.line + 1,
          column: lc.character + 1,
        });
      }

      if (!nodesById.has(from.nodeId) || !nodesById.has(to.nodeId)) {
        ts.forEachChild(node, visitLinks);
        return;
      }

      links.push({
        fromNodeId: from.nodeId,
        fromProperty: from.propertyName,
        fromAccessor: from.accessor,
        fromSide,
        fromCap,
        toNodeId: to.nodeId,
        toProperty: to.propertyName,
        toAccessor: to.accessor,
        toSide,
        toCap,
        lineStyle,
      });

      upsertProperty(nodesById.get(from.nodeId)!, from.propertyName, 'out');
      upsertProperty(nodesById.get(to.nodeId)!, to.propertyName, 'in');
    }

    ts.forEachChild(node, visitLinks);
  };

  visitLinks(sourceFile);

  const groupsById = new Map<string, EditorGroup>();
  groups.forEach((g, index) => {
    const key = g.id || `__group_${index}__`;
    groupsById.set(key, g);
  });

  return {
    graphData: {
      nodes: Array.from(nodesById.values()).map((node) => ({
        id: node.id,
        label: node.label,
        x: node.x,
        y: node.y,
        ...(node.width !== undefined ? { width: node.width } : {}),
        ...(node.height !== undefined ? { height: node.height } : {}),
        layer: node.layer,
        properties: node.properties.filter((p) => {
          if (p.name === NODE_LINK_PORT_NAME) {
            return false;
          }
          // プライベートプロパティは showProperties/hideProperties のフィルタ対象外
          if (node.privatePropertyNames?.includes(p.name)) {
            return true;
          }
          // showProperties が指定されている場合は優先され、hideProperties より先に評価される
          if (node.showProperties) {
            return node.showProperties.includes(p.name);
          }
          if (node.hideProperties) {
            return !node.hideProperties.includes(p.name);
          }
          return true;
        }),
        ...(node.privatePropertyNames && node.privatePropertyNames.length > 0
          ? { privatePropertyNames: node.privatePropertyNames }
          : {}),
      })),
      links,
      groups,
    },
    nodesById,
    groupsById,
    errors,
  };
}
