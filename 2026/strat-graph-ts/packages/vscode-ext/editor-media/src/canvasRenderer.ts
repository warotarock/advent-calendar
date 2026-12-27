import { DrawGroup, DrawLink, DrawNode, DrawPort, DrawProperty, RenderState, ResizeHandleKind } from './graph-drawing';
import { AnyHitArea, HitTarget } from './graph-hit-test';
import {
  computePropertyLayout,
  getEndpointPosition,
  getNodeHeaderHeight,
  getNodeTotalHeight,
  getPropertyCenterY,
  getPropertyHeight,
  NODE_HEADER_HEIGHT,
  NODE_HEADER_HEIGHT_WITH_LAYER_TEXT,
  NODE_WIDTH,
  NodeGeometry,
  PROPERTY_DESC_LINE_HEIGHT,
  PROPERTY_LABEL_LINE_HEIGHT,
  PORT_RADIUS,
  PROPERTY_TEXT_PADDING_H,
  PROPERTY_TEXT_PADDING_V,
  PROPERTY_TEXT_RIGHT_MARGIN,
  PropertyLayout,
  ConnectionSide
} from './graph-layout';
import { getLayerColor, getThemeColors } from './theme';
import { resolveGroupColors } from './colorUtils';

/**
 * Set to true to show the concept layer label on each node header.
 * When enabled, the header height expands to NODE_HEADER_HEIGHT_WITH_LAYER_TEXT
 * and the label is displayed near the top-left of the node.
 * Currently kept false until the editor UI toggle is implemented.
 */
export const SHOW_NODE_LAYER_TEXT = false as boolean;

// ============================================================
// Drawing helpers
// ============================================================

// ============================================================
// Link cap drawing
// ============================================================

const CAP_ARROW_DEPTH = 9;
const CAP_ARROW_HALF_WIDTH = 5;
const CAP_CIRCLE_RADIUS = 5;
const CAP_DIAMOND_HALF = 6;

type ResolvedCapType = 'none' | 'arrow' | 'circle' | 'diamond';
type ResolvedLineStyle = 'solid' | 'dashed' | 'dashDot' | 'dot';

/** Resolve 'from' cap: default/auto/undefined → 'none' */
function resolveFromCap(cap: string | undefined): ResolvedCapType {
  if (cap === 'arrow') return 'arrow';
  if (cap === 'circle') return 'circle';
  if (cap === 'diamond') return 'diamond';
  return 'none';
}

/** Resolve 'to' cap: default/auto/undefined → 'arrow' */
function resolveToCap(cap: string | undefined): ResolvedCapType {
  if (cap === 'none') return 'none';
  if (cap === 'arrow' || cap === 'auto' || !cap) return 'arrow';
  if (cap === 'circle') return 'circle';
  if (cap === 'diamond') return 'diamond';
  return 'arrow';
}

function resolveLineStyle(lineStyle: string | undefined): ResolvedLineStyle {
  if (!lineStyle || lineStyle === 'solid' || lineStyle === 'normal') return 'solid';
  if (lineStyle === 'dashed') return 'dashed';
  if (lineStyle === 'dashDot') return 'dashDot';
  if (lineStyle === 'dot') return 'dot';
  return 'solid';
}

function getLineDashPattern(lineStyle: ResolvedLineStyle): number[] {
  if (lineStyle === 'dashed') return [8, 6];
  if (lineStyle === 'dashDot') return [10, 4, 2, 4];
  if (lineStyle === 'dot') return [2, 4];
  return [];
}

/**
 * Draw a link cap at (x, y) pointing in direction (dx, dy).
 * The "tip" of the cap is at (x, y); the body extends backward.
 */
