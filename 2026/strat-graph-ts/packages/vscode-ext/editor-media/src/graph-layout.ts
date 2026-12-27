// Pure layout calculation functions for the node graph editor.

import { DrawProperty } from "./graph-drawing";

export const NODE_WIDTH = 160;
/** Node header height when the concept layer label is hidden (default). */
export const NODE_HEADER_HEIGHT = 32;
/** Node header height when the concept layer label is shown. */
export const NODE_HEADER_HEIGHT_WITH_LAYER_TEXT = 56;
export const PROPERTY_HEIGHT = 24;
export const PORT_RADIUS = 5;

export type ConnectionSide = 'left' | 'right' | 'top' | 'bottom' | 'auto' | '';

export interface PropertySpec {
  name: string;
  width?: number;
  height?: number;
}

export function getPropertyHeight(property: PropertySpec): number {
  const h = Number(property.height);
  return Number.isFinite(h) && h > 0 ? h : PROPERTY_HEIGHT;
}

export function getPropertyWidth(property: PropertySpec, fallbackWidth: number = NODE_WIDTH): number {
  const w = Number(property.width);
  return Number.isFinite(w) && w > 0 ? w : fallbackWidth;
}

export function getNodeHeaderHeight(customHeight?: number, defaultHeaderHeight: number = NODE_HEADER_HEIGHT): number {
  if (typeof customHeight === 'number' && Number.isFinite(customHeight) && customHeight > 0) {
    return customHeight;
  }
  return defaultHeaderHeight;
}

export function getPropertyCenterY(properties: PropertySpec[], propertyName: string, headerHeight: number = NODE_HEADER_HEIGHT): number {
  let y = headerHeight;
  for (const property of properties) {
    const ph = getPropertyHeight(property);
    if (property.name === propertyName) return y + ph / 2;
    y += ph;
  }
  return headerHeight / 2;
}

export function getCumulativePropertyHeight(properties: PropertySpec[], index: number): number {
  let y = 0;
  for (let i = 0; i < index; i++) {
    y += getPropertyHeight(properties[i]);
  }
  return y;
}

export function getNodeTotalHeight(properties: PropertySpec[], headerHeight: number = NODE_HEADER_HEIGHT, customHeight?: number): number {
  const h = getNodeHeaderHeight(customHeight, headerHeight);
  let total = h;
  for (const property of properties) {
    total += getPropertyHeight(property);
  }
  return total;
}

export interface NodeGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  headerHeight?: number;
  properties: PropertySpec[];
}

export function getEndpointPosition(
  node: NodeGeometry,
  propertyName: string,
  sideHint: ConnectionSide,
  oppositeNode?: NodeGeometry
): { x: number; y: number } {
  const ns = ('' + (sideHint ?? '')).toLowerCase();
  const validSide = ns === 'left' || ns === 'right' || ns === 'top' || ns === 'bottom';
  const property = node.properties.find((p) => p.name === propertyName);
  const isNodeAnchor = !property;
  const headerH = node.headerHeight ?? NODE_HEADER_HEIGHT;

  if (validSide) {
    const sideX = ns === 'left' ? node.x : ns === 'right' ? node.x + node.width : node.x + node.width / 2;
    const sideY = ns === 'top' ? node.y : ns === 'bottom' ? node.y + node.height : node.y + node.height / 2;

    if (isNodeAnchor) {
      const anchorY = (ns === 'left' || ns === 'right') ? node.y + headerH / 2 : sideY;
      return { x: sideX, y: anchorY };
    }

    const propertyIndex = node.properties.findIndex((p) => p.name === propertyName);
    const propertyTop =
      propertyIndex >= 0
        ? node.y + headerH + getCumulativePropertyHeight(node.properties, propertyIndex)
        : node.y + headerH;
    const propertyHeight = getPropertyHeight(property!);
    const propertyCenterY = getPropertyCenterY(node.properties, propertyName, headerH);

    const x = ns === 'left' ? node.x : ns === 'right' ? node.x + node.width : node.x + node.width / 2;
    let y: number;
    if (ns === 'top') {
      y = propertyIndex >= 0 ? propertyTop : node.y;
    } else if (ns === 'bottom') {
      y = propertyIndex >= 0 ? propertyTop + propertyHeight : node.y + node.height;
    } else {
      y = node.y + propertyCenterY;
    }
    return { x, y };
  }

  // auto: choose side based on relative horizontal position
  const side: 'left' | 'right' = oppositeNode && oppositeNode.x < node.x ? 'left' : 'right';
  const x = side === 'left' ? node.x : node.x + node.width;
  const y = property ? node.y + getPropertyCenterY(node.properties, propertyName, headerH) : node.y + headerH / 2;
  return { x, y };
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function getGraphBounds(nodeGeometries: Array<{ x: number; y: number; width: number; height: number }>): BoundingBox {
  if (nodeGeometries.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodeGeometries) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + n.width > maxX) maxX = n.x + n.width;
    if (n.y + n.height > maxY) maxY = n.y + n.height;
  }
  return { minX, minY, maxX, maxY };
}

export const PROPERTY_TEXT_PADDING_H = 10;
export const PROPERTY_TEXT_PADDING_V = 6;
export const PROPERTY_TEXT_RIGHT_MARGIN = 16;
export const PROPERTY_LABEL_LINE_HEIGHT = 14;
export const PROPERTY_DESC_LINE_HEIGHT = 12;

export interface PropertyLayout {
  labelLines: string[];
  descriptionLines: string[];
  height: number;
}

const propertyLayoutCache = new Map<string, PropertyLayout>();

export function makePropertyLayoutCacheKey(property: DrawProperty, textWidth: number): string {
  return `${property.label}\u241F${property.description}\u241F${textWidth}`;
}

export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);

  for (const paragraph of paragraphs) {
    if (paragraph === '') {
      lines.push('');
      continue;
    }

    let current = '';
    const tokens = paragraph.split(' ');

    for (const token of tokens) {
      const candidate = current ? `${current} ${token}` : token;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
      }

      if (ctx.measureText(token).width <= maxWidth) {
        current = token;
      } else {
        let chunk = '';
        for (const ch of token) {
          const next = chunk ? chunk + ch : ch;
          if (ctx.measureText(next).width <= maxWidth) {
            chunk = next;
            continue;
          }
          if (chunk) {
            lines.push(chunk);
          }
          chunk = ch;
        }
        current = chunk;
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines;
}

export function computePropertyLayout(ctx: CanvasRenderingContext2D, property: DrawProperty, textWidth: number): PropertyLayout {
  const cacheKey = makePropertyLayoutCacheKey(property, textWidth);
  const cached = propertyLayoutCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  ctx.font = '10px sans-serif';
  const labelLines = wrapText(ctx, property.label, textWidth);

  ctx.font = '9px sans-serif';
  const descriptionLines = property.description ? wrapText(ctx, property.description, textWidth) : [];

  let height = PROPERTY_TEXT_PADDING_V * 2 + labelLines.length * PROPERTY_LABEL_LINE_HEIGHT;
  if (descriptionLines.length > 0) {
    height += 4 + descriptionLines.length * PROPERTY_DESC_LINE_HEIGHT;
  }

  if (height < PROPERTY_HEIGHT) {
    height = PROPERTY_HEIGHT;
  }

  const result = { labelLines, descriptionLines, height };
  propertyLayoutCache.set(cacheKey, result);
  return result;
}
