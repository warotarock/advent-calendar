import { LitElement, html, css } from "lit";
import {
  NODE_WIDTH,
  NODE_HEADER_HEIGHT,
  getNodeHeaderHeight,
  getNodeTotalHeight,
  getGraphBounds,
  getEndpointPosition,
  getCumulativePropertyHeight,
  getPropertyWidth,
  getPropertyHeight,
  ConnectionSide,
  NodeGeometry,
} from "./graph-layout";
import {
  drawGraph,
} from "./canvasRenderer";
import { GraphNodeProxy, GraphLinkProxy, GraphGroupProxy } from "./dto-proxy";
import { EditorError, GraphData, GraphGroup, GraphLink, GraphNode } from "./dto";
import { DrawGroup, DrawNode, DrawPort, DrawProperty, DrawLink, LinkDragState, LinkEndpointDragState, RenderState, EditorInteractionMode, ResizeHandleKind, ResizeTargetRect } from "./graph-drawing";
import { AnyHitArea, HitTarget, hitTest } from "./graph-hit-test";

// ============================================================
// VS Code API stub
// ============================================================

interface VSCodeApi {
  postMessage(message: unknown): void;
}

// ============================================================
// LitElement app
// ============================================================

class NodeEditorApp extends LitElement {
  static properties = {
    graphData: { type: Object },
    selectedNodeId: { type: String },
    selectedPropertyName: { type: String },
    selectedGroupId: { type: String },
    interactionMode: { type: String },
    selectedLink: { type: Object },
    errors: { type: Array },
    isErrorListOpen: { type: Boolean },
    panX: { type: Number },
    panY: { type: Number },
    scale: { type: Number },
    colorMode: { type: String },
  };

  static styles = css`
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      font-family: sans-serif;
      --ned-bg: #1e1e1e;
      --ned-fg: #ddd;
      --ned-canvas-bg: radial-gradient(circle at 20% 20%, #2a2a2a, #161616 60%);
      --ned-toolbar-bg: #252525;
      --ned-border: #333;
      --ned-btn-bg: #2a2a2a;
      --ned-btn-fg: #ddd;
      --ned-btn-border: #555;
      --ned-btn-hover: #3a3a3a;
      --ned-status-err: #f48771;
      background: var(--ned-bg);
      color: var(--ned-fg);
    }
    :host(.light-mode) {
      --ned-bg: #f5f5f5;
      --ned-fg: #333;
      --ned-canvas-bg: radial-gradient(circle at 20% 20%, #f0f0f0, #e0e0e0 60%);
      --ned-toolbar-bg: #eeeeee;
      --ned-border: #ccc;
      --ned-btn-bg: #e8e8e8;
      --ned-btn-fg: #333;
      --ned-btn-border: #aaa;
      --ned-btn-hover: #d0d0d0;
      --ned-status-err: #d32f2f;
    }
    #app {
      width: 100%;
      height: 100%;
      position: relative;
    }
    #canvas {
      display: block;
      background: var(--ned-canvas-bg);
      width: 100%;
      height: 100%;
      touch-action: none;
      cursor: default;
    }
    #toolbar {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: 6px;
      border: none;
      background: var(--ned-toolbar-bg);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
    }
    #errorToggleBtn {
      color: var(--ned-status-err);
      font-weight: bold;
    }
    #errorToggleBtn.open {
      background: var(--ned-btn-hover);
    }
    #errorPanel {
      position: absolute;
      top: 46px;
      right: 8px;
      z-index: 2;
      width: min(420px, calc(100vw - 16px));
      max-height: min(320px, calc(100vh - 60px));
      overflow-y: auto;
      background: var(--ned-toolbar-bg);
      border: 1px solid var(--ned-status-err);
      border-radius: 6px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
      padding: 8px;
      box-sizing: border-box;
    }
    .error-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .error-item {
      font-size: 12px;
      line-height: 1.4;
      padding: 6px 8px;
      border-radius: 4px;
      background: var(--ned-bg);
      border: 1px solid var(--ned-border);
      color: var(--ned-fg);
      word-break: break-word;
    }
    .error-line {
      display: inline-block;
      font-family: monospace;
      font-weight: bold;
      color: var(--ned-status-err);
      margin-right: 6px;
    }
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      background: transparent;
      color: var(--ned-btn-fg);
      border-radius: 4px;
      padding: 4px 8px;
      font-size: 13px;
      cursor: pointer;
    }
    button:hover {
      background: var(--ned-btn-hover);
    }
  `;

  // Reactive properties
  vscode: VSCodeApi;
  graphData: GraphData;
  selectedNodeId: string;
  selectedPropertyName: string;
  selectedGroupId: string;
  interactionMode: EditorInteractionMode;
  selectedLink: GraphLink | null;
  errors: EditorError[];
  isErrorListOpen: boolean;
  panX: number;
  panY: number;
  scale: number;
  colorMode: string;

  // Interaction state (non-reactive, managed imperatively)
  draggingNodeId: string | null;
  isDragActive: boolean;
  dragStartX: number;
  dragStartY: number;
  dragOffsetX: number;
  dragOffsetY: number;

  // Group drag state
  draggingGroupId: string | null = null;
  isGroupDragActive: boolean = false;
  dragGroupStartX: number = 0;
  dragGroupStartY: number = 0;
  dragGroupOffsetX: number = 0;
  dragGroupOffsetY: number = 0;

  // Resize interaction state
  resizingHandle: ResizeHandleKind | null = null;
  isResizeActive: boolean = false;
  resizeStartRect: { x: number; y: number; width: number; height: number } | null = null;
  resizeStartPointer: { x: number; y: number } | null = null;
  resizeCurrentRect: { x: number; y: number; width: number; height: number } | null = null;
  resizeTargetInfo: {
    type: 'group' | 'node' | 'property';
    id: string;
    subId?: string;
    hasInitialWidth?: boolean;
    hasInitialHeight?: boolean;
  } | null = null;
  _pendingModeToggle: { kind: 'node'; nodeId: string } | { kind: 'group'; groupId: string } | { kind: 'property'; nodeId: string; propertyName: string } | null = null;

