import * as ts from 'typescript';
import { LinkEndpoint, LinkObjectArgumentParseResult } from '../shared/internalTypes';
import { NODE_LINK_PORT_NAME } from '../shared/constants';
import { getPropertyNameText } from '../shared/astPredicates';

// リンク端点の式（`node` または `node.properties.port` または `node.privates.port` または `node.params.port`）を解析する
export function parseLinkEndpoint(arg: ts.Expression): LinkEndpoint | undefined {
  if (ts.isIdentifier(arg)) {
    return {
      nodeId: arg.text,
      propertyName: NODE_LINK_PORT_NAME,
    };
  }

  if (ts.isPropertyAccessExpression(arg) && ts.isPropertyAccessExpression(arg.expression)) {
    const accessorAccess = arg.expression;
    if (
      accessorAccess.name.text !== 'properties' &&
      accessorAccess.name.text !== 'privates' &&
      accessorAccess.name.text !== 'params'
    ) {
      return undefined;
    }
    if (!ts.isIdentifier(accessorAccess.expression)) {
      return undefined;
    }

    return {
      nodeId: accessorAccess.expression.text,
      propertyName: arg.name.text,
      accessor: accessorAccess.name.text as 'properties' | 'privates' | 'params',
    };
  }

  return undefined;
}

// `SG.link({ from, to, fromPort, toPort })` のオブジェクト引数を解析する
export function parseLinkObjectArgument(arg: ts.Expression, sourceFile?: ts.SourceFile): LinkObjectArgumentParseResult | undefined {
  if (!ts.isObjectLiteralExpression(arg)) {
    return undefined;
  }

  let from: LinkEndpoint | undefined;
  let to: LinkEndpoint | undefined;
  let fromSide: string | undefined;
  let toSide: string | undefined;
  let fromCap: string | undefined;
  let toCap: string | undefined;
  let lineStyle: string | undefined;
  let fromRange: { start: number; end: number } | undefined;
  let toRange: { start: number; end: number } | undefined;

  for (const property of arg.properties) {
    if (!ts.isPropertyAssignment(property)) {
      continue;
    }
    const keyName = getPropertyNameText(property.name);
    if (keyName === 'from') {
      from = parseLinkEndpoint(property.initializer);
      fromRange = {
        start: sourceFile ? property.initializer.getStart(sourceFile) : property.initializer.getStart(),
        end: property.initializer.getEnd(),
      };
    } else if (keyName === 'to') {
      to = parseLinkEndpoint(property.initializer);
      toRange = {
        start: sourceFile ? property.initializer.getStart(sourceFile) : property.initializer.getStart(),
        end: property.initializer.getEnd(),
      };
    } else if (keyName === 'fromPort' && ts.isStringLiteral(property.initializer)) {
      fromSide = property.initializer.text;
    } else if (keyName === 'toPort' && ts.isStringLiteral(property.initializer)) {
      toSide = property.initializer.text;
    } else if (keyName === 'fromPortCap' && ts.isStringLiteral(property.initializer)) {
      fromCap = property.initializer.text;
    } else if (keyName === 'toPortCap' && ts.isStringLiteral(property.initializer)) {
      toCap = property.initializer.text;
    } else if (keyName === 'lineStyle' && ts.isStringLiteral(property.initializer)) {
      lineStyle = property.initializer.text;
    }
  }

  if (!from || !to) {
    return undefined;
  }
  return { from, to, fromSide, toSide, fromCap, toCap, lineStyle, fromRange, toRange };
}
