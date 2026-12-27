import * as ts from 'typescript';
import { GraphNodeCallInfo } from '../shared/internalTypes';
import { getPropertyNameText, collectContextParamNames, isGraphNodeCall, isContextNodeCall, isSgNodeCall } from '../shared/astPredicates';
import { getLineIndent, escapeForQuote, toObjectPropertyKey, hasTrailingComma } from '../shared/textUtils';
import { parseStratGraphDocument } from '../parse/parseStratGraphDocument';
import { updateNodePropertyInClassExpression, removePropertyFromObjectLiteral } from './updateClassPropertyText';

// 変数名（ID）を指定して graph.node() / <contextParam>.node() 呼び出しの AST 情報を検索する
function findGraphNodeCallInfo(sourceFile: ts.SourceFile, id: string): GraphNodeCallInfo | undefined {
  let found: GraphNodeCallInfo | undefined;
  const contextParamNames = collectContextParamNames(sourceFile);
  const search = (node: ts.Node): void => {
    if (found) return;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === id && node.initializer && ts.isCallExpression(node.initializer)) {
      const call = node.initializer;
      if (isGraphNodeCall(call) || isContextNodeCall(call, contextParamNames) || isSgNodeCall(call)) {
        let optionsObject;
        let classExpression;
        if (call.arguments.length >= 2 && ts.isObjectLiteralExpression(call.arguments[1])) {
          optionsObject = call.arguments[1];
          for (const prop of optionsObject.properties) {
            if (!ts.isPropertyAssignment(prop)) continue;
            if (getPropertyNameText(prop.name) === 'class') {
              classExpression = prop.initializer;
              break;
            }
          }
        }
        found = { variableDeclaration: node, callExpression: call, optionsObject, classExpression };
        return;
      }
    }

    ts.forEachChild(node, search);
  };
  search(sourceFile);
  return found;
}

// propertyConfig 内の特定項目（label や description）をソース上で書き換え/新規追加する
export function updateNodePropertyConfigValueText(
  text: string,
  id: string,
  propertyName: string,
  key: 'label' | 'description',
  value: string
): string | undefined {
  const parseResult = parseStratGraphDocument(text);
  const node = parseResult.nodesById.get(id);
  if (!node) {
    return undefined;
  }

  const targetProperty = node.properties.find((property) => property.name === propertyName);
  if (!targetProperty) {
    return undefined;
  }

  const config = node.propertyConfigs.get(propertyName);
  const escapedValue = escapeForQuote(value, '"');

  // 1. 既に当該プロパティの当該キー（label または description）のリテラル範囲が存在する場合
  const existingRange = key === 'label' ? config?.labelRange : config?.descriptionRange;
  const existingQuote = key === 'label' ? config?.labelQuote : config?.descriptionQuote;
  if (existingRange && existingQuote) {
    const replacement = `${existingQuote}${escapeForQuote(value, existingQuote)}${existingQuote}`;
    return text.slice(0, existingRange.start) + replacement + text.slice(existingRange.end);
  }

  // 2. 当該プロパティの propertyConfig エントリは存在するが、指定キーが無い場合
  if (config && typeof config.entryObjectInsertPos === 'number') {
    const insertIndent = `${getLineIndent(text, config.entryObjectInsertPos)}  `;
    const needsComma = !hasTrailingComma(text, config.entryObjectInsertPos);
    const insertText = `${needsComma ? ',' : ''}\n${insertIndent}${key}: "${escapedValue}",`;
    return text.slice(0, config.entryObjectInsertPos) + insertText + text.slice(config.entryObjectInsertPos);
  }

  // 3. propertyConfig オブジェクトは存在するが、該当プロパティのエントリが無い場合
  if (typeof node.propertyConfigObjectInsertPos === 'number') {
    const insertIndent = `${getLineIndent(text, node.propertyConfigObjectInsertPos)}  `;
    const nestedIndent = `${insertIndent}  `;
    const propertyKey = toObjectPropertyKey(propertyName);
    const needsComma = !hasTrailingComma(text, node.propertyConfigObjectInsertPos);
    const insertText =
      `${needsComma ? ',' : ''}\n${insertIndent}${propertyKey}: {` +
      `\n${nestedIndent}${key}: "${escapedValue}",` +
      `\n${insertIndent}},`;
    return (
      text.slice(0, node.propertyConfigObjectInsertPos) +
      insertText +
      text.slice(node.propertyConfigObjectInsertPos)
    );
  }

  // 4. propertyConfig 自体がノードオプションに存在しない場合
  if (typeof node.optionsObjectInsertPos === 'number') {
    const insertIndent = `${getLineIndent(text, node.optionsObjectInsertPos)}  `;
    const propIndent = `${insertIndent}  `;
    const valIndent = `${propIndent}  `;
    const propertyKey = toObjectPropertyKey(propertyName);
    const needsComma = !hasTrailingComma(text, node.optionsObjectInsertPos);
    const insertText =
      `${needsComma ? ',' : ''}\n${insertIndent}propertyConfig: {` +
      `\n${propIndent}${propertyKey}: {` +
      `\n${valIndent}${key}: "${escapedValue}",` +
      `\n${propIndent}},` +
      `\n${insertIndent}},`;
    return text.slice(0, node.optionsObjectInsertPos) + insertText + text.slice(node.optionsObjectInsertPos);
  }

  return undefined;
}