  isPanning: boolean;
  panStartX: number;
  panStartY: number;
  linkDrag: {
    fromNodeId: string;
    fromProperty: string;
    fromAccessor: string;
    fromSide: 'left' | 'right';
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null;
  isLinkDragActive: boolean;

  // Link-endpoint reconnect drag state
  linkEndpointDrag: LinkEndpointDragState | null;
  isLinkEndpointDragActive: boolean;

  // Hover state (non-reactive, drives port visibility)
  hoveredNodeId: string;
  hoveredPropertyName: string;
  hoveredSide: 'left' | 'right' | null;
  /** Node id highlighted as a node-anchor drop target during link-endpoint drag */
  _hoveredNodeAnchorId: string = '';
  _hoveredNodeAnchorSide: 'left' | 'right' | null = null;

  // Canvas state
  _hitAreas: AnyHitArea[] = [];
  _rafPending = false;
  _drawRetryCount = 0;
  readonly _MAX_DRAW_RETRIES = 20;

  // Pending link selection after a reconnect (resolved on next graph data update)
  _pendingSelectLink: { fromNodeId: string; fromProperty: string; toNodeId: string; toProperty: string } | null = null;

  // Link suppressed from drawing until the graph data update arrives (prevents flicker after reconnect)
  _suppressedLink: DrawLink | null = null;

  // New link drawn optimistically after a reconnect, until graph data confirms it
  _optimisticLink: DrawLink | null = null;

  readonly _boundOnKeyDown: (e: KeyboardEvent) => void;

  constructor() {
    super();
    this.vscode = (
      window as unknown as { acquireVsCodeApi: () => VSCodeApi }
    ).acquireVsCodeApi();
    this.graphData = { nodes: [], links: [] };
    this.selectedNodeId = "";
    this.selectedPropertyName = "";
    this.selectedGroupId = "";
    this.interactionMode = 'default';
    this.selectedLink = null;
    this.errors = [];
    this.isErrorListOpen = false;
    this.panX = 0;
    this.panY = 0;
    this.scale = 1;
    this.colorMode =
      (window as unknown as { __stratGraphColorMode?: string })
        .__stratGraphColorMode === "light"
        ? "light"
        : "dark";
    this.draggingNodeId = null;
    this.isDragActive = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.dragOffsetX = 0;
    this.dragOffsetY = 0;
    this.isPanning = false;
    this.panStartX = 0;
    this.panStartY = 0;
    this.linkDrag = null;
    this.isLinkDragActive = false;
    this.linkEndpointDrag = null;
    this.isLinkEndpointDragActive = false;
    this.hoveredNodeId = '';
    this.hoveredPropertyName = '';
    this.hoveredSide = null;
    this._boundOnKeyDown = this._onKeyDown.bind(this);

    window.addEventListener("message", (event: MessageEvent) => {
      const message = event.data as {
        type: string;
        graphData?: GraphData;
        errors?: EditorError[];
        status?: string;
        message?: string;
      };
      if (message.type === "update") {
        this.graphData = message.graphData || { nodes: [], links: [] };
        this.errors = Array.isArray(message.errors) ? message.errors : [];
        if (this.errors.length === 0) {
          this.isErrorListOpen = false;
        }
        const nodes = this.graphData.nodes || [];
        if (nodes.length === 0) {
          this.panX = 0;
          this.panY = 0;
          this.scale = 1;
        }
        // Resolve pending link selection from a reconnect operation
        if (this._pendingSelectLink) {
          const p = this._pendingSelectLink;
          this.selectedLink = this.graphData.links.find(l =>
            l.fromNodeId === p.fromNodeId && l.fromProperty === p.fromProperty &&
            l.toNodeId === p.toNodeId && l.toProperty === p.toProperty
          ) ?? null;
          this._pendingSelectLink = null;
          this._suppressedLink = null;
          this._optimisticLink = null;
        }
        this.clampPan();
        this.requestUpdate();
      } else if (message.type === "error") {
        this.graphData = { nodes: [], links: [] };
        this.errors = Array.isArray(message.errors) && message.errors.length > 0
          ? message.errors
          : [{ message: message.message || "Parser error" }];
        this.isErrorListOpen = true;
        this.selectedNodeId = "";
        this.requestUpdate();
      }
    });

    window.addEventListener("resize", () => this.requestUpdate());

    this.addEventListener("node-action", (event: Event) => {
      const detail = (event as CustomEvent).detail;
      this.vscode.postMessage(detail);
    });

    setTimeout(() => {
      this.vscode.postMessage({ type: "ready" });
    }, 0);
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("keydown", this._boundOnKeyDown);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("keydown", this._boundOnKeyDown);
  }

  // ── Lit lifecycle ─────────────────────────────────────────────────

  render() {
    const hasErrors = this.errors.length > 0;
    return html`
      <div id="app">
        <div id="toolbar">
          <button @click=${this.onReload} title="再読込" aria-label="再読込">↻</button>
          <button @click=${this.onToggleColorMode} title="カラーモード切替" aria-label="カラーモード切替">
            ☀
          </button>
          ${hasErrors
            ? html`
                <button
                  id="errorToggleBtn"
                  class=${this.isErrorListOpen ? "open" : ""}
                  @click=${this.onToggleErrorList}
                  title="エラー一覧を表示/非表示"
                  aria-label="エラー一覧を表示/非表示"
                  aria-expanded=${String(this.isErrorListOpen)}
                >
                  ！
                </button>
              `
            : ""}
        </div>
        ${hasErrors && this.isErrorListOpen
          ? html`
              <div id="errorPanel" role="region" aria-label="エラー一覧">
                <ul class="error-list">
                  ${this.errors.map(
                    (err) => html`
                      <li class="error-item">
                        ${err.line !== undefined
                          ? html`<span class="error-line">L${err.line}</span>`
                          : ""}
                        <span>${err.message}</span>
                      </li>
                    `,
                  )}
                </ul>
              </div>
            `
          : ""}
        <canvas
          id="canvas"
          @pointerdown=${this.onPointerDown}
          @pointermove=${this.onPointerMove}
          @pointerup=${this.onPointerUp}
          @pointercancel=${this.onPointerCancel}
          @mouseleave=${this.onMouseLeave}
          @wheel=${this.onWheel}
        ></canvas>
      </div>
    `;
  }

  onToggleErrorList = () => {
    this.isErrorListOpen = !this.isErrorListOpen;
  };

  updated(changedProperties: Map<string, unknown>) {
    if (changedProperties.has("colorMode")) {
      this.classList.toggle("light-mode", this.colorMode === "light");
    }
    this._scheduleDraw();
  }

  // ── Canvas drawing ────────────────────────────────────────────────

  /**
   * Schedules a canvas redraw via requestAnimationFrame.
   * The `_rafPending` flag ensures at most one pending frame at a time, making
   * it safe to call from high-frequency events (mousemove, wheel, etc.).
   */
  _scheduleDraw() {
    if (!this._rafPending) {
      this._rafPending = true;
      requestAnimationFrame(() => {
        this._rafPending = false;
        this._drawCanvas();
      });
    }
  }

  _drawCanvas() {
    const canvasEl = this.shadowRoot?.getElementById(
      "canvas",
    ) as HTMLCanvasElement | null;
    if (!canvasEl) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = canvasEl.clientWidth;
    const cssHeight = canvasEl.clientHeight;

    if (cssWidth <= 0 || cssHeight <= 0) {
      // Canvas is not yet laid out. Retry for up to _MAX_DRAW_RETRIES frames so
      // the first frame after attachment renders correctly, but bail out after
      // that to avoid an infinite loop if the element stays hidden.
      if (this._drawRetryCount < this._MAX_DRAW_RETRIES) {
        this._drawRetryCount++;
        requestAnimationFrame(() => this._drawCanvas());
      }
      return;
    }
    this._drawRetryCount = 0;

    // Resize backing store to match physical pixels
    const physW = Math.round(cssWidth * dpr);
    const physH = Math.round(cssHeight * dpr);
    if (canvasEl.width !== physW || canvasEl.height !== physH) {
      canvasEl.width = physW;
      canvasEl.height = physH;
    }

    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;

    // Build normalised draw data from proxy objects
    const drawNodes: DrawNode[] = this.graphData.nodes.map((n) => {
      const p = new GraphNodeProxy(n);
      return {
        id: p.id,
        label: p.label,
        layer: p.layer,
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
        properties: p.properties.map(
          (property): DrawProperty => ({
            name: property.name,
            label: property.label,
            description: property.description,
            direction: property.direction,
            width: property.width,
            height: property.height,
            ...(property.invalidPrivate ? { invalidPrivate: true } : {}),
            ...(property.invalidParam ? { invalidParam: true } : {}),
          }),
        ),
      };
    });

    const drawLinks: DrawLink[] = this.graphData.links.map((l) => {
      const p = new GraphLinkProxy(l);
      return {
        fromNodeId: p.fromNodeId,
        toNodeId: p.toNodeId,
        fromProperty: p.fromProperty,
        toProperty: p.toProperty,
        fromSide: p.fromSide,
        toSide: p.toSide,
        fromCap: p.fromCap,
        toCap: p.toCap,
        lineStyle: p.lineStyle,
      };
    });
    // Inject optimistic new link while waiting for graph data to confirm the reconnect
    if (this._optimisticLink) {
      drawLinks.push(this._optimisticLink);
    }

    const selLink: DrawLink | null = this._optimisticLink ?? (this.selectedLink
      ? (() => {
          const p = new GraphLinkProxy(this.selectedLink);
          return {
            fromNodeId: p.fromNodeId,
            toNodeId: p.toNodeId,
            fromProperty: p.fromProperty,
            toProperty: p.toProperty,
            fromSide: p.fromSide,
            toSide: p.toSide,
          };
        })()
      : null);

    const linkDragState: LinkDragState | null = this.linkDrag
      ? {
          fromNodeId: this.linkDrag.fromNodeId,
          fromProperty: this.linkDrag.fromProperty,
          fromSide: this.linkDrag.fromSide,
          currentX: this.linkDrag.currentX,
          currentY: this.linkDrag.currentY,
        }
      : null;

    // Compute active ports
    const activePorts: DrawPort[] = [];
    if (this.linkDrag) {
      // During link drag: only show the drag source port
      activePorts.push({
        nodeId: this.linkDrag.fromNodeId,
        propertyName: this.linkDrag.fromProperty,
        side: this.linkDrag.fromSide,
        isSelected: true,
      });
    } else if (this.linkEndpointDrag && this.isLinkEndpointDragActive) {
      // During endpoint reconnect drag: show the hovered port as a potential target
      if (this.hoveredNodeId && this.hoveredPropertyName && this.hoveredSide) {
        activePorts.push({
          nodeId: this.hoveredNodeId,
          propertyName: this.hoveredPropertyName,
          side: this.hoveredSide,
          isSelected: false,
        });
      }
      // Also show node-anchor indicator when hovering over a node header
      if (this._hoveredNodeAnchorId && this._hoveredNodeAnchorSide) {
        activePorts.push({
          nodeId: this._hoveredNodeAnchorId,
          propertyName: '__node__',
          side: this._hoveredNodeAnchorSide,
          isSelected: false,
        });
      }
    } else {
      // Normal: hovered port only
      if (this.hoveredNodeId && this.hoveredPropertyName && this.hoveredSide) {
        activePorts.push({
          nodeId: this.hoveredNodeId,
          propertyName: this.hoveredPropertyName,
          side: this.hoveredSide,
          isSelected: false,
        });
      }
      // Node-anchor port during normal hover (enables link-drag from node header)
      if (this._hoveredNodeAnchorId && this._hoveredNodeAnchorSide) {
        activePorts.push({
          nodeId: this._hoveredNodeAnchorId,
          propertyName: '__node__',
          side: this._hoveredNodeAnchorSide,
          isSelected: false,
        });
      }
    }

    const resizeTarget = this.computeResizeTargetRect();

    const state: RenderState = {
      panX: this.panX,
      panY: this.panY,
      scale: this.scale,
      selectedNodeId: this.selectedNodeId,
      selectedPropertyName: this.selectedPropertyName,
      selectedGroupId: this.selectedGroupId,
      interactionMode: this.interactionMode,
      resizeTarget,
      selectedLink: selLink,
      linkDrag: linkDragState,
      isLinkDragActive: this.isLinkDragActive,
      linkEndpointDrag: this.linkEndpointDrag,
      isLinkEndpointDragActive: this.isLinkEndpointDragActive,
      suppressedLink: this._suppressedLink,
      colorMode: this.colorMode,
      activePorts,
      nodeAnchorTargetId: this.isLinkEndpointDragActive ? this._hoveredNodeAnchorId : '',
    };

    const drawGroups: DrawGroup[] = (this.graphData.groups || []).map((g) => ({
      id: g.id,
      label: g.label || '',
      x: typeof g.x === 'number' ? g.x : Number(g.x) || 0,
      y: typeof g.y === 'number' ? g.y : Number(g.y) || 0,
      width: typeof g.width === 'number' ? g.width : Number(g.width) || 200,
      height: typeof g.height === 'number' ? g.height : Number(g.height) || 150,
      color: g.color,
      borderColor: g.borderColor,
    }));

    const result = drawGraph(
      ctx,
      physW,
      physH,
      drawNodes,
      drawLinks,
      drawGroups,
      state,
      dpr,
    );
    this._hitAreas = result.hitAreas;
  }

  // ── Coordinate conversion ─────────────────────────────────────────

  toWorldPosition(event: MouseEvent): { x: number; y: number } {
    const canvasEl = this.shadowRoot?.getElementById(
      "canvas",
    ) as HTMLCanvasElement | null;
    if (!canvasEl) return { x: 0, y: 0 };
    const rect = canvasEl.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;
    return {
      x: (screenX - this.panX) / this.scale,
      y: (screenY - this.panY) / this.scale,
    };
  }

  // ── Graph helpers ─────────────────────────────────────────────────

  get selectedNode(): GraphNodeProxy | undefined {
    const raw = this.findRawNode(this.selectedNodeId);
    return raw ? new GraphNodeProxy(raw) : undefined;
  }

  findRawNode(id: string): GraphNode | undefined {
    return this.graphData.nodes.find((n) => n.id === id);
  }

  findNode(id: string): GraphNodeProxy | undefined {
    const raw = this.findRawNode(id);
    return raw ? new GraphNodeProxy(raw) : undefined;
  }

  getPropertyAccessor(nodeId: string, propertyName: string): string {
    const node = this.findRawNode(nodeId);
    if (node && Array.isArray(node.privatePropertyNames) && node.privatePropertyNames.includes(propertyName)) {
      return 'privates';
    }
    return 'properties';
  }

  findRawGroup(id: string): GraphGroup | undefined {
    const groups = this.graphData.groups || [];
    return groups.find((g, idx) => (g.id || `__group_${idx}__`) === id);
  }

  findGroup(id: string): GraphGroupProxy | undefined {
    const groups = this.graphData.groups || [];
    const index = groups.findIndex((g, idx) => (g.id || `__group_${idx}__`) === id);
    return index >= 0 ? new GraphGroupProxy(groups[index], index) : undefined;
  }

  computeResizeTargetRect(): ResizeTargetRect | null {
    if (this.interactionMode !== 'resize') return null;
    if (this.resizeCurrentRect) {
      return {
        type: this.resizeTargetInfo?.type ?? 'node',
        id: this.resizeTargetInfo?.id ?? '',
        subId: this.resizeTargetInfo?.subId,
        x: this.resizeCurrentRect.x,
        y: this.resizeCurrentRect.y,
        width: this.resizeCurrentRect.width,
        height: this.resizeCurrentRect.height,
      };
    }
    if (this.selectedGroupId) {
      const g = this.findGroup(this.selectedGroupId);
      if (g) {
        return {
          type: 'group',
          id: this.selectedGroupId,
          x: g.x,
          y: g.y,
          width: g.width,
          height: g.height,
        };
      }
    }
    if (this.selectedNodeId) {
      const node = this.findNode(this.selectedNodeId);
      if (node) {
        const nodeW = node.width ?? NODE_WIDTH;
        const headerH = getNodeHeaderHeight(node.height, NODE_HEADER_HEIGHT);
        if (this.selectedPropertyName) {
          const propIndex = node.properties.findIndex((p) => p.name === this.selectedPropertyName);
          if (propIndex >= 0) {
            const prop = node.properties[propIndex];
            const propY = node.y + headerH + getCumulativePropertyHeight(node.properties, propIndex);
            const propW = getPropertyWidth(prop, nodeW);
            const propH = getPropertyHeight(prop);
            return {
              type: 'property',
              id: node.id,
              subId: prop.name,
              x: node.x,
              y: propY,
              width: propW,
              height: propH,
            };
          }
        }
        return {
          type: 'node',
          id: node.id,
          x: node.x,
          y: node.y,
          width: nodeW,
          height: headerH,
        };
      }
    }
    return null;
  }

  _nodeGeometries(): Array<{
    x: number;
    y: number;
    width: number;
    height: number;
  }> {
    return this.graphData.nodes.map((n) => {
      const p = new GraphNodeProxy(n);
      return {
        x: p.x,
        y: p.y,
        width: p.width ?? NODE_WIDTH,
        height: getNodeTotalHeight(p.properties, NODE_HEADER_HEIGHT, p.height),
      };
    });
  }

  clampPan() {
    const bounds = getGraphBounds(this._nodeGeometries());
    const viewportWidth = this.offsetWidth || window.innerWidth;
    const viewportHeight = this.offsetHeight || window.innerHeight;

    const maxPanX = viewportWidth * 0.5 - bounds.minX * this.scale;
    this.panX = Math.min(this.panX, maxPanX);
    const minPanX = viewportWidth * 0.5 - bounds.maxX * this.scale;
    this.panX = Math.max(this.panX, minPanX);

    const maxPanY = viewportHeight * 0.5 - bounds.minY * this.scale;
    this.panY = Math.min(this.panY, maxPanY);
    const minPanY = viewportHeight * 0.5 - bounds.maxY * this.scale;
    this.panY = Math.max(this.panY, minPanY);
  }

  // ── Actions ───────────────────────────────────────────────────────

  onReload() {
    this.vscode.postMessage({ type: "reloadImports" });
  }

  onToggleColorMode() {
    this.colorMode = this.colorMode === "light" ? "dark" : "light";
    this.vscode.postMessage({
      type: "saveColorMode",
      colorMode: this.colorMode,
    });
  }

  deleteSelectedLink() {
    if (!this.selectedLink) return;
    const link = this.selectedLink;
    this.selectedLink = null;
    this.requestUpdate();
    this.vscode.postMessage({
      type: "removeLink",
      fromNode: link.fromNodeId,
      fromProperty: link.fromProperty,
      toNode: link.toNodeId,
      toProperty: link.toProperty,
    });
  }

  // ── Keyboard ──────────────────────────────────────────────────────

  _onKeyDown(event: KeyboardEvent) {
    if (
      (event.key === "Delete" || event.key === "Backspace") &&
      this.selectedLink
    ) {
      this.deleteSelectedLink();
    }
  }

  // ── Mouse helpers ─────────────────────────────────────────────────

  _doHitTest(event: MouseEvent): HitTarget | null {
    const worldPos = this.toWorldPosition(event);
    return hitTest(this._hitAreas, worldPos.x, worldPos.y);
  }

  _updateHover(event: MouseEvent): void {
    const worldPos = this.toWorldPosition(event);
    const hit = hitTest(this._hitAreas, worldPos.x, worldPos.y);
    if (hit && (hit.kind === 'property' || hit.kind === 'port')) {
      const node = this.findNode(hit.nodeId);
      const side: 'left' | 'right' = node && worldPos.x > node.x + NODE_WIDTH / 2 ? 'right' : 'left';
      if (
        this.hoveredNodeId !== hit.nodeId ||
        this.hoveredPropertyName !== hit.propertyName ||
        this.hoveredSide !== side ||
        this._hoveredNodeAnchorId
      ) {
        this.hoveredNodeId = hit.nodeId;
        this.hoveredPropertyName = hit.propertyName;
        this.hoveredSide = side;
        this._hoveredNodeAnchorId = '';
        this._hoveredNodeAnchorSide = null;
        this._scheduleDraw();
      }
    } else if (hit && hit.kind === 'node') {
      const anchorNode = this.findNode(hit.nodeId);
      const side: 'left' | 'right' = anchorNode && worldPos.x > anchorNode.x + NODE_WIDTH / 2 ? 'right' : 'left';
      if (
        this._hoveredNodeAnchorId !== hit.nodeId ||
        this._hoveredNodeAnchorSide !== side ||
        this.hoveredNodeId
      ) {
        this.hoveredNodeId = '';
        this.hoveredPropertyName = '';
        this.hoveredSide = null;
        this._hoveredNodeAnchorId = hit.nodeId;
        this._hoveredNodeAnchorSide = side;
        this._scheduleDraw();
      }
    } else {
      if (this.hoveredNodeId || this.hoveredPropertyName || this._hoveredNodeAnchorId) {
        this.hoveredNodeId = '';
        this.hoveredPropertyName = '';
        this.hoveredSide = null;
        this._hoveredNodeAnchorId = '';
        this._hoveredNodeAnchorSide = null;
        this._scheduleDraw();
      }
    }
  }

  // ── Pointer capture helpers ───────────────────────────────────────

  _activeCapturedPointerId: number | null = null;

  _acquirePointerCapture(event: PointerEvent) {
    const canvasEl = this.shadowRoot?.getElementById("canvas") as HTMLCanvasElement | null;
    if (canvasEl) {
      try {
        canvasEl.setPointerCapture(event.pointerId);
        this._activeCapturedPointerId = event.pointerId;
      } catch {
        // Ignored if browser / environment does not support pointer capture
      }
    }
  }

  _releasePointerCapture(event?: PointerEvent) {
    const pointerId = event?.pointerId ?? this._activeCapturedPointerId;
    if (pointerId !== null) {
      const canvasEl = this.shadowRoot?.getElementById("canvas") as HTMLCanvasElement | null;
      if (canvasEl) {
        try {
          if (canvasEl.hasPointerCapture(pointerId)) {
            canvasEl.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignored
        }
      }
      this._activeCapturedPointerId = null;
    }
  }

  // ── Canvas pointer events ─────────────────────────────────────────

  onPointerDown(event: PointerEvent) {
    // Middle-button pan
    if (event.button === 1) {
      this.isPanning = true;
      this.panStartX = event.clientX;
      this.panStartY = event.clientY;
      this._acquirePointerCapture(event);
      event.preventDefault();
      return;
    }

    if (event.button !== 0) return;

    const worldPos = this.toWorldPosition(event);
    const hit = this._doHitTest(event);

    // 1. Resize-handle click → start resize drag
    if (hit && hit.kind === 'resize-handle') {
      const targetRect = this.computeResizeTargetRect();
      if (targetRect) {
        this.resizingHandle = hit.handle;
        this.isResizeActive = true;
        this.resizeStartRect = {
          x: targetRect.x,
          y: targetRect.y,
          width: targetRect.width,
          height: targetRect.height,
        };
        this.resizeStartPointer = { x: worldPos.x, y: worldPos.y };
        this.resizeCurrentRect = { ...this.resizeStartRect };
        const node = targetRect.type === 'node' ? this.findNode(targetRect.id) : undefined;
        this.resizeTargetInfo = {
          type: targetRect.type,
          id: targetRect.id,
          subId: targetRect.subId,
          hasInitialWidth: node?.width !== undefined,
          hasInitialHeight: node?.height !== undefined,
        };
        this._acquirePointerCapture(event);
        event.preventDefault();
        this._scheduleDraw();
        return;
      }
    }

    // 2. Link-endpoint click → start reconnect drag
    if (hit && hit.kind === 'link-endpoint') {
      const { link, end } = hit;
      const fromNode = this.findNode(link.fromNodeId);
      const toNode = this.findNode(link.toNodeId);
      if (fromNode && toNode) {
        const fromGeom: NodeGeometry = {
          x: fromNode.x, y: fromNode.y, width: fromNode.width ?? NODE_WIDTH,
          height: getNodeTotalHeight(fromNode.properties, NODE_HEADER_HEIGHT, fromNode.height),
          headerHeight: getNodeHeaderHeight(fromNode.height, NODE_HEADER_HEIGHT),
          properties: fromNode.properties,
        };
        const toGeom: NodeGeometry = {
          x: toNode.x, y: toNode.y, width: toNode.width ?? NODE_WIDTH,
          height: getNodeTotalHeight(toNode.properties, NODE_HEADER_HEIGHT, toNode.height),
          headerHeight: getNodeHeaderHeight(toNode.height, NODE_HEADER_HEIGHT),
          properties: toNode.properties,
        };
        // Fixed end is the opposite of the end being dragged
        const fixedEp = end === 'from'
          ? getEndpointPosition(toGeom, link.toProperty, link.toSide as ConnectionSide, fromGeom)
          : getEndpointPosition(fromGeom, link.fromProperty, link.fromSide as ConnectionSide, toGeom);
        this.linkEndpointDrag = {
          link, end,
          fixedX: fixedEp.x, fixedY: fixedEp.y,
          startX: worldPos.x, startY: worldPos.y,
          currentX: worldPos.x, currentY: worldPos.y,
        };
        this.isLinkEndpointDragActive = false;
        // Keep the link selected during reconnect
        this.selectedLink = this.graphData.links.find(l =>
          l.fromNodeId === link.fromNodeId && l.toNodeId === link.toNodeId &&
          l.fromProperty === link.fromProperty && l.toProperty === link.toProperty
        ) ?? null;
        this.selectedNodeId = '';
        this.selectedPropertyName = '';
        this.selectedGroupId = '';
        this.interactionMode = 'default';
        this._acquirePointerCapture(event);
        event.preventDefault();
        this.requestUpdate();
      }
      return;
    }

    // 3. Port circle click → start link drag
    if (hit && hit.kind === "port") {
      this.selectedNodeId = hit.nodeId;
      this.selectedPropertyName = hit.propertyName === '__node__' ? '' : hit.propertyName;
      this.selectedGroupId = '';
      this.selectedLink = null;
      this.interactionMode = 'default';
      const fromSide: 'left' | 'right' = this.hoveredSide ?? this._hoveredNodeAnchorSide ?? 'right';
      this.linkDrag = {
        fromNodeId: hit.nodeId,
        fromProperty: hit.propertyName,
        fromAccessor: this.getPropertyAccessor(hit.nodeId, hit.propertyName),
        fromSide,
        startX: worldPos.x,
        startY: worldPos.y,
        currentX: worldPos.x,
        currentY: worldPos.y,
      };
      this.isLinkDragActive = false;
      this._acquirePointerCapture(event);
      event.preventDefault();
      this.requestUpdate();
      return;
    }

    // 4. Property row click (not on port circle)
    if (hit && hit.kind === "property") {
      const isAlreadySelected = this.selectedNodeId === hit.nodeId && this.selectedPropertyName === hit.propertyName;
      this.selectedNodeId = hit.nodeId;
      this.selectedPropertyName = hit.propertyName;
      this.selectedGroupId = '';
      this.selectedLink = null;
      if (!isAlreadySelected) {
        this.interactionMode = 'default';
      } else {
        this._pendingModeToggle = { kind: 'property', nodeId: hit.nodeId, propertyName: hit.propertyName };
      }
      this._acquirePointerCapture(event);
      event.preventDefault();
      this.requestUpdate();
      return;
    }

    // 5. Node click → select / prepare drag (toggle resize mode on click if no drag)
    if (hit && hit.kind === "node") {
      const node = this.findNode(hit.nodeId);
      if (node) {
        const isAlreadySelected = this.selectedNodeId === hit.nodeId && !this.selectedPropertyName;
        this.selectedNodeId = hit.nodeId;
        this.selectedPropertyName = "";
        this.selectedGroupId = "";
        this.selectedLink = null;
        if (!isAlreadySelected) {
          this.interactionMode = 'default';
        } else {
          this._pendingModeToggle = { kind: 'node', nodeId: hit.nodeId };
        }
        this.draggingNodeId = hit.nodeId;
        this.isDragActive = false;
        this.dragStartX = worldPos.x;
        this.dragStartY = worldPos.y;
        this.dragOffsetX = worldPos.x - node.x;
        this.dragOffsetY = worldPos.y - node.y;
        this._acquirePointerCapture(event);
        event.preventDefault();
        this.requestUpdate();
      }
      return;
    }

    // 6. Group click (border or label) → select / prepare group drag (toggle resize mode on click if no drag)
    if (hit && hit.kind === "group") {
      const isAlreadySelected = this.selectedGroupId === hit.groupId;
      this.selectedGroupId = hit.groupId;
      this.selectedNodeId = "";
      this.selectedPropertyName = "";
      this.selectedLink = null;
      if (!isAlreadySelected) {
        this.interactionMode = 'default';
      } else {
        this._pendingModeToggle = { kind: 'group', groupId: hit.groupId };
      }
      const group = this.findGroup(hit.groupId);
      if (group) {
        this.draggingGroupId = hit.groupId;
        this.isGroupDragActive = false;
        this.dragGroupStartX = worldPos.x;
        this.dragGroupStartY = worldPos.y;
        this.dragGroupOffsetX = worldPos.x - group.x;
        this.dragGroupOffsetY = worldPos.y - group.y;
        this._acquirePointerCapture(event);
        event.preventDefault();
      }
      this.requestUpdate();
      return;
    }

    // 7. Link click → select link
    if (hit && hit.kind === "link") {
      this.selectedLink =
        this.graphData.links.find(
          (l) =>
            l.fromNodeId === hit.link.fromNodeId &&
            l.toNodeId === hit.link.toNodeId &&
            l.fromProperty === hit.link.fromProperty &&
            l.toProperty === hit.link.toProperty,
        ) ?? null;
      this.selectedNodeId = "";
      this.selectedPropertyName = "";
      this.selectedGroupId = "";
      this.interactionMode = 'default';
      this.requestUpdate();
      return;
    }

    // 8. Background click → deselect everything and reset mode
    this.selectedNodeId = "";
    this.selectedPropertyName = "";
    this.selectedGroupId = "";
    this.selectedLink = null;
    this.interactionMode = 'default';
    this.requestUpdate();
  }

  onPointerMove(event: PointerEvent) {
    // Resize dragging
    if (this.resizingHandle && this.resizeStartRect && this.resizeStartPointer) {
      const worldPos = this.toWorldPosition(event);
      const dx = worldPos.x - this.resizeStartPointer.x;
      const dy = worldPos.y - this.resizeStartPointer.y;
      const r0 = this.resizeStartRect;
      const handle = this.resizingHandle;
      let newX = r0.x;
      let newY = r0.y;
      let newW = r0.width;
      let newH = r0.height;

      const MIN_W = 40;
      const MIN_H = 20;

      // Horizontal resize (handles containing 'e' or 'w')
      if (handle.includes('e')) {
        newW = Math.max(MIN_W, Math.round(r0.width + dx));
      } else if (handle.includes('w')) {
        newW = Math.max(MIN_W, Math.round(r0.width - dx));
        newX = Math.round(r0.x + r0.width - newW);
      }

      // Vertical resize (handles containing 's' or 'n')
      if (handle.includes('s')) {
        newH = Math.max(MIN_H, Math.round(r0.height + dy));
      } else if (handle.includes('n')) {
        newH = Math.max(MIN_H, Math.round(r0.height - dy));
        newY = Math.round(r0.y + r0.height - newH);
      }

      this.resizeCurrentRect = { x: newX, y: newY, width: newW, height: newH };

      // Apply locally to proxies for immediate visual feedback
      if (this.resizeTargetInfo?.type === 'node') {
        const node = this.findNode(this.resizeTargetInfo.id);
        if (node) {
          const widthChanged = Math.round(newW) !== Math.round(r0.width);
          const heightChanged = Math.round(newH) !== Math.round(r0.height);
          const targetW = (this.resizeTargetInfo.hasInitialWidth || widthChanged) ? newW : undefined;
          const targetH = (this.resizeTargetInfo.hasInitialHeight || heightChanged) ? newH : undefined;
          node.raw.x = newX;
          node.raw.y = newY;
          node.raw.width = targetW;
          node.raw.height = targetH;
        }
      } else if (this.resizeTargetInfo?.type === 'group') {
        const group = this.findGroup(this.resizeTargetInfo.id);
        if (group) {
          group.setRect(newX, newY, newW, newH);
        }
      } else if (this.resizeTargetInfo?.type === 'property' && this.resizeTargetInfo.subId) {
        const raw = this.findRawNode(this.resizeTargetInfo.id);
        const prop = raw?.properties?.find((p) => p.name === this.resizeTargetInfo!.subId);
        if (prop) {
          prop.width = newW;
          prop.height = newH;
        }
      }

      this._scheduleDraw();
      return;
    }

    // Group dragging
    if (this.draggingGroupId) {
      const group = this.findGroup(this.draggingGroupId);
      if (group) {
        const worldPos = this.toWorldPosition(event);
        if (!this.isGroupDragActive) {
          const dx = worldPos.x - this.dragGroupStartX;
          const dy = worldPos.y - this.dragGroupStartY;
          if (Math.hypot(dx, dy) <= 5) return;
          this.isGroupDragActive = true;
          this._pendingModeToggle = null;
          this.dragGroupOffsetX = worldPos.x - group.x;
          this.dragGroupOffsetY = worldPos.y - group.y;
        }
        group.setPositions(
          Math.round(worldPos.x - this.dragGroupOffsetX),
          Math.round(worldPos.y - this.dragGroupOffsetY),
        );
        this._scheduleDraw();
      }
      return;
    }

    // Node dragging
    if (this.draggingNodeId) {
      const node = this.findNode(this.draggingNodeId);
      if (node) {
        const worldPos = this.toWorldPosition(event);
        if (!this.isDragActive) {
          const dx = worldPos.x - this.dragStartX;
          const dy = worldPos.y - this.dragStartY;
          if (Math.hypot(dx, dy) <= 5) {
            return;
          }
          this.isDragActive = true;
          this._pendingModeToggle = null;
          this.dragOffsetX = worldPos.x - node.x;
          this.dragOffsetY = worldPos.y - node.y;
        }
        node.setPositions(
          Math.round(worldPos.x - this.dragOffsetX),
          Math.round(worldPos.y - this.dragOffsetY),
        );
        this._scheduleDraw();
      }
      return;
    }

    // Link-endpoint reconnect drag
    if (this.linkEndpointDrag) {
      const worldPos = this.toWorldPosition(event);
      const dx = worldPos.x - this.linkEndpointDrag.startX;
      const dy = worldPos.y - this.linkEndpointDrag.startY;
      if (!this.isLinkEndpointDragActive && Math.hypot(dx, dy) > 3) {
        this.isLinkEndpointDragActive = true;
      }
      this.linkEndpointDrag.currentX = worldPos.x;
      this.linkEndpointDrag.currentY = worldPos.y;
      // During endpoint drag, handle both property/port and node-header hover
      const epHit = hitTest(this._hitAreas, worldPos.x, worldPos.y);
      if (epHit && (epHit.kind === 'property' || epHit.kind === 'port')) {
        const node = this.findNode(epHit.nodeId);
        const nodeW = node?.width ?? NODE_WIDTH;
        const side: 'left' | 'right' = node && worldPos.x > node.x + nodeW / 2 ? 'right' : 'left';
        this.hoveredNodeId = epHit.nodeId;
        this.hoveredPropertyName = epHit.propertyName;
        this.hoveredSide = side;
        this._hoveredNodeAnchorId = '';
      } else if (epHit && epHit.kind === 'node') {
        const anchorNode = this.findNode(epHit.nodeId);
        const nodeW = anchorNode?.width ?? NODE_WIDTH;
        const anchorSide: 'left' | 'right' = anchorNode && worldPos.x > anchorNode.x + nodeW / 2 ? 'right' : 'left';
        this.hoveredNodeId = '';
        this.hoveredPropertyName = '';
        this.hoveredSide = null;
        this._hoveredNodeAnchorId = epHit.nodeId;
        this._hoveredNodeAnchorSide = anchorSide;
      } else {
        this.hoveredNodeId = '';
        this.hoveredPropertyName = '';
        this.hoveredSide = null;
        this._hoveredNodeAnchorId = '';
        this._hoveredNodeAnchorSide = null;
      }
      this._scheduleDraw();
      return;
    }

    // Link drag preview
    if (this.linkDrag) {
      const worldPos = this.toWorldPosition(event);
      const dx = worldPos.x - this.linkDrag.startX;
      const dy = worldPos.y - this.linkDrag.startY;
      if (!this.isLinkDragActive && Math.hypot(dx, dy) > 3) {
        this.isLinkDragActive = true;
      }
      this.linkDrag.currentX = worldPos.x;
      this.linkDrag.currentY = worldPos.y;
      this._updateHover(event);
      this._scheduleDraw();
      return;
    }

    // Pan
    if (this.isPanning) {
      this.panX += event.clientX - this.panStartX;
      this.panY += event.clientY - this.panStartY;
      this.panStartX = event.clientX;
      this.panStartY = event.clientY;
      this.clampPan();
      this._scheduleDraw();
      return;
    }

    this._updateHover(event);
  }

  onMouseLeave(_event: MouseEvent) {
    // If currently dragging or panning with pointer capture active, do not clear hover state
    if (this.isPanning || this.draggingNodeId || this.draggingGroupId || this.resizingHandle || this.linkDrag || this.linkEndpointDrag) {
      return;
    }
    if (this.hoveredNodeId || this.hoveredPropertyName || this._hoveredNodeAnchorId) {
      this.hoveredNodeId = '';
      this.hoveredPropertyName = '';
      this.hoveredSide = null;
      this._hoveredNodeAnchorId = '';
      this._hoveredNodeAnchorSide = null;
      this._scheduleDraw();
    }
  }

  onPointerCancel(event: PointerEvent) {
    this._releasePointerCapture(event);
    this.isPanning = false;
    this.draggingNodeId = null;
    this.isDragActive = false;
    this.draggingGroupId = null;
    this.isGroupDragActive = false;
    this._pendingModeToggle = null;
    this.resizingHandle = null;
    this.isResizeActive = false;
    this.resizeStartRect = null;
    this.resizeStartPointer = null;
    this.resizeCurrentRect = null;
    this.resizeTargetInfo = null;
    this.linkDrag = null;
    this.isLinkDragActive = false;
    this.linkEndpointDrag = null;
    this.isLinkEndpointDragActive = false;
    this._hoveredNodeAnchorId = '';
    this._hoveredNodeAnchorSide = null;
    this.requestUpdate();
  }

  onPointerUp(event: PointerEvent) {
    this._releasePointerCapture(event);

    // End middle-button pan
    if (event.button === 1) {
      this.isPanning = false;
      return;
    }

    // Finish resize drag
    if (this.resizingHandle && this.resizeCurrentRect && this.resizeTargetInfo) {
      const { type, id, subId } = this.resizeTargetInfo;
      const { x, y, width, height } = this.resizeCurrentRect;
      if (type === 'node') {
        const widthChanged = Math.round(width) !== Math.round(this.resizeStartRect?.width ?? 0);
        const heightChanged = Math.round(height) !== Math.round(this.resizeStartRect?.height ?? 0);

        const targetWidth = (this.resizeTargetInfo.hasInitialWidth || widthChanged) ? width : undefined;
        const targetHeight = (this.resizeTargetInfo.hasInitialHeight || heightChanged) ? height : undefined;

        this.vscode.postMessage({
          type: 'updateNodeRect',
          id,
          x,
          y,
          width: targetWidth,
          height: targetHeight,
        });
      } else if (type === 'group') {
        this.vscode.postMessage({
          type: 'updateGroupRect',
          id,
          x,
          y,
          width,
          height,
        });
      } else if (type === 'property' && subId) {
        const node = this.findNode(id);
        const prop = node?.properties?.find((p) => p.name === subId);
        this.vscode.postMessage({
          type: 'addProperty',
          id,
          propertyName: subId,
          label: prop?.label || subId,
          description: prop?.description || '',
          width,
          height,
        });
      }
      this.resizingHandle = null;
      this.isResizeActive = false;
      this.resizeStartRect = null;
      this.resizeStartPointer = null;
      this.resizeCurrentRect = null;
      this.resizeTargetInfo = null;
      this.requestUpdate();
      return;
    }

    // Finish group drag
    if (this.draggingGroupId) {
      if (this.isGroupDragActive) {
        const group = this.findGroup(this.draggingGroupId);
        if (group) {
          this.vscode.postMessage({
            type: 'updateGroupRect',
            id: group.id,
            x: group.x,
            y: group.y,
            width: group.width,
            height: group.height,
          });
        }
      } else if (this._pendingModeToggle && this._pendingModeToggle.kind === 'group' && this._pendingModeToggle.groupId === this.draggingGroupId) {
        this.interactionMode = this.interactionMode === 'resize' ? 'default' : 'resize';
      }
      this._pendingModeToggle = null;
      this.draggingGroupId = null;
      this.isGroupDragActive = false;
      this.requestUpdate();
      return;
    }

    // Finish node drag
    if (this.draggingNodeId) {
      if (this.isDragActive) {
        const node = this.findNode(this.draggingNodeId);
        if (node) {
          this.vscode.postMessage({
            type: "updateNodePosition",
            id: node.id,
            x: node.x,
            y: node.y,
          });
        }
      } else if (this._pendingModeToggle && this._pendingModeToggle.kind === 'node' && this._pendingModeToggle.nodeId === this.draggingNodeId) {
        this.interactionMode = this.interactionMode === 'resize' ? 'default' : 'resize';
      }
      this._pendingModeToggle = null;
      this.draggingNodeId = null;
      this.isDragActive = false;
      this.requestUpdate();
      return;
    }

    // Finish property click (no drag state)
    if (this._pendingModeToggle && this._pendingModeToggle.kind === 'property') {
      if (this.selectedNodeId === this._pendingModeToggle.nodeId && this.selectedPropertyName === this._pendingModeToggle.propertyName) {
        this.interactionMode = this.interactionMode === 'resize' ? 'default' : 'resize';
      }
      this._pendingModeToggle = null;
      this.requestUpdate();
      return;
    }

    // Finish link drag
    if (this.linkDrag) {
      if (this.isLinkDragActive) {
        const hit = this._doHitTest(event);
        if (hit && (hit.kind === "port" || hit.kind === "property")) {
          if (
            !(
              this.linkDrag.fromNodeId === hit.nodeId &&
              this.linkDrag.fromProperty === hit.propertyName
            )
          ) {
            this.vscode.postMessage({
              type: "addLink",
              fromNode: this.linkDrag.fromNodeId,
              fromProperty: this.linkDrag.fromProperty,
              fromAccessor: this.linkDrag.fromAccessor,
              toNode: hit.nodeId,
              toProperty: hit.propertyName,
              toAccessor: this.getPropertyAccessor(hit.nodeId, hit.propertyName),
            });
          }
        } else if (
          hit &&
          hit.kind === "node" &&
          this.linkDrag.fromNodeId !== hit.nodeId
        ) {
          this.vscode.postMessage({
            type: "addLink",
            fromNode: this.linkDrag.fromNodeId,
            fromProperty: this.linkDrag.fromProperty,
            fromAccessor: this.linkDrag.fromAccessor,
            toNode: hit.nodeId,
            toProperty: "__node__",
            toAccessor: '',
          });
        }
      }
      this.linkDrag = null;
      this.isLinkDragActive = false;
      this.requestUpdate();
      return;
    }

    // Finish link-endpoint reconnect drag
    if (this.linkEndpointDrag) {
      if (this.isLinkEndpointDragActive) {
        const { link, end } = this.linkEndpointDrag;
        const hit = this._doHitTest(event);
        let newFromNode = link.fromNodeId;
        let newFromProperty = link.fromProperty;
        let newToNode = link.toNodeId;
        let newToProperty = link.toProperty;
        let valid = false;

        if (hit && (hit.kind === 'port' || hit.kind === 'property')) {
          // Ensure we're not reconnecting to the same endpoint
          const isSame = end === 'from'
            ? hit.nodeId === link.fromNodeId && hit.propertyName === link.fromProperty
            : hit.nodeId === link.toNodeId && hit.propertyName === link.toProperty;
          if (!isSame) {
            if (end === 'from') {
              newFromNode = hit.nodeId;
              newFromProperty = hit.propertyName;
            } else {
              newToNode = hit.nodeId;
              newToProperty = hit.propertyName;
            }
            valid = true;
          }
        } else if (hit && hit.kind === 'node') {
          // Block only when the endpoint is already a node-anchor on that exact node;
          // allow reconnecting a property endpoint to the same node's header.
          const isSame = end === 'from'
            ? hit.nodeId === link.fromNodeId && link.fromProperty === '__node__'
            : hit.nodeId === link.toNodeId && link.toProperty === '__node__';
          if (!isSame) {
            if (end === 'from') {
              newFromNode = hit.nodeId;
              newFromProperty = '__node__';
            } else {
              newToNode = hit.nodeId;
              newToProperty = '__node__';
            }
            valid = true;
          }
        }

        if (valid) {
          // Determine accessor for each endpoint (new endpoints looked up from node data, unchanged from original link)
          const originalLink = this.graphData.links.find(l =>
            l.fromNodeId === link.fromNodeId && l.fromProperty === link.fromProperty &&
            l.toNodeId === link.toNodeId && l.toProperty === link.toProperty
          );
          const newFromAccessor = end === 'from' && newFromProperty !== '__node__'
            ? this.getPropertyAccessor(newFromNode, newFromProperty)
            : (originalLink?.fromAccessor ?? 'properties');
          const newToAccessor = end === 'to' && newToProperty !== '__node__'
            ? this.getPropertyAccessor(newToNode, newToProperty)
            : (originalLink?.toAccessor ?? 'properties');
          this.vscode.postMessage({
            type: 'reconnectLink',
            oldFromNode: link.fromNodeId,
            oldFromProperty: link.fromProperty,
            oldToNode: link.toNodeId,
            oldToProperty: link.toProperty,
            newFromNode,
            newFromProperty,
            newFromAccessor,
            newToNode,
            newToProperty,
            newToAccessor,
          });
          // Clear stale selection now; new link will be selected when graph data updates
          this.selectedLink = null;
          this._pendingSelectLink = { fromNodeId: newFromNode, fromProperty: newFromProperty, toNodeId: newToNode, toProperty: newToProperty };
          this._suppressedLink = { fromNodeId: link.fromNodeId, fromProperty: link.fromProperty, toNodeId: link.toNodeId, toProperty: link.toProperty, fromSide: link.fromSide, toSide: link.toSide };
          this._optimisticLink = { fromNodeId: newFromNode, fromProperty: newFromProperty, toNodeId: newToNode, toProperty: newToProperty, fromSide: '', toSide: '' };
        }
      }
      this.linkEndpointDrag = null;
      this.isLinkEndpointDragActive = false;
      this._hoveredNodeAnchorId = '';
      this._hoveredNodeAnchorSide = null;
      this.requestUpdate();
      return;
    }

    this.isPanning = false;
  }

  onWheel(event: WheelEvent) {
    event.preventDefault();
    const d = event.deltaY < 0 ? 0.1 : -0.1;
    const oldScale = this.scale;
    this.scale = Math.min(2.5, Math.max(0.5, this.scale + d));

    const canvasEl = this.shadowRoot?.getElementById(
      "canvas",
    ) as HTMLCanvasElement | null;
    if (!canvasEl) return;

    // Zoom towards the cursor position
    const rect = canvasEl.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;
    this.panX -= (screenX - this.panX) * (this.scale / oldScale - 1);
    this.panY -= (screenY - this.panY) * (this.scale / oldScale - 1);
    this.clampPan();
    this._scheduleDraw();
  }
}

customElements.define("node-editor-app", NodeEditorApp);
