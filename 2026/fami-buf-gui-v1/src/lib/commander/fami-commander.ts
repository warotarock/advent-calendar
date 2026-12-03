import type { FrameBufferRenderer } from '../renderer/frame-buffer-renderer.js';
import { FontGlyphCache, type FontConfig } from '../renderer/font-glyph-cache.js';
import type { Bindable } from '../common/types.js';
import {
  UiNode,
  FrameNode,
  TextNode,
  MenuNode,
  type MenuItem,
  type MenuNodeOptions,
  type NodeBounds,
  intersects,
} from './ui-node.js';
import { type FramePattern, FRAME_PRESETS } from '../renderer/frame-patterns.js';
import { COLOR } from '../common/palette.js';

export type FrameStyle = 'rounded' | 'square' | 'double' | FramePattern;

export interface FrameDef {
  type: 'frame';
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style?: Bindable<FrameStyle>;
  fg?: Bindable<number>;
  bg?: Bindable<number | null>;
  visible?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  onClick?: () => void;
  onCancel?: () => void;
  children?: readonly UiNodeDef[];
}

export interface TextDef {
  type: 'text';
  id: string;
  x: number;
  y: number;
  text: Bindable<string>;
  fg?: Bindable<number>;
  bg?: Bindable<number | null>;
  maxWidth?: number;
  maxHeight?: number;
  lineSpacing?: number;
  visible?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  onClick?: () => void;
  onCancel?: () => void;
  font?: { half?: string; full?: string };
}

export interface MenuDef {
  type: 'menu';
  id: string;
  x: number;
  y: number;
  items?: Bindable<readonly MenuItem[]>;
  focused?: Bindable<boolean>;
  visible?: Bindable<boolean>;
  onCancel?: () => void;
  onClick?: () => void;
  options?: MenuNodeOptions;
}

export interface CustomNodeDef<T extends UiNode = UiNode> {
  type: 'custom';
  id: string;
  node: T;
  visible?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  onClick?: () => void;
  onCancel?: () => void;
}

export type UiNodeDef = FrameDef | TextDef | MenuDef | CustomNodeDef;

type NodeInstanceType<D extends UiNodeDef> = D extends FrameDef
  ? FrameNode
  : D extends TextDef
  ? TextNode
  : D extends MenuDef
  ? MenuNode
  : D extends CustomNodeDef<infer N>
  ? N
  : UiNode;

type FlattenDefs<T extends UiNodeDef> = T extends FrameDef
  ? T | (T['children'] extends readonly UiNodeDef[] ? FlattenDefs<T['children'][number]> : never)
  : T;

export type MountedNodes<T extends readonly UiNodeDef[]> = {
  [D in FlattenDefs<T[number]> as D['id']]: NodeInstanceType<D>;
};

export interface LayerOptions {
  /** このレイヤーを開いている間、直前のレイヤーを非表示にするか */
  hideUnderlying?: boolean;
  /** 背後のUIへのポインターヒットテストを遮断するか（デフォルト: true） */
  modal?: boolean;
}

export interface LayerHandle {
  node: UiNode;
  close: () => void;
}

interface LayerEntry {
  rootNode: UiNode;
  hiddenTarget: UiNode | null;
  modal: boolean;
}

export interface FamiCommanderOptions {
  font?: FontConfig;
  screenBgColor?: number;
  frameDefaultBgColor?: number | null;
  defaultFgColor?: number;
  [key: string]: unknown;
}

interface ClearRequest {
  bounds: NodeBounds;
  targetParent: UiNode | null;
}

function resolveValue<T>(val: Bindable<T>): T {
  return typeof val === 'function' ? (val as () => T)() : val;
}

function isBindableFn<T>(val: Bindable<T>): val is () => T {
  return typeof val === 'function';
}

function resolveFramePattern(style?: FrameStyle): FramePattern {
  if (typeof style === 'string') {
    return FRAME_PRESETS[style] ?? FRAME_PRESETS.rounded;
  }
  return style ?? FRAME_PRESETS.rounded;
}

export class FamiCommander {
  private renderer: FrameBufferRenderer;
  public readonly fontCache: FontGlyphCache;
  public readonly options: FamiCommanderOptions;
  private rootNodes: UiNode[] = [];
  private baseNodes: UiNode[] = [];
  private layerStack: LayerEntry[] = [];
  private baseFocusSnapshot: Map<UiNode, boolean> = new Map();
  private nodeRegistry: Map<string, UiNode> = new Map();
  private nodeBindings: Map<UiNode, Array<() => void>> = new Map();

  // 消去・復元が要求された矩形領域のキュー
  private clearQueue: ClearRequest[] = [];

