import * as ts from 'typescript';
import { EditorGroup } from '../../graphEditorTypes';
import { getLabelInfoFromArgument } from '../shared/textUtils';
import { getPropertyNameText, parseNumericLiteral } from '../shared/astPredicates';

export function parseGroupCall(
  sourceFile: ts.SourceFile,
  sourceText: string,
  call: ts.CallExpression,
  id?: string
): EditorGroup | undefined {
  const args = call.arguments;
  if (args.length < 2) {
    return undefined;
  }

  const labelArg = args[0];
  const labelInfo = getLabelInfoFromArgument(sourceFile, sourceText, labelArg);
  const label = labelInfo ? labelInfo.value : 'Group';

  const optionsArg = args[1];
  if (!ts.isObjectLiteralExpression(optionsArg)) {
    return undefined;
  }

  let x = 0;
  let y = 0;
  let width = 200;
  let height = 150;
  let color: string | undefined;
  let borderColor: string | undefined;
  let leftValueRange: { start: number; end: number } | undefined;
  let topValueRange: { start: number; end: number } | undefined;
  let widthValueRange: { start: number; end: number } | undefined;
  let heightValueRange: { start: number; end: number } | undefined;
  const optionsObjectInsertPos = optionsArg.getEnd() - 1;

  for (const prop of optionsArg.properties) {
    if (!ts.isPropertyAssignment(prop) || !prop.name) {
      continue;
    }
    const propName = getPropertyNameText(prop.name);
    if (!propName) {
      continue;
    }

    if (propName === 'left') {
      const val = parseNumericLiteral(prop.initializer, sourceText);
      if (typeof val === 'number') {
        x = val;
        leftValueRange = { start: prop.initializer.getStart(), end: prop.initializer.getEnd() };
      }
    } else if (propName === 'top') {
      const val = parseNumericLiteral(prop.initializer, sourceText);
      if (typeof val === 'number') {
        y = val;
        topValueRange = { start: prop.initializer.getStart(), end: prop.initializer.getEnd() };
      }
    } else if (propName === 'width') {
      const val = parseNumericLiteral(prop.initializer, sourceText);
      if (typeof val === 'number') {
        width = val;
        widthValueRange = { start: prop.initializer.getStart(), end: prop.initializer.getEnd() };
      }
    } else if (propName === 'height') {
      const val = parseNumericLiteral(prop.initializer, sourceText);
      if (typeof val === 'number') {
        height = val;
        heightValueRange = { start: prop.initializer.getStart(), end: prop.initializer.getEnd() };
      }
    } else if (propName === 'color') {
      const info = getLabelInfoFromArgument(sourceFile, sourceText, prop.initializer);
      if (info) color = info.value;
    } else if (propName === 'borderColor') {
      const info = getLabelInfoFromArgument(sourceFile, sourceText, prop.initializer);
      if (info) borderColor = info.value;
    }
  }

  return {
    id,
    label,
    x,
    y,
    width,
    height,
    color,
    borderColor,
    leftValueRange,
    topValueRange,
    widthValueRange,
    heightValueRange,
    optionsObjectInsertPos,
  };
}

