import * as ts from 'typescript';
import { EditorError, EditorProperty, ParsedNode, ParsedPropertyConfigEntry, PortDirection } from '../../graphEditorTypes';
import { SymbolResolverContext } from '../shared/internalTypes';
import { DEFAULT_LAYER } from '../shared/constants';
import { getLabelInfoFromArgument } from '../shared/textUtils';
import { parsedLabelOrDefault } from '../shared/textUtils';
import {
  resolvePropertyNamesFromClassExpression,
  resolveSourceClassDeclaration,
  getPrivateOrProtectedMemberNames,
  isInstantiateFunctionCall,
  isInstantiateVariableCall,
  resolveSourceFunctionDeclaration,
  getFunctionParameterNames,
} from '../resolver/propertyDiscovery';
import { parseNodeOptionsObject } from './parseNodeOptions';

// オブジェクトリテラル式から指定プロパティの開始位置を取得する
function findPropertyStartInExpression(
  expr: ts.Expression | undefined,
  propName: string,
  sourceFile: ts.SourceFile
): number {
  if (expr && ts.isObjectLiteralExpression(expr)) {
    for (const prop of expr.properties) {
      if (prop.name) {
        const name = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) || ts.isNumericLiteral(prop.name)
          ? prop.name.text
          : undefined;
        if (name === propName) {
          return prop.getStart(sourceFile);
        }
      }
    }
    return expr.getStart(sourceFile);
  }
  return expr ? expr.getStart(sourceFile) : 0;
}