// propertyConfig 内のラベルをソース上で書き換え/新規追加する
export function updateNodePropertyLabelText(
  text: string,
  id: string,
  propertyName: string,
  label: string
): string | undefined {
  return updateNodePropertyConfigValueText(text, id, propertyName, 'label', label);
}

// propertyConfig 内の説明文をソース上で書き換え/新規追加する
export function updateNodePropertyDescriptionText(
  text: string,
  id: string,
  propertyName: string,
  description: string
): string | undefined {
  return updateNodePropertyConfigValueText(text, id, propertyName, 'description', description);
}

// propertyConfig の各設定をまとめて更新/新規追加する
export function updateNodePropertyConfigText(
  text: string,
  id: string,
  propertyName: string,
  config: { label?: string; description?: string; width?: number; height?: number }
): string | undefined {
  const parseResult = parseStratGraphDocument(text);
  const node = parseResult.nodesById.get(id);
  if (!node) {
    return undefined;
  }

  const existingConfig = node.propertyConfigs.get(propertyName);

  // 既にエントリがある場合は、各プロパティごとに更新
  if (existingConfig) {
    let currentText = text;
    if (config.label !== undefined) {
      const updated = updateNodePropertyLabelText(currentText, id, propertyName, config.label);
      if (updated) currentText = updated;
    }
    if (config.description !== undefined) {
      const updated = updateNodePropertyDescriptionText(currentText, id, propertyName, config.description);
      if (updated) currentText = updated;
    }
    return currentText;
  }

  // エントリがない場合：新規にオブジェクトを挿入する
  const propertyKey = toObjectPropertyKey(propertyName);
  const items: string[] = [];
  if (config.label !== undefined) {
    items.push(`label: "${escapeForQuote(config.label, '"')}"`);
  }
  if (config.description !== undefined && config.description !== '') {
    items.push(`description: "${escapeForQuote(config.description, '"')}"`);
  }
  if (config.width !== undefined) {
    items.push(`width: ${config.width}`);
  }
  if (config.height !== undefined) {
    items.push(`height: ${config.height}`);
  }
  if (items.length === 0) {
    items.push(`label: "${escapeForQuote(propertyName, '"')}"`);
  }

  // 1. propertyConfig オブジェクトが存在する場合
  if (typeof node.propertyConfigObjectInsertPos === 'number') {
    const insertIndent = `${getLineIndent(text, node.propertyConfigObjectInsertPos)}  `;
    const nestedIndent = `${insertIndent}  `;
    const needsComma = !hasTrailingComma(text, node.propertyConfigObjectInsertPos);
    const body = items.map((it) => `\n${nestedIndent}${it},`).join('');
    const insertText = `${needsComma ? ',' : ''}\n${insertIndent}${propertyKey}: {${body}\n${insertIndent}},`;
    return (
      text.slice(0, node.propertyConfigObjectInsertPos) +
      insertText +
      text.slice(node.propertyConfigObjectInsertPos)
    );
  }

  // 2. propertyConfig 自体が存在しない場合
  if (typeof node.optionsObjectInsertPos === 'number') {
    const insertIndent = `${getLineIndent(text, node.optionsObjectInsertPos)}  `;
    const propIndent = `${insertIndent}  `;
    const valIndent = `${propIndent}  `;
    const needsComma = !hasTrailingComma(text, node.optionsObjectInsertPos);
    const body = items.map((it) => `\n${valIndent}${it},`).join('');
    const insertText =
      `${needsComma ? ',' : ''}\n${insertIndent}propertyConfig: {` +
      `\n${propIndent}${propertyKey}: {${body}` +
      `\n${propIndent}},` +
      `\n${insertIndent}},`;
    return text.slice(0, node.optionsObjectInsertPos) + insertText + text.slice(node.optionsObjectInsertPos);
  }

  return undefined;
}

// ノードのクラス定義にプロパティを追加する（class 式の種別に応じて書き換え先を解決）
export function addNodePropertyText(
  text: string,
  id: string,
  propertyName: string,
  defaultLabel: string,
  description?: string,
  width?: number,
  height?: number,
  filePath?: string
): string {
  const sourceFile = ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const nodeInfo = findGraphNodeCallInfo(sourceFile, id);
  if (!nodeInfo || !nodeInfo.optionsObject) {
    return text;
  }

  const classExpr = nodeInfo.classExpression;
  if (classExpr) {
    const updated = updateNodePropertyInClassExpression(
      text,
      classExpr,
      propertyName,
      defaultLabel,
      description,
      width,
      height,
      sourceFile,
      filePath
    );
    if (updated !== undefined) {
      return updated;
    }
  }

  const updatedConfig = updateNodePropertyConfigText(text, id, propertyName, {
    label: defaultLabel || propertyName,
    description,
    width,
    height,
  });
  return updatedConfig ?? text;
}

// ノードのクラス定義からプロパティを削除する
export function removeNodePropertyText(text: string, id: string, propertyName: string): string {
  const sourceFile = ts.createSourceFile('document.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const nodeInfo = findGraphNodeCallInfo(sourceFile, id);
  if (!nodeInfo || !nodeInfo.optionsObject) {
    return text;
  }

  const classExpr = nodeInfo.classExpression;
  if (classExpr && ts.isObjectLiteralExpression(classExpr)) {
    return removePropertyFromObjectLiteral(text, classExpr.getStart(), classExpr.getEnd(), propertyName);
  }

  return text;
}