  constructor(renderer: FrameBufferRenderer, options: FamiCommanderOptions = {}) {
    this.renderer = renderer;
    this.options = options;
    this.fontCache = new FontGlyphCache(options.font);
  }

  setDefaultFont(config: FontConfig): void {
    this.fontCache.setFont(config);
    for (const node of this.nodeRegistry.values()) {
      node.markDirty();
    }
  }

  requestClear(bounds: NodeBounds, targetParent: UiNode | null): void {
    this.clearQueue.push({ bounds, targetParent });
  }

  mount<const T extends readonly UiNodeDef[]>(defs: T): MountedNodes<T> {
    this.rootNodes = [];
    this.baseNodes = [];
    this.layerStack = [];
    this.baseFocusSnapshot.clear();
    this.nodeRegistry.clear();
    this.nodeBindings.clear();
    this.clearQueue = [];

    for (const def of defs) {
      const node = this.buildNode(def);
      this.rootNodes.push(node);
      this.baseNodes.push(node);
    }

    const result: Record<string, UiNode> = {};
    for (const [id, node] of this.nodeRegistry.entries()) {
      result[id] = node;
    }
    return result as MountedNodes<T>;
  }

  /**
   * 動的レイヤー（ポップアップやサブ画面）を最前面に追加し、自動でフォーカスを移す
   */
  pushLayer(def: UiNodeDef, options: LayerOptions = {}): LayerHandle {
    // 初回レイヤー追加時にベース画面のフォーカス状態をスナップショット保存
    if (this.layerStack.length === 0) {
      this.baseFocusSnapshot.clear();
      for (const baseRoot of this.baseNodes) {
        this.walkSubtree(baseRoot, (n) => {
          this.baseFocusSnapshot.set(n, n.focused);
        });
      }
    }

    let hiddenTarget: UiNode | null = null;
    if (options.hideUnderlying && this.layerStack.length > 0) {
      const prevTop = this.layerStack[this.layerStack.length - 1].rootNode;
      if (prevTop.visible) {
        prevTop.setVisible(false);
        hiddenTarget = prevTop;
      }
    }

    const rootNode = this.buildNode(def);
    this.rootNodes.push(rootNode);
    const entry: LayerEntry = {
      rootNode,
      hiddenTarget,
      modal: options.modal ?? true,
    };
    this.layerStack.push(entry);

    this.applyLayerFocus();

    return {
      node: rootNode,
      close: () => {
        const idx = this.layerStack.indexOf(entry);
        if (idx !== -1) {
          this.popLayersFromIndex(idx);
        }
      },
    };
  }

  /**
   * 最前面の動的レイヤーを閉じて1つ前に戻る
   */
  popLayer(): boolean {
    if (this.layerStack.length === 0) return false;
    this.popLayersFromIndex(this.layerStack.length - 1);
    return true;
  }

  /**
   * すべての動的レイヤーを閉じてベース画面に戻る
   */
  clearLayers(): void {
    if (this.layerStack.length === 0) return;
    this.popLayersFromIndex(0);
  }

  get layerDepth(): number {
    return this.layerStack.length;
  }

  private popLayersFromIndex(index: number): void {
    const removed = this.layerStack.splice(index);
    for (let i = removed.length - 1; i >= 0; i--) {
      const { rootNode, hiddenTarget } = removed[i];
      const rootIdx = this.rootNodes.indexOf(rootNode);
      if (rootIdx !== -1) {
        this.rootNodes.splice(rootIdx, 1);
      }
      if (rootNode.visible) {
        this.requestClear(rootNode.getAbsoluteBounds(), null);
      }
      this.unregisterSubtree(rootNode);
      if (hiddenTarget) {
        hiddenTarget.setVisible(true);
      }
    }

    this.applyLayerFocus();
  }

  private unregisterSubtree(node: UiNode): void {
    this.nodeRegistry.delete(node.id);
    this.nodeBindings.delete(node);
    for (const child of node.children) {
      this.unregisterSubtree(child);
    }
  }

  private walkSubtree(node: UiNode, fn: (n: UiNode) => void): void {
    fn(node);
    for (const child of node.children) {
      this.walkSubtree(child, fn);
    }
  }