function drawLinkCap(
  ctx: CanvasRenderingContext2D,
  cap: ResolvedCapType,
  x: number, y: number,
  dx: number, dy: number,
  color: string
): void {
  if (cap === 'none') return;
  const len = Math.hypot(dx, dy) || 1;
  const nx = dx / len, ny = dy / len;
  const px = -ny, py = nx; // perpendicular

  ctx.fillStyle = color;
  ctx.beginPath();
  if (cap === 'arrow') {
    ctx.moveTo(x, y);
    ctx.lineTo(
      x - nx * CAP_ARROW_DEPTH + px * CAP_ARROW_HALF_WIDTH,
      y - ny * CAP_ARROW_DEPTH + py * CAP_ARROW_HALF_WIDTH
    );
    ctx.lineTo(
      x - nx * CAP_ARROW_DEPTH - px * CAP_ARROW_HALF_WIDTH,
      y - ny * CAP_ARROW_DEPTH - py * CAP_ARROW_HALF_WIDTH
    );
    ctx.closePath();
    ctx.fill();
  } else if (cap === 'circle') {
    ctx.arc(x, y, CAP_CIRCLE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  } else if (cap === 'diamond') {
    ctx.moveTo(x, y);
    ctx.lineTo(
      x - nx * CAP_DIAMOND_HALF + px * CAP_DIAMOND_HALF,
      y - ny * CAP_DIAMOND_HALF + py * CAP_DIAMOND_HALF
    );
    ctx.lineTo(x - nx * CAP_DIAMOND_HALF * 2, y - ny * CAP_DIAMOND_HALF * 2);
    ctx.lineTo(
      x - nx * CAP_DIAMOND_HALF - px * CAP_DIAMOND_HALF,
      y - ny * CAP_DIAMOND_HALF - py * CAP_DIAMOND_HALF
    );
    ctx.closePath();
    ctx.fill();
  }
}

function drawRoundRect(  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function sampleBezier(
  x1: number, y1: number,
  cp1x: number, cp1y: number,
  cp2x: number, cp2y: number,
  x2: number, y2: number,
  samples: number
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const mt = 1 - t;
    const x = mt * mt * mt * x1 + 3 * mt * mt * t * cp1x + 3 * mt * t * t * cp2x + t * t * t * x2;
    const y = mt * mt * mt * y1 + 3 * mt * mt * t * cp1y + 3 * mt * t * t * cp2y + t * t * t * y2;
    pts.push({ x, y });
  }
  return pts;
}

// ============================================================
// Main draw function
// ============================================================

function toNodeGeometry(node: DrawNode): NodeGeometry {
  const activeHeaderHeight = SHOW_NODE_LAYER_TEXT ? NODE_HEADER_HEIGHT_WITH_LAYER_TEXT : NODE_HEADER_HEIGHT;
  const headerHeight = getNodeHeaderHeight(node.height, activeHeaderHeight);
  return {
    x: node.x,
    y: node.y,
    width: node.width ?? NODE_WIDTH,
    height: getNodeTotalHeight(node.properties, activeHeaderHeight, node.height),
    headerHeight,
    properties: node.properties,
  };
}

function isLinkSelected(link: DrawLink, sel: DrawLink | null): boolean {
  return (
    !!sel &&
    sel.fromNodeId === link.fromNodeId &&
    sel.toNodeId === link.toNodeId &&
    sel.fromProperty === link.fromProperty &&
    sel.toProperty === link.toProperty
  );
}

function drawNodeHeader(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  nodeColor: string,
  nodeStroke: string,
  nodeStrokeWidth: number,
  headerHeight: number,
  nodeWidth: number = NODE_WIDTH,
): void {
  ctx.fillStyle = nodeColor;
  ctx.strokeStyle = nodeStroke;
  ctx.lineWidth = nodeStrokeWidth;
  ctx.beginPath();
  ctx.rect(x, y, nodeWidth, headerHeight);
  ctx.fill();
  ctx.stroke();
}

export interface DrawGraphResult {
  hitAreas: AnyHitArea[];
}

/**
 * Clears and redraws the entire graph onto ctx.
 *
 * @param ctx    Canvas 2D context (physical pixels).
 * @param cw     Physical canvas width (canvas.width).
 * @param ch     Physical canvas height (canvas.height).
 * @param nodes  Normalised node data.
 * @param links  Normalised link data.
 * @param state  Viewport transform, selection state and colour mode.
 * @param dpr    Device-pixel ratio (window.devicePixelRatio).
 */
export function drawGraph(
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  nodes: DrawNode[],
  links: DrawLink[],
  groups: DrawGroup[] = [],
  state: RenderState,
  dpr: number
): DrawGraphResult {
  const {
    panX,
    panY,
    scale,
    selectedNodeId,
    selectedPropertyName,
    selectedGroupId,
    selectedLink,
    interactionMode,
    resizeTarget,
    linkDrag,
    isLinkDragActive,
    linkEndpointDrag,
    isLinkEndpointDragActive,
    suppressedLink,
    colorMode,
    activePorts,
    nodeAnchorTargetId,
  } = state;
  const theme = getThemeColors(colorMode);
  const hitAreas: AnyHitArea[] = [];

  // Clear with identity transform
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  const renderNodes = nodes.map((node) => {
    const nodeW = node.width ?? NODE_WIDTH;
    const propertyTextWidth = nodeW - PROPERTY_TEXT_PADDING_H - PROPERTY_TEXT_RIGHT_MARGIN;
    return {
      ...node,
      width: nodeW,
      properties: node.properties.map((property) => {
        const layout = computePropertyLayout(ctx, property, propertyTextWidth);
        return {
          ...property,
          height: Math.max(getPropertyHeight(property), layout.height),
          layout,
        };
      }),
    };
  });

  // Apply DPR + pan/zoom transform so all drawing is in world coordinates
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, panX * dpr, panY * dpr);

  // ------------------------------------------------------------------
  // 0. Groups (drawn at the very bottom, below links and nodes)
  // ------------------------------------------------------------------
  for (let idx = 0; idx < groups.length; idx++) {
    const group = groups[idx];
    const groupId = group.id || `__group_${idx}__`;
    const isGroupSelected = selectedGroupId === groupId;
    const gx = group.x;
    const gy = group.y;
    const gw = group.width;
    const gh = group.height;
    const colors = resolveGroupColors(group.color, group.borderColor, theme, colorMode);

    // Background rectangle
    ctx.fillStyle = colors.background;
    ctx.fillRect(gx, gy, gw, gh);

    // Border
    ctx.strokeStyle = isGroupSelected ? theme.linkSelected : colors.border;
    ctx.lineWidth = isGroupSelected ? 2 : 1;
    ctx.strokeRect(gx, gy, gw, gh);

    // Hit area for group border only (so interior clicks pass through as background clicks)
    const borderPoints = [
      { x: gx, y: gy },
      { x: gx + gw, y: gy },
      { x: gx + gw, y: gy + gh },
      { x: gx, y: gy + gh },
      { x: gx, y: gy },
    ];
    hitAreas.push({
      shape: 'polyline',
      points: borderPoints,
      hitRadius: Math.max(6, 6 / scale),
      target: { kind: 'group', groupId },
    });

    // Group label (top-left inside the rectangle)
    if (group.label) {
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = colors.label;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(group.label, gx + 10, gy + 8);

      const labelWidth = ctx.measureText(group.label).width;
      hitAreas.push({
        shape: 'rect',
        x: gx + 8,
        y: gy + 6,
        w: labelWidth + 4,
        h: 18,
        target: { kind: 'group', groupId },
      });
    }
  }

  // Node lookup map
  const nodeMap = new Map<string, DrawNode>();
  for (const node of renderNodes) nodeMap.set(node.id, node);

  const nodesToDraw = [...renderNodes].sort((a, b) => {
    const aSelected = a.id === selectedNodeId;
    const bSelected = b.id === selectedNodeId;
    if (aSelected === bSelected) return 0;
    return aSelected ? 1 : -1;
  });

  // ------------------------------------------------------------------
  // 1. Links (drawn below nodes)
  // ------------------------------------------------------------------
  for (const link of links) {
    const fromNode = nodeMap.get(link.fromNodeId);
    const toNode = nodeMap.get(link.toNodeId);
    if (!fromNode || !toNode) continue;

    // Skip normal drawing for a link whose endpoint is being dragged (drawn in topmost layer instead)
    if (isLinkEndpointDragActive && linkEndpointDrag !== null &&
      linkEndpointDrag.link.fromNodeId === link.fromNodeId &&
      linkEndpointDrag.link.toNodeId === link.toNodeId &&
      linkEndpointDrag.link.fromProperty === link.fromProperty &&
      linkEndpointDrag.link.toProperty === link.toProperty) {
      continue;
    }

    // Skip a link that was just reconnected (suppress until graph data updates to avoid flicker)
    if (suppressedLink !== null &&
      suppressedLink.fromNodeId === link.fromNodeId &&
      suppressedLink.toNodeId === link.toNodeId &&
      suppressedLink.fromProperty === link.fromProperty &&
      suppressedLink.toProperty === link.toProperty) {
      continue;
    }

    const fromGeom = toNodeGeometry(fromNode);
    const toGeom = toNodeGeometry(toNode);
    const ep1 = getEndpointPosition(fromGeom, link.fromProperty, link.fromSide as ConnectionSide, toGeom);
    const ep2 = getEndpointPosition(toGeom, link.toProperty, link.toSide as ConnectionSide, fromGeom);

    const x1 = ep1.x, y1 = ep1.y;
    const x2 = ep2.x, y2 = ep2.y;
    const cx = (x1 + x2) / 2;
    const selected = isLinkSelected(link, selectedLink);

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(cx, y1, cx, y2, x2, y2);
    ctx.strokeStyle = selected ? theme.linkSelected : theme.linkStroke;
    ctx.lineWidth = selected ? 3 : 2;
    ctx.setLineDash(getLineDashPattern(resolveLineStyle(link.lineStyle)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Caps
    const capColor = selected ? theme.linkSelected : theme.linkStroke;
    const capDirX = x2 !== x1 ? Math.sign(x2 - x1) : 1;
    const fromCapType = resolveFromCap(link.fromCap);
    const toCapType = resolveToCap(link.toCap);
    drawLinkCap(ctx, fromCapType, x1, y1, -capDirX, 0, capColor);
    drawLinkCap(ctx, toCapType, x2, y2, capDirX, 0, capColor);

    // Hit area: polyline approximation of the bezier curve
    const pts = sampleBezier(x1, y1, cx, y1, cx, y2, x2, y2, 16);
    hitAreas.push({ shape: 'polyline', points: pts, hitRadius: 6, target: { kind: 'link', link } });
  }

  // ------------------------------------------------------------------
  // 2. Nodes (header + port rows + labels + port circles)
  //    Node rect hit areas are pushed BEFORE port circle hit areas so
  //    that port circles win the reverse-order hit test.
  // ------------------------------------------------------------------
  for (const node of nodesToDraw) {
    const x = node.x;
    const y = node.y;
    const nodeW = node.width ?? NODE_WIDTH;
    const isNodeSelected = selectedNodeId === node.id && !selectedPropertyName;
    const nodeColor = getLayerColor(node.layer, colorMode);
    const nodeStroke = isNodeSelected ? theme.nodeStrokeSelected : theme.nodeStroke;
    const nodeStrokeWidth = isNodeSelected ? 2 : 1;
    const activeHeaderHeight = SHOW_NODE_LAYER_TEXT ? NODE_HEADER_HEIGHT_WITH_LAYER_TEXT : NODE_HEADER_HEIGHT;
    const headerHeight = getNodeHeaderHeight(node.height, activeHeaderHeight);
    const totalHeight = getNodeTotalHeight(node.properties, activeHeaderHeight, node.height);

    // Node hit area covers the full node (header + port rows).
    // Pushed before port row areas so port rows and circles win in reverse-order hit test.
    hitAreas.push({
      shape: 'rect',
      x, y, w: nodeW, h: totalHeight,
      target: { kind: 'node', nodeId: node.id },
    });

    const drawHeaderFirst = !isNodeSelected;
    if (drawHeaderFirst) {
      drawNodeHeader(ctx, x, y, nodeColor, nodeStroke, nodeStrokeWidth, headerHeight, nodeW);
    }

    // ── Property row backgrounds ────────────────────────────────────────
    let propertyRowY = y + headerHeight;
    let selectedRow: { property: DrawProperty; height: number; y: number } | undefined;
    for (const property of node.properties) {
      const ph = getPropertyHeight(property);
      const isPropertySelected = selectedNodeId === node.id && selectedPropertyName === property.name;
      if (isPropertySelected) {
        selectedRow = { property, height: ph, y: propertyRowY };
      } else {
        ctx.fillStyle = theme.portBg;
        ctx.strokeStyle = theme.portBgBorder;
        ctx.lineWidth = 1;
        ctx.fillRect(x, propertyRowY, nodeW, ph);
        ctx.strokeRect(x, propertyRowY, nodeW, ph);

        hitAreas.push({
          shape: 'rect',
          x, y: propertyRowY, w: nodeW, h: ph,
          target: { kind: 'property', nodeId: node.id, propertyName: property.name },
        });
      }
      propertyRowY += ph;
    }

    if (selectedRow) {
      ctx.fillStyle = theme.portRowSelectedBg;
      ctx.strokeStyle = theme.linkSelected;
      ctx.lineWidth = 1;
      ctx.fillRect(x, selectedRow.y, nodeW, selectedRow.height);
      ctx.strokeRect(x, selectedRow.y, nodeW, selectedRow.height);

      hitAreas.push({
        shape: 'rect',
        x, y: selectedRow.y, w: nodeW, h: selectedRow.height,
        target: { kind: 'property', nodeId: node.id, propertyName: selectedRow.property.name },
      });
    }

    if (!drawHeaderFirst) {
      drawNodeHeader(ctx, x, y, nodeColor, nodeStroke, nodeStrokeWidth, headerHeight, nodeW);
    }

    // ── Node labels ─────────────────────────────────────────────────
    ctx.textBaseline = 'alphabetic';

    if (SHOW_NODE_LAYER_TEXT) {
      // Layer text near top-left; node label positioned for the taller header
      ctx.font = '9px sans-serif';
      ctx.fillStyle = theme.layerText;
      ctx.textAlign = 'left';
      ctx.fillText(node.layer, x + 6, y + 12);
      ctx.font = '12px sans-serif';
      ctx.fillStyle = theme.nodeLabel;
      ctx.textAlign = 'center';
      ctx.fillText(node.label, x + nodeW / 2, y + (headerHeight > 32 ? headerHeight / 2 + 10 : 38));
    } else {
      // No layer text: node label vertically centered in the header
      ctx.font = '12px sans-serif';
      ctx.fillStyle = theme.nodeLabel;
      ctx.textAlign = 'center';
      ctx.fillText(node.label, x + nodeW / 2, y + headerHeight / 2 + 4);
    }

    // ── Port circles + labels ────────────────────────────────────────
    // Build a fast lookup map for active ports on this node
    const activePortMap = new Map<string, DrawPort>();
    for (const ap of activePorts) {
      if (ap.nodeId === node.id) {
        activePortMap.set(ap.propertyName, ap);
      }
    }

    let cumulY = 0;
    for (const property of node.properties) {
      const ph = getPropertyHeight(property);
      const propertyTop = y + headerHeight + cumulY;
      const activePort = activePortMap.get(property.name);
      const showPort = !!activePort;
      const portCX = activePort?.side === 'right' ? x + nodeW : x;

      // Circle (only when an active port entry exists for this property)
      const portCY = propertyTop + ph / 2;
      if (showPort) {
        ctx.beginPath();
        ctx.arc(portCX, portCY, PORT_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = activePort!.isSelected ? theme.portCircleSelected : theme.portCircle;
        ctx.fill();
        ctx.strokeStyle = activePort!.isSelected ? theme.portCircleSelected : '#444';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const layout = (property as DrawProperty & { layout?: PropertyLayout }).layout;
      const labelLines = layout?.labelLines ?? [property.label];
      const descriptionLines = layout?.descriptionLines ?? (property.description ? [property.description] : []);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = (property.invalidPrivate || property.invalidParam) ? '#e05050' : theme.portLabel;
      ctx.font = '10px sans-serif';
      let textY = propertyTop + PROPERTY_TEXT_PADDING_V;
      for (const line of labelLines) {
        ctx.fillText(line, x + PROPERTY_TEXT_PADDING_H, textY);
        textY += PROPERTY_LABEL_LINE_HEIGHT;
      }

      if (descriptionLines.length > 0) {
        textY += 4;
        ctx.font = '9px sans-serif';
        ctx.fillStyle = theme.portDesc;
        for (const line of descriptionLines) {
          ctx.fillText(line, x + PROPERTY_TEXT_PADDING_H, textY);
          textY += PROPERTY_DESC_LINE_HEIGHT;
        }
      }

      // Port circle hit area (only when visible)
      if (showPort) {
        hitAreas.push({
          shape: 'circle',
          cx: portCX, cy: portCY, r: Math.max(PORT_RADIUS + 3, 8),
          target: { kind: 'port', nodeId: node.id, propertyName: property.name },
        });
      }

      cumulY += ph;
    }

    // ── Node-anchor port circle (via activePorts '__node__' entry) ────────
    const nodeAnchorPort = activePortMap.get('__node__');
    if (nodeAnchorPort) {
      const anchorCX = nodeAnchorPort.side === 'right' ? x + nodeW : x;
      const anchorCY = y + activeHeaderHeight / 2;
      ctx.beginPath();
      ctx.arc(anchorCX, anchorCY, PORT_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = nodeAnchorPort.isSelected ? theme.portCircleSelected : theme.portCircle;
      ctx.fill();
      ctx.strokeStyle = nodeAnchorPort.isSelected ? theme.portCircleSelected : '#444';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Hit area for node-anchor port — pushed after node rect so it wins in reverse-order hit test
      hitAreas.push({
        shape: 'circle',
        cx: anchorCX, cy: anchorCY, r: Math.max(PORT_RADIUS + 3, 8),
        target: { kind: 'port', nodeId: node.id, propertyName: '__node__' },
      });
    }
  }

  // ------------------------------------------------------------------
  // 2.5. Selected-link endpoint handles (drawn above nodes)
  // ------------------------------------------------------------------
  if (selectedLink && !isLinkEndpointDragActive) {
    const selFromNode = nodeMap.get(selectedLink.fromNodeId);
    const selToNode = nodeMap.get(selectedLink.toNodeId);
    if (selFromNode && selToNode) {
      const selFromGeom = toNodeGeometry(selFromNode);
      const selToGeom = toNodeGeometry(selToNode);
      const ep1 = getEndpointPosition(selFromGeom, selectedLink.fromProperty, selectedLink.fromSide as ConnectionSide, selToGeom);
      const ep2 = getEndpointPosition(selToGeom, selectedLink.toProperty, selectedLink.toSide as ConnectionSide, selFromGeom);
      const handleR = PORT_RADIUS + 1;

      ctx.fillStyle = theme.portCircleSelected;
      ctx.strokeStyle = theme.portCircleSelected;
      ctx.lineWidth = 1;
      for (const ep of [ep1, ep2]) {
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, handleR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Hit areas for handles – pushed after port hit areas, so they win in reverse-order lookup
      hitAreas.push({
        shape: 'circle',
        cx: ep1.x, cy: ep1.y, r: handleR + 3,
        target: { kind: 'link-endpoint', link: selectedLink, end: 'from' },
      });
      hitAreas.push({
        shape: 'circle',
        cx: ep2.x, cy: ep2.y, r: handleR + 3,
        target: { kind: 'link-endpoint', link: selectedLink, end: 'to' },
      });
    }
  }

  // ------------------------------------------------------------------
  // 3. Link-drag preview (topmost layer)
  // ------------------------------------------------------------------
  if (linkDrag && isLinkDragActive) {
    const fromNode = nodeMap.get(linkDrag.fromNodeId);
    if (fromNode) {
      const fromGeom = toNodeGeometry(fromNode);
      const ep = getEndpointPosition(fromGeom, linkDrag.fromProperty, linkDrag.fromSide);
      const x1 = ep.x;
      const y1 = ep.y;
      const x2 = linkDrag.currentX;
      const y2 = linkDrag.currentY;
      const cx = (x1 + x2) / 2;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(cx, y1, cx, y2, x2, y2);
      ctx.strokeStyle = theme.linkSelected;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Link-endpoint drag preview
  if (linkEndpointDrag && isLinkEndpointDragActive) {
    // Recompute the fixed endpoint from renderNodes each frame so it always
    // aligns with the actual bezier endpoint (renderNodes may have updated
    // property heights from text-layout, which can differ from the pre-stored fixedX/Y).
    const fixedEnd = linkEndpointDrag.end === 'from' ? 'to' : 'from';
    const fixedNodeId = fixedEnd === 'from' ? linkEndpointDrag.link.fromNodeId : linkEndpointDrag.link.toNodeId;
    const fixedProperty = fixedEnd === 'from' ? linkEndpointDrag.link.fromProperty : linkEndpointDrag.link.toProperty;
    const fixedSide = (fixedEnd === 'from' ? linkEndpointDrag.link.fromSide : linkEndpointDrag.link.toSide) as ConnectionSide;
    const draggedNodeId = linkEndpointDrag.end === 'from' ? linkEndpointDrag.link.fromNodeId : linkEndpointDrag.link.toNodeId;
    const fixedNode = nodeMap.get(fixedNodeId);
    const draggedNode = nodeMap.get(draggedNodeId);
    let x1: number, y1: number;
    if (fixedNode) {
      const fixedGeom = toNodeGeometry(fixedNode);
      const draggedGeom = draggedNode ? toNodeGeometry(draggedNode) : undefined;
      const ep = getEndpointPosition(fixedGeom, fixedProperty, fixedSide, draggedGeom);
      x1 = ep.x;
      y1 = ep.y;
    } else {
      x1 = linkEndpointDrag.fixedX;
      y1 = linkEndpointDrag.fixedY;
    }
    const x2 = linkEndpointDrag.currentX;
    const y2 = linkEndpointDrag.currentY;
    const cx = (x1 + x2) / 2;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(cx, y1, cx, y2, x2, y2);
    ctx.strokeStyle = theme.linkSelected;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw the fixed endpoint handle
    ctx.beginPath();
    ctx.arc(x1, y1, PORT_RADIUS + 1, 0, Math.PI * 2);
    ctx.fillStyle = theme.linkSelected;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
  }

  // ------------------------------------------------------------------
  // 4. Resize handles (in resize mode)
  // ------------------------------------------------------------------
  if (interactionMode === 'resize' && resizeTarget) {
    const rx = resizeTarget.x;
    const ry = resizeTarget.y;
    const rw = resizeTarget.width;
    const rh = resizeTarget.height;

    // Bounding box border
    ctx.save();
    ctx.strokeStyle = theme.linkSelected;
    ctx.lineWidth = 1.5 / scale;
    ctx.setLineDash([4 / scale, 3 / scale]);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();

    // 8 handle positions
    const cornerRadius = 5 / scale;
    const edgeSize = 8 / scale;
    const edgeHalf = edgeSize / 2;

    const handles: Array<{
      kind: ResizeHandleKind;
      isCorner: boolean;
      cx: number;
      cy: number;
    }> = [
      { kind: 'nw', isCorner: true, cx: rx, cy: ry },
      { kind: 'n', isCorner: false, cx: rx + rw / 2, cy: ry },
      { kind: 'ne', isCorner: true, cx: rx + rw, cy: ry },
      { kind: 'e', isCorner: false, cx: rx + rw, cy: ry + rh / 2 },
      { kind: 'se', isCorner: true, cx: rx + rw, cy: ry + rh },
      { kind: 's', isCorner: false, cx: rx + rw / 2, cy: ry + rh },
      { kind: 'sw', isCorner: true, cx: rx, cy: ry + rh },
      { kind: 'w', isCorner: false, cx: rx, cy: ry + rh / 2 },
    ];

    for (const h of handles) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = theme.linkSelected;
      ctx.lineWidth = 1.5 / scale;

      if (h.isCorner) {
        ctx.beginPath();
        ctx.arc(h.cx, h.cy, cornerRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Hit area for circle handle
        hitAreas.push({
          shape: 'circle',
          cx: h.cx,
          cy: h.cy,
          r: Math.max(cornerRadius + 3 / scale, 8 / scale),
          target: { kind: 'resize-handle', handle: h.kind },
        });
      } else {
        ctx.beginPath();
        ctx.fillRect(h.cx - edgeHalf, h.cy - edgeHalf, edgeSize, edgeSize);
        ctx.strokeRect(h.cx - edgeHalf, h.cy - edgeHalf, edgeSize, edgeSize);

        // Hit area for rect handle
        hitAreas.push({
          shape: 'rect',
          x: h.cx - edgeHalf - 2 / scale,
          y: h.cy - edgeHalf - 2 / scale,
          w: edgeSize + 4 / scale,
          h: edgeSize + 4 / scale,
          target: { kind: 'resize-handle', handle: h.kind },
        });
      }
    }
  }

  // Reset transform
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  return { hitAreas };
}
