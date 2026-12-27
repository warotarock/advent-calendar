import { NODE_WIDTH, ConnectionSide } from "./graph-layout";
import { GraphLink, GraphNode, NodeProperty, PortDirection } from "./dto";

// ============================================================
// Normalisation helpers
// ============================================================

export type GraphNodeProperty = keyof GraphNode;
export type GraphLinkProperty = keyof GraphLink;
export type NodePropertyKey = keyof NodeProperty;

function normalizeNumber(
  value: number | string | undefined,
  defaultValue: number,
): number {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;
  return Number.isFinite(num) ? num : defaultValue;
}

function normalizeString(
  value: string | undefined,
  defaultValue: string,
): string {
  return value != null && value !== "" ? value : defaultValue;
}

function hasValue<T extends object, K extends keyof T>(
  obj: T,
  property: K,
): boolean {
  const value = obj[property];
  if (value == null) return false;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

// ============================================================
// Proxy classes (normalise dto for sidebar UI and drag logic)
// ============================================================

export class GraphPropertyProxy {
  constructor(private property: NodeProperty) {}

  get name() {
    return normalizeString(this.property.name, "");
  }
  get label() {
    return normalizeString(this.property.label, this.property.name);
  }
  get description() {
    return normalizeString(this.property.description, "");
  }
  get direction(): PortDirection {
    return this.property.direction || "in";
  }
  get width() {
    return normalizeNumber(this.property.width, NODE_WIDTH);
  }
  get height() {
    return normalizeNumber(this.property.height, 24);
  }
  get invalidPrivate() {
    return this.property.invalidPrivate === true;
  }
  get invalidParam() {
    return this.property.invalidParam === true;
  }
  has(key: NodePropertyKey) {
    return hasValue(this.property, key);
  }
}

export class GraphNodeProxy {
  constructor(private node: GraphNode) {}

  get id() {
    return normalizeString(this.node.id, "");
  }
  get label() {
    return normalizeString(this.node.label, "");
  }
  get layer() {
    return normalizeString(this.node.layer, "");
  }
  get x() {
    return normalizeNumber(this.node.x, 0);
  }
  get y() {
    return normalizeNumber(this.node.y, 0);
  }
  get width() {
    return this.node.width !== undefined ? normalizeNumber(this.node.width, NODE_WIDTH) : undefined;
  }
  get height() {
    return this.node.height !== undefined ? normalizeNumber(this.node.height, 0) : undefined;
  }
  get properties() {
    if (!Array.isArray(this.node.properties)) return [];
    return this.node.properties.map((p) => new GraphPropertyProxy(p));
  }
  get privatePropertyNames(): string[] {
    return Array.isArray(this.node.privatePropertyNames) ? this.node.privatePropertyNames : [];
  }
  get raw() {
    return this.node;
  }

  setPositions(x: number, y: number) {
    this.raw.x = x;
    this.raw.y = y;
  }

  setRect(x: number, y: number, width?: number, height?: number) {
    this.raw.x = x;
    this.raw.y = y;
    if (width !== undefined) this.raw.width = width;
    if (height !== undefined) this.raw.height = height;
  }

  has(property: GraphNodeProperty) {
    return hasValue(this.node, property);
  }
}

export class GraphGroupProxy {
  constructor(private group: import("./dto").GraphGroup, private index: number) {}

  get id() {
    return this.group.id || `__group_${this.index}__`;
  }
  get label() {
    return normalizeString(this.group.label, "");
  }
  get x() {
    return normalizeNumber(this.group.x, 0);
  }
  get y() {
    return normalizeNumber(this.group.y, 0);
  }
  get width() {
    return normalizeNumber(this.group.width, 200);
  }
  get height() {
    return normalizeNumber(this.group.height, 150);
  }
  get color() {
    return this.group.color;
  }
  get borderColor() {
    return this.group.borderColor;
  }
  get raw() {
    return this.group;
  }

  setPositions(x: number, y: number) {
    this.raw.x = x;
    this.raw.y = y;
  }

  setRect(x: number, y: number, width: number, height: number) {
    this.raw.x = x;
    this.raw.y = y;
    this.raw.width = width;
    this.raw.height = height;
  }
}

export class GraphLinkProxy {
  constructor(private link: GraphLink) {}

  get fromNodeId() {
    return normalizeString(this.link.fromNodeId, "");
  }
  get toNodeId() {
    return normalizeString(this.link.toNodeId, "");
  }
  get fromProperty() {
    return normalizeString(this.link.fromProperty, "");
  }
  get toProperty() {
    return normalizeString(this.link.toProperty, "");
  }
  get fromAccessor() {
    return this.link.fromAccessor ?? '';
  }
  get toAccessor() {
    return this.link.toAccessor ?? '';
  }
  get fromSide() {
    return normalizeString(this.link.fromSide, "") as ConnectionSide | "";
  }
  get toSide() {
    return normalizeString(this.link.toSide, "") as ConnectionSide | "";
  }
  get fromCap() {
    return this.link.fromCap ?? '';
  }
  get toCap() {
    return this.link.toCap ?? '';
  }
  get lineStyle() {
    return this.link.lineStyle ?? '';
  }
  has(property: GraphLinkProperty) {
    return hasValue(this.link, property);
  }
}