  private applyLayerFocus(): void {
    if (this.layerStack.length === 0) {
      // ベース画面のフォーカスを復元
      for (const [n, wasFocused] of this.baseFocusSnapshot.entries()) {
        n.setFocused(wasFocused);
      }
      this.baseFocusSnapshot.clear();
      return;
    }

    // ベース画面および下位レイヤーのフォーカスをすべて外す
    for (const baseRoot of this.baseNodes) {
      this.walkSubtree(baseRoot, (n) => n.setFocused(false));
    }
    for (let i = 0; i < this.layerStack.length - 1; i++) {
      this.walkSubtree(this.layerStack[i].rootNode, (n) => n.setFocused(false));
    }

    // 最上位レイヤーにのみフォーカスを当てる（入力ハンドラを持つノードを優先）
    const topRoot = this.layerStack[this.layerStack.length - 1].rootNode;
    let keyTarget: UiNode | null = null;
    let focusableTarget: UiNode | null = null;
    this.walkSubtree(topRoot, (n) => {
      if (n.handleKeyDown && !keyTarget) {
        keyTarget = n;
      } else if (n.isFocusable() && !focusableTarget) {
        focusableTarget = n;
      }
      n.setFocused(false);
    });

    const target = keyTarget ?? focusableTarget ?? topRoot;
    target.setFocused(true);
  }

  private buildNode(def: UiNodeDef): UiNode {
    const bindings: Array<() => void> = [];
    let node: UiNode;

    if (def.type === 'frame') {
      const defaultFg = this.options.defaultFgColor ?? COLOR.WHITE;
      const defaultBg =
        this.options.frameDefaultBgColor !== undefined
          ? this.options.frameDefaultBgColor
          : COLOR.BLACK;

      const initStyle = def.style !== undefined ? resolveValue(def.style) : 'rounded';
      const initFg = def.fg !== undefined ? resolveValue(def.fg) : defaultFg;
      const initBg = def.bg !== undefined ? resolveValue(def.bg) : defaultBg;

      const frame = new FrameNode(
        def.id,
        def.x,
        def.y,
        def.w,
        def.h,
        resolveFramePattern(initStyle),
        initFg,
        initBg
      );

      if (def.visible !== undefined) {
        frame.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => frame.setVisible(visFn()));
        }
      }
      if (def.style !== undefined && isBindableFn(def.style)) {
        const styleFn = def.style;
        bindings.push(() => frame.setPattern(resolveFramePattern(styleFn())));
      }
      if ((def.fg !== undefined && isBindableFn(def.fg)) || (def.bg !== undefined && isBindableFn(def.bg))) {
        const fgDef = def.fg;
        const bgDef = def.bg;
        bindings.push(() =>
          frame.setColors(
            fgDef !== undefined ? resolveValue(fgDef) : defaultFg,
            bgDef !== undefined ? resolveValue(bgDef) : defaultBg
          )
        );
      }

      if (def.children) {
        for (const childDef of def.children) {
          const childNode = this.buildNode(childDef);
          frame.addChild(childNode);
        }
      }

