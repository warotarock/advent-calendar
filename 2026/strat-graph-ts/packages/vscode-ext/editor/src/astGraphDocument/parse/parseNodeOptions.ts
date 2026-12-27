import * as ts from 'typescript';
import { NodeOptionsParseResult, PropertyConfigEntryInfo, StringLiteralInfo } from '../shared/internalTypes';
import { getPropertyNameText } from '../shared/astPredicates';
import { parseNumericLiteral } from '../shared/astPredicates';
import { getLabelInfoFromArgument, parseStringArrayLiteral } from '../shared/textUtils';

// ノードのオプションオブジェクト { left, top, class, propertyConfig } を解析する
export function parseNodeOptionsObject(
  objectLiteral: ts.ObjectLiteralExpression,
  sourceText: string
): NodeOptionsParseResult {
  let left: number | undefined;
  let top: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let leftValueRange: { start: number; end: number } | undefined;
  let topValueRange: { start: number; end: number } | undefined;
  let widthValueRange: { start: number; end: number } | undefined;
  let heightValueRange: { start: number; end: number } | undefined;
  let classExpression: ts.Expression | undefined;
  let classExpressionType: 'inlineObject' | 'newClass' | 'variable' | 'other' | undefined;
  let classExpressionName: string | undefined;
  let classExpressionRange: { start: number; end: number } | undefined;
  let privatesExpression: ts.Expression | undefined;
  let paramsExpression: ts.Expression | undefined;
  const propertyConfigs = new Map<string, PropertyConfigEntryInfo>();
  let propertyConfigObjectInsertPos: number | undefined;
  let showProperties: string[] | undefined;
  let hideProperties: string[] | undefined;

  for (const property of objectLiteral.properties) {
    if (!ts.isPropertyAssignment(property)) {
      continue;
    }

    const keyName = getPropertyNameText(property.name);
    if (!keyName) {
      continue;
    }

    if (keyName === 'left') {
      const parsed = parseNumericLiteral(property.initializer, sourceText);
      if (parsed !== undefined) {
        left = parsed;
        leftValueRange = {
          start: property.initializer.getStart(),
          end: property.initializer.getEnd(),
        };
      }
      continue;
    }

    if (keyName === 'top') {
      const parsed = parseNumericLiteral(property.initializer, sourceText);
      if (parsed !== undefined) {
        top = parsed;
        topValueRange = {
          start: property.initializer.getStart(),
          end: property.initializer.getEnd(),
        };
      }
      continue;
    }

    if (keyName === 'width') {
      const parsed = parseNumericLiteral(property.initializer, sourceText);
      if (parsed !== undefined) {
        width = parsed;
        widthValueRange = {
          start: property.initializer.getStart(),
          end: property.initializer.getEnd(),
        };
      }
      continue;
    }

    if (keyName === 'height') {
      const parsed = parseNumericLiteral(property.initializer, sourceText);
      if (parsed !== undefined) {
        height = parsed;
        heightValueRange = {
          start: property.initializer.getStart(),
          end: property.initializer.getEnd(),
        };
      }
      continue;
    }

    if (keyName === 'class') {
      classExpression = property.initializer;
      classExpressionRange = { start: property.initializer.getStart(), end: property.initializer.getEnd() };
      if (ts.isObjectLiteralExpression(property.initializer)) {
        classExpressionType = 'inlineObject';
      } else if (ts.isNewExpression(property.initializer) && ts.isIdentifier(property.initializer.expression)) {
        classExpressionType = 'newClass';
        classExpressionName = property.initializer.expression.text;
      } else if (ts.isIdentifier(property.initializer)) {
        classExpressionType = 'variable';
        classExpressionName = property.initializer.text;
      } else {
        classExpressionType = 'other';
      }
      continue;
    }

    if (keyName === 'privates') {
      privatesExpression = property.initializer;
      continue;
    }

    if (keyName === 'params') {
      paramsExpression = property.initializer;
      continue;
    }

    if (keyName === 'propertyConfig' && ts.isObjectLiteralExpression(property.initializer)) {
      propertyConfigObjectInsertPos = property.initializer.getEnd() - 1;
      for (const configProperty of property.initializer.properties) {
        if (!ts.isPropertyAssignment(configProperty)) {
          continue;
        }
        const configKeyName = getPropertyNameText(configProperty.name);
        if (!configKeyName) {
          continue;
        }

        if (ts.isObjectLiteralExpression(configProperty.initializer)) {
          const entryObj = configProperty.initializer;
          const entryInfo: PropertyConfigEntryInfo = {
            entryObjectRange: { start: entryObj.getStart(), end: entryObj.getEnd() },
            entryObjectInsertPos: entryObj.getEnd() - 1,
          };

          for (const item of entryObj.properties) {
            if (!ts.isPropertyAssignment(item)) {
              continue;
            }
            const itemKey = getPropertyNameText(item.name);
            if (!itemKey) {
              continue;
            }
            if (itemKey === 'label') {
              const labelInfo = getLabelInfoFromArgument(undefined, sourceText, item.initializer);
              if (labelInfo) {
                entryInfo.label = labelInfo;
              }
            } else if (itemKey === 'description') {
              const descInfo = getLabelInfoFromArgument(undefined, sourceText, item.initializer);
              if (descInfo) {
                entryInfo.description = descInfo;
              }
            } else if (itemKey === 'width') {
              const parsed = parseNumericLiteral(item.initializer, sourceText);
              if (parsed !== undefined) {
                entryInfo.width = parsed;
              }
            } else if (itemKey === 'height') {
              const parsed = parseNumericLiteral(item.initializer, sourceText);
              if (parsed !== undefined) {
                entryInfo.height = parsed;
              }
            }
          }

          propertyConfigs.set(configKeyName, entryInfo);
        }
      }
      continue;
    }

    if (keyName === 'showProperties' && ts.isArrayLiteralExpression(property.initializer)) {
      showProperties = parseStringArrayLiteral(property.initializer);
      continue;
    }

    if (keyName === 'hideProperties' && ts.isArrayLiteralExpression(property.initializer)) {
      hideProperties = parseStringArrayLiteral(property.initializer);
      continue;
    }
  }

  return {
    left,
    top,
    width,
    height,
    leftValueRange,
    topValueRange,
    widthValueRange,
    heightValueRange,
    classExpression,
    classExpressionType,
    classExpressionName,
    classExpressionRange,
    privatesExpression,
    paramsExpression,
    propertyConfigs,
    propertyConfigObjectInsertPos,
    showProperties,
    hideProperties,
  };
}