// 1つの node() 呼び出しから ParsedNode を構築する
export function parseGraphNodeCall(
  sourceFile: ts.SourceFile,
  sourceText: string,
  id: string,
  call: ts.CallExpression,
  autoX: number,
  autoY: number,
  resolverContext: SymbolResolverContext
): { node: ParsedNode; nextAutoX: number; nextAutoY: number; errors: EditorError[] } {
  const args = call.arguments;

  const labelArg = args.length >= 1 ? args[0] : undefined;
  const labelInfo = labelArg ? getLabelInfoFromArgument(sourceFile, sourceText, labelArg) : undefined;

  let x = autoX;
  let y = autoY;
  let nextAutoX = autoX + 140;
  let nextAutoY = autoY;
  if (nextAutoX > 760) {
    nextAutoX = 80;
    nextAutoY += 110;
  }

  let width: number | undefined;
  let height: number | undefined;
  let leftValueRange: { start: number; end: number } | undefined;
  let topValueRange: { start: number; end: number } | undefined;
  let widthValueRange: { start: number; end: number } | undefined;
  let heightValueRange: { start: number; end: number } | undefined;
  let optionsObjectInsertPos: number | undefined;
  const propertyConfigs = new Map<string, ParsedPropertyConfigEntry>();
  let propertyConfigObjectInsertPos: number | undefined;
  let classExpression: ts.Expression | undefined;
  let classExpressionType: 'inlineObject' | 'newClass' | 'variable' | 'other' | undefined;
  let classExpressionName: string | undefined;
  let classExpressionRange: { start: number; end: number } | undefined;
  let privatesExpression: ts.Expression | undefined;
  let paramsExpression: ts.Expression | undefined;
  let showProperties: string[] | undefined;
  let hideProperties: string[] | undefined;
  const optionsArg = args.length >= 2 ? args[1] : undefined;
  if (optionsArg && ts.isObjectLiteralExpression(optionsArg)) {
    optionsObjectInsertPos = optionsArg.getEnd() - 1;
    const parsedOptions = parseNodeOptionsObject(optionsArg, sourceText);
    if (parsedOptions.left !== undefined) {
      x = parsedOptions.left;
    }
    if (parsedOptions.top !== undefined) {
      y = parsedOptions.top;
    }
    if (parsedOptions.width !== undefined) {
      width = parsedOptions.width;
    }
    if (parsedOptions.height !== undefined) {
      height = parsedOptions.height;
    }
    leftValueRange = parsedOptions.leftValueRange;
    topValueRange = parsedOptions.topValueRange;
    widthValueRange = parsedOptions.widthValueRange;
    heightValueRange = parsedOptions.heightValueRange;
    classExpression = parsedOptions.classExpression;
    classExpressionType = parsedOptions.classExpressionType;
    classExpressionName = parsedOptions.classExpressionName;
    classExpressionRange = parsedOptions.classExpressionRange;
    privatesExpression = parsedOptions.privatesExpression;
    paramsExpression = parsedOptions.paramsExpression;
    propertyConfigObjectInsertPos = parsedOptions.propertyConfigObjectInsertPos;
    showProperties = parsedOptions.showProperties;
    hideProperties = parsedOptions.hideProperties;
    parsedOptions.propertyConfigs.forEach((info, key) => {
      propertyConfigs.set(key, {
        labelRange: info.label ? { start: info.label.start, end: info.label.end } : undefined,
        labelQuote: info.label ? info.label.quote : undefined,
        labelValue: info.label ? info.label.value : undefined,
        descriptionRange: info.description ? { start: info.description.start, end: info.description.end } : undefined,
        descriptionQuote: info.description ? info.description.quote : undefined,
        descriptionValue: info.description ? info.description.value : undefined,
        width: info.width,
        height: info.height,
        entryObjectRange: info.entryObjectRange,
        entryObjectInsertPos: info.entryObjectInsertPos,
      });
    });
  }

  const isVariableNode = classExpression ? isInstantiateVariableCall(classExpression) : false;
  const isFunctionNode = classExpression ? isInstantiateFunctionCall(classExpression) : false;

  let properties: EditorProperty[] = [];
  let privatePropertyNames: string[] | undefined;
  const errors: EditorError[] = [];

  if (isVariableNode) {
    // 変数ノードはヘッダのみ（プロパティなし）
    properties = [];
  } else if (isFunctionNode) {
    // 関数ノード: params から引数プロパティを解決
    const discoveredParamProperties = paramsExpression
      ? resolvePropertyNamesFromClassExpression(paramsExpression, resolverContext, sourceText)
      : [];

    const sourceFnDecl = classExpression
      ? resolveSourceFunctionDeclaration(classExpression, resolverContext)
      : undefined;
    const validParamNames = sourceFnDecl
      ? getFunctionParameterNames(sourceFnDecl)
      : undefined;

    properties = discoveredParamProperties.map(({ name: propertyName, defaultLabel, description, width, height }) => {
      const invalidParam = validParamNames !== undefined && !validParamNames.has(propertyName);
      if (invalidParam) {
        const pos = findPropertyStartInExpression(paramsExpression, propertyName, sourceFile) || call.getStart(sourceFile);
        const lc = sourceFile.getLineAndCharacterOfPosition(pos);
        errors.push({
          message: `ノード "${id}": 引数 "${propertyName}" は対象関数に存在しません。`,
          line: lc.line + 1,
          column: lc.character + 1,
        });
      }
      const config = propertyConfigs.get(propertyName);
      return {
        name: propertyName,
        label: parsedLabelOrDefault(propertyName, config?.labelValue ?? defaultLabel),
        direction: 'in' as PortDirection,
        description: config?.descriptionValue ?? description,
        width: config?.width ?? width,
        height: config?.height ?? height,
        ...(invalidParam ? { invalidParam: true } : {}),
      };
    });
  } else {
    const discoveredProperties = classExpression
      ? resolvePropertyNamesFromClassExpression(classExpression, resolverContext, sourceText)
      : [];

    const discoveredPrivateProperties = privatesExpression
      ? resolvePropertyNamesFromClassExpression(privatesExpression, resolverContext, sourceText)
      : [];

    const privNames = discoveredPrivateProperties.map((p) => p.name);
    const privatePropertyNameSet = new Set(privNames);
    if (privNames.length > 0) {
      privatePropertyNames = privNames;
    }

    // class 式からバッキングクラスを解決し、private/protected メンバー名を取得する
    const sourceClassDecl = classExpression
      ? resolveSourceClassDeclaration(classExpression, resolverContext)
      : undefined;
    const validPrivateNames = sourceClassDecl
      ? getPrivateOrProtectedMemberNames(sourceClassDecl)
      : undefined;

    // クラスプロパティのうち、privates で上書きされるものは除外する
    const filteredClassProperties = discoveredProperties.filter((p) => !privatePropertyNameSet.has(p.name));

    properties = filteredClassProperties.map(({ name: propertyName, defaultLabel, description, width, height }) => {
      const config = propertyConfigs.get(propertyName);
      return {
        name: propertyName,
        label: parsedLabelOrDefault(propertyName, config?.labelValue ?? defaultLabel),
        direction: 'inout' as PortDirection,
        description: config?.descriptionValue ?? description,
        width: config?.width ?? width,
        height: config?.height ?? height,
      };
    });

    for (const { name: propertyName, defaultLabel, description, width, height } of discoveredPrivateProperties) {
      // バッキングクラスが解決できた場合、private/protected でないメンバーは invalidPrivate フラグを立てる
      const invalidPrivate = validPrivateNames !== undefined && !validPrivateNames.has(propertyName);
      if (invalidPrivate) {
        const pos = findPropertyStartInExpression(privatesExpression, propertyName, sourceFile) || call.getStart(sourceFile);
        const lc = sourceFile.getLineAndCharacterOfPosition(pos);
        errors.push({
          message: `ノード "${id}": プライベートメンバー "${propertyName}" は対象クラスに存在しないか private/protected ではありません。`,
          line: lc.line + 1,
          column: lc.character + 1,
        });
      }
      const config = propertyConfigs.get(propertyName);
      properties.push({
        name: propertyName,
        label: parsedLabelOrDefault(propertyName, config?.labelValue ?? defaultLabel),
        direction: 'inout' as PortDirection,
        description: config?.descriptionValue ?? description,
        width: config?.width ?? width,
        height: config?.height ?? height,
        ...(invalidPrivate ? { invalidPrivate: true } : {}),
      });
    }
  }

  return {
    node: {
      id,
      label: labelInfo ? labelInfo.value : id,
      x,
      y,
      width,
      height,
      layer: DEFAULT_LAYER,
      properties: properties,
      labelRange: labelInfo ? { start: labelInfo.start, end: labelInfo.end } : undefined,
      labelQuote: labelInfo ? labelInfo.quote : undefined,
      leftValueRange,
      topValueRange,
      widthValueRange,
      heightValueRange,
      optionsObjectInsertPos,
      propertyConfigs,
      propertyConfigObjectInsertPos,
      classExpressionType,
      classExpressionName,
      classExpressionRange,
      showProperties,
      hideProperties,
      privatePropertyNames: privatePropertyNames && privatePropertyNames.length > 0 ? privatePropertyNames : undefined,
    },
    nextAutoX,
    nextAutoY,
    errors,
  };
}