      node = frame;
    } else if (def.type === 'menu') {
      const initItems = def.items !== undefined ? resolveValue(def.items) : [];
      const initFocused = def.focused !== undefined ? resolveValue(def.focused) : def.options?.focused ?? true;

      const menu = new MenuNode(def.id, def.x, def.y, initItems, {
        fgColor: this.options.defaultFgColor ?? COLOR.WHITE,
        ...def.options,
        focused: initFocused,
      });

      if (def.visible !== undefined) {
        menu.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => menu.setVisible(visFn()));
        }
      }
      if (def.items !== undefined && isBindableFn(def.items)) {
        const itemsFn = def.items;
        bindings.push(() => menu.setItems(itemsFn()));
      }
      if (def.focused !== undefined && isBindableFn(def.focused)) {
        const focusFn = def.focused;
        bindings.push(() => menu.setFocused(focusFn()));
      }

      node = menu;
    } else if (def.type === 'custom') {
      const customNode = def.node;
      customNode.id = def.id;
      if (def.visible !== undefined) {
        customNode.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => customNode.setVisible(visFn()));
        }
      }
      node = customNode;
    } else {
      const defaultFg = this.options.defaultFgColor ?? COLOR.WHITE;
      const initText = resolveValue(def.text);
      const initFg = def.fg !== undefined ? resolveValue(def.fg) : defaultFg;
      const initBg = def.bg !== undefined ? resolveValue(def.bg) : null;

      const textNode = new TextNode(
        def.id,
        def.x,
        def.y,
        initText,
        initFg,
        initBg,
        def.maxWidth,
        def.maxHeight,
        def.lineSpacing ?? 2,
        def.font
      );

      if (def.visible !== undefined) {
        textNode.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => textNode.setVisible(visFn()));
        }
      }
      if (isBindableFn(def.text)) {
        const textFn = def.text;
        bindings.push(() => textNode.setText(textFn()));
      }
      if ((def.fg !== undefined && isBindableFn(def.fg)) || (def.bg !== undefined && isBindableFn(def.bg))) {
        const fgDef = def.fg;
        const bgDef = def.bg;
        bindings.push(() =>
          textNode.setColors(
            fgDef !== undefined ? resolveValue(fgDef) : defaultFg,
            bgDef !== undefined ? resolveValue(bgDef) : null
          )
        );
      }

      node = textNode;
    }

    if (def.type !== 'menu' && def.focused !== undefined) {
      node.focused = resolveValue(def.focused);
      if (isBindableFn(def.focused)) {
        const focusFn = def.focused;
        bindings.push(() => node.setFocused(focusFn()));
      }
    }

    node.onClick = def.onClick;
    node.onCancel = def.onCancel;
    node.onRequestClear = (bounds, targetParent) => this.requestClear(bounds, targetParent);

    if (bindings.length > 0) {
      this.nodeBindings.set(node, bindings);
    }
    this.nodeRegistry.set(node.id, node);
    return node;
  }

  getNode<T extends UiNode = UiNode>(id: string): T | undefined {
    return this.nodeRegistry.get(id) as T | undefined;
  }

  syncBindings(): void {
    for (const list of this.nodeBindings.values()) {
      for (const fn of list) {
        fn();
      }
    }
  }

  private searchHitReverse(node: UiNode, bx: number, by: number): UiNode | null {
    if (!node.visible) return null;
    for (let i = node.children.length - 1; i >= 0; i--) {
      const hit = this.searchHitReverse(node.children[i], bx, by);
      if (hit) return hit;
    }
    if (node.containsBlock(bx, by)) {
      return node;
    }
    return null;
  }

  hitTest(bx: number, by: number): UiNode | null {
    // モーダルな動的レイヤーが開いている場合は、最上位レイヤー配下のみを探索する
    if (this.layerStack.length > 0) {
      const topLayer = this.layerStack[this.layerStack.length - 1];
      if (topLayer.modal) {
        return this.searchHitReverse(topLayer.rootNode, bx, by);
      }
    }

    for (let i = this.rootNodes.length - 1; i >= 0; i--) {
      const hit = this.searchHitReverse(this.rootNodes[i], bx, by);
      if (hit) return hit;
    }
    return null;
  }

  private findFocusedNode(): UiNode | null {
    const search = (node: UiNode): UiNode | null => {
      if (!node.visible) return null;
      for (let i = node.children.length - 1; i >= 0; i--) {
        const found = search(node.children[i]);
        if (found) return found;
      }
      if (node.focused) {
        return node;
      }
      return null;
    };

    for (let i = this.rootNodes.length - 1; i >= 0; i--) {
      const found = search(this.rootNodes[i]);
      if (found) return found;
    }
    return null;
  }

  private findTopHandler(prop: 'onClick' | 'onCancel'): (() => void) | null {
    const search = (node: UiNode): (() => void) | null => {
      if (!node.visible) return null;
      for (let i = node.children.length - 1; i >= 0; i--) {
        const found = search(node.children[i]);
        if (found) return found;
      }
      const handler = node[prop];
      if (handler) return handler;
      return null;
    };

    for (let i = this.rootNodes.length - 1; i >= 0; i--) {
      const found = search(this.rootNodes[i]);
      if (found) return found;
    }
    return null;
  }

  private resolveCancelHandler(focused: UiNode | null): (() => void) | null {
    const hasKeyHandler = Boolean(focused?.handleKeyDown);
    const explicit =
      focused?.onCancel ??
      (!hasKeyHandler ? focused?.onClick : undefined) ??
      this.findTopHandler('onCancel') ??
      (!hasKeyHandler ? this.findTopHandler('onClick') : null);

    if (explicit) return explicit;

    // 動的レイヤーが開いていて明示的な onCancel がない場合は自動で最上位レイヤーを閉じる
    if (this.layerStack.length > 0) {
      return () => this.popLayer();
    }
    return null;
  }

  dispatchKey(e: KeyboardEvent): boolean {
    const focused = this.findFocusedNode();
    if (focused?.handleKeyDown?.(e)) {
      this.update();
      return true;
    }

    const key = e.key;
    if (key === 'Enter' || key === ' ' || key === 'z' || key === 'Z') {
      e.preventDefault();
      const onClick = focused?.onClick ?? this.findTopHandler('onClick');
      if (onClick) {
        onClick();
        this.update();
        return true;
      }
      if (this.layerStack.length > 0) {
        this.popLayer();
        this.update();
        return true;
      }
      return false;
    }

    if (key === 'Escape' || key === 'Backspace' || key === 'x' || key === 'X') {
      e.preventDefault();
      const cancelHandler = this.resolveCancelHandler(focused);
      if (cancelHandler) {
        cancelHandler();
        this.update();
        return true;
      }
      return false;
    }

    return false;
  }

  dispatchPointerMove(bx: number, by: number): boolean {
    const focused = this.findFocusedNode();
    if (focused?.handlePointerMove?.(bx, by)) {
      this.update();
      return true;
    }

    let cur = this.hitTest(bx, by);
    while (cur) {
      if (cur !== focused && cur.handlePointerMove?.(bx, by)) {
        this.update();
        return true;
      }
      cur = cur.parent;
    }
    return false;
  }

  dispatchPointerDown(bx: number, by: number, button: number): boolean {
    const focused = this.findFocusedNode();

    if (button === 2) {
      const cancelHandler = this.resolveCancelHandler(focused);
      if (cancelHandler) {
        cancelHandler();
        this.update();
        return true;
      }
      return false;
    }

    if (focused?.handlePointerDown?.(bx, by, button)) {
      this.update();
      return true;
    }

    let cur = this.hitTest(bx, by);
    while (cur) {
      if (cur !== focused && cur.handlePointerDown?.(bx, by, button)) {
        this.update();
        return true;
      }
      if (cur.onClick) {
        cur.onClick();
        this.update();
        return true;
      }
      cur = cur.parent;
    }

    const cancelHandler = this.resolveCancelHandler(focused);
    if (cancelHandler) {
      cancelHandler();
      this.update();
      return true;
    }

    return false;
  }

  update(): void {
    this.syncBindings();

    const collectPrevBounds = (node: UiNode) => {
      if (node.prevBounds) {
        this.clearQueue.push({
          bounds: node.prevBounds,
          targetParent: node.parent,
        });
        node.prevBounds = null;
      }
      for (const child of node.children) {
        collectPrevBounds(child);
      }
    };
    for (const root of this.rootNodes) {
      collectPrevBounds(root);
    }

    if (this.clearQueue.length > 0) {
      for (const req of this.clearQueue) {
        const { bounds, targetParent } = req;
        const eraseColor =
          targetParent instanceof FrameNode && targetParent.bgColor !== null
            ? targetParent.bgColor
            : this.options.screenBgColor ?? COLOR.BLACK;

        for (let dy = 0; dy < bounds.hBlocks; dy++) {
          for (let dx = 0; dx < bounds.wBlocks; dx++) {
            this.renderer.fillBlock(bounds.bx + dx, bounds.by + dy, eraseColor);
          }
        }

        this.markIntersectingNodesDirty(bounds, 0);
      }
      this.clearQueue = [];
    }

    for (let rootIdx = 0; rootIdx < this.rootNodes.length; rootIdx++) {
      const root = this.rootNodes[rootIdx];
      const renderedAny = this.renderSubtree(root);
      if (renderedAny && rootIdx + 1 < this.rootNodes.length) {
        this.markIntersectingNodesDirty(root.getAbsoluteBounds(), rootIdx + 1);
      }
    }
  }

  private renderSubtree(node: UiNode): boolean {
    if (!node.visible) return false;

    let rendered = false;
    if (node.isDirty) {
      node.render(this.renderer, this.fontCache);
      node.isDirty = false;
      rendered = true;

      for (const child of node.children) {
        this.forceRenderSubtree(child);
      }
    } else {
      for (const child of node.children) {
        if (this.renderSubtree(child)) {
          rendered = true;
        }
      }
    }
    return rendered;
  }

  private forceRenderSubtree(node: UiNode): void {
    if (!node.visible) return;
    node.render(this.renderer, this.fontCache);
    node.isDirty = false;
    for (const child of node.children) {
      this.forceRenderSubtree(child);
    }
  }

  private markIntersectingNodesDirty(clearBounds: NodeBounds, startRootIdx: number): void {
    const checkSubtree = (node: UiNode) => {
      if (!node.visible) return;

      const nodeBounds = node.getAbsoluteBounds();
      if (intersects(clearBounds, nodeBounds)) {
        node.isDirty = true;
      }

      for (const child of node.children) {
        checkSubtree(child);
      }
    };

    for (let i = startRootIdx; i < this.rootNodes.length; i++) {
      checkSubtree(this.rootNodes[i]);
    }
  }

  markAllDirty(): void {
    for (const root of this.rootNodes) {
      root.markDirty();
    }
  }

  clearScreen(color?: number): void {
    const c = color ?? this.options.screenBgColor ?? COLOR.BLACK;
    this.renderer.clear(c);
    this.markAllDirty();
  }
}
