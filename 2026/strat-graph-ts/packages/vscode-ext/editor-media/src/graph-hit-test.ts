// ============================================================
// Hit-testing types
// ============================================================

import { DrawLink, ResizeHandleKind } from "./graph-drawing";

export type HitTarget =
  | { kind: 'node'; nodeId: string }
  | { kind: 'property'; nodeId: string; propertyName: string }
  | { kind: 'port'; nodeId: string; propertyName: string }
  | { kind: 'link'; link: DrawLink }
  | { kind: 'link-endpoint'; link: DrawLink; end: 'from' | 'to' }
  | { kind: 'group'; groupId: string }
  | { kind: 'resize-handle'; handle: ResizeHandleKind };

export interface RectHitArea {
  shape: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  target: HitTarget;
}

export interface CircleHitArea {
  shape: 'circle';
  cx: number;
  cy: number;
  r: number;
  target: HitTarget;
}

export interface PolylineHitArea {
  shape: 'polyline';
  points: Array<{ x: number; y: number }>;
  hitRadius: number;
  target: HitTarget;
}

export type AnyHitArea = RectHitArea | CircleHitArea | PolylineHitArea;

// ============================================================
// Hit testing
// ============================================================

/**
 * Returns the distance from point (px, py) to the line segment defined by (ax, ay)-(bx, by).
 */
function distPointToSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Returns the topmost HitTarget at the given world-space position, or null if
 * nothing is hit. Items pushed later into the array take precedence (port
 * circles are pushed after property row rects so they have higher priority).
 */
export function hitTest(
  hitAreas: AnyHitArea[],
  worldX: number,
  worldY: number
): HitTarget | null {
  for (let i = hitAreas.length - 1; i >= 0; i--) {
    const area = hitAreas[i];
    if (area.shape === 'circle') {
      if (Math.hypot(worldX - area.cx, worldY - area.cy) <= area.r) {
        return area.target;
      }
    } else if (area.shape === 'rect') {
      if (
        worldX >= area.x && worldX <= area.x + area.w &&
        worldY >= area.y && worldY <= area.y + area.h
      ) {
        return area.target;
      }
    } else {
      // polyline
      const pts = area.points;
      for (let j = 0; j < pts.length - 1; j++) {
        if (distPointToSegment(worldX, worldY, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y) <= area.hitRadius) {
          return area.target;
        }
      }
    }
  }
  return null;
}
