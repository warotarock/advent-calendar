import type { FrameBufferRenderer } from '../renderer/frame-buffer-renderer';
import { FontGlyphCache, type FontConfig } from '../renderer/font-glyph-cache';
import type { Bindable, UiState } from '../common/types';
import {
  UiNode,
  FrameNode,
  TextNode,
  MenuNode,
  IconButtonNode,
  SliderNode,
  CheckboxNode,
  type MenuItem,
  type MenuNodeOptions,
  type IconButtonOptions,
  type IconSource,
  type SliderNodeOptions,
  type CheckboxNodeOptions,
  type NodeBounds,
  type NodeContext,
  intersects,
} from './nodes/index';
import { type FramePattern, FRAME_PRESETS } from '../renderer/frame-patterns';
import { COLOR } from '../common/palette';

export type FrameStyle = 'rounded' | 'square' | 'double' | FramePattern;

export interface FrameDef {
  type: 'frame';
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  style?: Bindable<FrameStyle>;
  color?: Bindable<number>;
  background?: Bindable<number | null>;
  visible?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  onClick?: () => void;
  onCancel?: () => void;
  onMount?: (ctx: NodeContext<FrameNode>) => void;
  children?: readonly UiNodeDef[];
}

export interface TextDef {
  type: 'text';
  id?: string;
  x: number;
  y: number;
  text: Bindable<string>;
  color?: Bindable<number>;
  background?: Bindable<number | null>;
  maxWidth?: number;
  maxHeight?: number;
  lineHeight?: number;
  visible?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  onClick?: () => void;
  onCancel?: () => void;
  onMount?: (ctx: NodeContext<TextNode>) => void;
  font?: { half?: string; full?: string };
}

export interface MenuDef {
  type: 'menu';
  id?: string;
  x: number;
  y: number;
  items?: Bindable<readonly MenuItem[]>;
  focused?: Bindable<boolean>;
  visible?: Bindable<boolean>;
  onCancel?: () => void;
  onClick?: () => void;
  onMount?: (ctx: NodeContext<MenuNode>) => void;
  options?: MenuNodeOptions;
}

export interface IconButtonDef {
  type: 'iconButton';
  id?: string;
  x: number;
  y: number;
  label: Bindable<string>;
  icon?: Bindable<IconSource>;
  disabled?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  visible?: Bindable<boolean>;
  onClick?: () => void;
  onCancel?: () => void;
  onMount?: (ctx: NodeContext<IconButtonNode>) => void;
  options?: IconButtonOptions;
}

export interface SliderDef {
  type: 'slider';
  id?: string;
  x: number;
  y: number;
  value?: Bindable<number>;
  disabled?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  visible?: Bindable<boolean>;
  onChange?: (value: number) => void;
  onClick?: () => void;
  onCancel?: () => void;
  onMount?: (ctx: NodeContext<SliderNode>) => void;
  options?: SliderNodeOptions;
}

export interface CheckboxDef {
  type: 'checkbox';
  id?: string;
  x: number;
  y: number;
  label: Bindable<string>;
  checked?: Bindable<boolean>;
  disabled?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  visible?: Bindable<boolean>;
  onChange?: (checked: boolean) => void;
  onClick?: () => void;
  onCancel?: () => void;
  onMount?: (ctx: NodeContext<CheckboxNode>) => void;
  options?: CheckboxNodeOptions;
}

export interface CustomNodeDef<T extends UiNode = UiNode> {
  type?: never;
  nodeof: T;
  id?: string;
  visible?: Bindable<boolean>;
  focused?: Bindable<boolean>;
  onClick?: () => void;
  onCancel?: () => void;
  onMount?: (ctx: NodeContext<T>) => void;
}

export type UiNodeDef =
  | FrameDef
  | TextDef
  | MenuDef
  | IconButtonDef
  | SliderDef
  | CheckboxDef
  | CustomNodeDef;

type NodeInstanceType<D extends UiNodeDef> = D extends FrameDef
  ? FrameNode
  : D extends TextDef
  ? TextNode
  : D extends MenuDef
  ? MenuNode
  : D extends IconButtonDef
  ? IconButtonNode
  : D extends SliderDef
  ? SliderNode
  : D extends CheckboxDef
  ? CheckboxNode
  : D extends CustomNodeDef<infer N>
  ? N
  : UiNode;

type FlattenDefs<T extends UiNodeDef> = T extends FrameDef
  ? T | (T['children'] extends readonly UiNodeDef[] ? FlattenDefs<T['children'][number]> : never)
  : T;

export type MountedNodes<T extends readonly UiNodeDef[]> = {
  [D in FlattenDefs<T[number]> as D extends { id: infer Id extends string }
    ? Id
    : never]: NodeInstanceType<D>;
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

interface TickerEntry {
  intervalMs: number;
  elapsedMs: number;
  callback: (dt: number) => void;
  owner: UiNode | null;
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
  private nodeCleanups: Map<UiNode, Array<() => void>> = new Map();
  private tickers: TickerEntry[] = [];
  private tickerRafId: number = 0;
  private lastTickTime: number = 0;
  private activePointerNode: UiNode | null = null;
  private hoveredNode: UiNode | null = null;
  private autoIdCounter = 0;
  private updatePending = false;
  private microtaskQueued = false;
  private isUpdating = false;
  private isBuilding = false;

  // 消去・復元が要求された矩形領域のキュー
  private clearQueue: ClearRequest[] = [];

  constructor(renderer: FrameBufferRenderer, options: FamiCommanderOptions = {}) {
    this.renderer = renderer;
    this.options = options;
    this.fontCache = new FontGlyphCache(options.font);
  }

  /**
   * 同一イベント処理内の複数の変更をまとめ、マイクロタスクで1回だけ update() を実行するよう予約する
   */
  scheduleUpdate(): void {
    if (this.isUpdating || this.isBuilding) return;
    this.updatePending = true;
    if (!this.microtaskQueued) {
      this.microtaskQueued = true;
      queueMicrotask(() => {
        this.microtaskQueued = false;
        if (this.updatePending) {
          this.update();
        }
      });
    }
  }

  /**
   * 関数呼び出しで値を参照でき、変更時に自動で再描画を予約する状態オブジェクトを生成する
   */
  state<T>(initialValue: T): UiState<T> {
    let current = initialValue;
    const applyNext = (nextValue: T) => {
      if (!Object.is(current, nextValue)) {
        current = nextValue;
        this.scheduleUpdate();
      }
    };

    const getter = (() => current) as UiState<T>;
    getter.set = (nextValue: T) => {
      applyNext(nextValue);
    };
    getter.update = (updater: (prev: T) => T) => {
      applyNext(updater(current));
    };
    return getter;
  }

  setDefaultFont(config: FontConfig): void {
    this.fontCache.setFont(config);
    for (const node of this.nodeRegistry.values()) {
      node.markDirty();
    }
    this.scheduleUpdate();
  }

  requestClear(bounds: NodeBounds, targetParent: UiNode | null): void {
    this.clearQueue.push({ bounds, targetParent });
    this.scheduleUpdate();
  }

  /**
   * 指定間隔（ms、0以下で毎フレーム）で実行されるTickerを登録する（mount再実行またはdispose時に自動解除）
   */
  addTicker(intervalMs: number, callback: (dt: number) => void): () => void {
    return this.registerTicker(intervalMs, callback, null);
  }

  private registerTicker(
    intervalMs: number,
    callback: (dt: number) => void,
    owner: UiNode | null
  ): () => void {
    const entry: TickerEntry = {
      intervalMs,
      elapsedMs: 0,
      callback,
      owner,
    };
    this.tickers.push(entry);
    this.ensureTickerLoop();

    return () => {
      const idx = this.tickers.indexOf(entry);
      if (idx !== -1) {
        this.tickers.splice(idx, 1);
        this.stopTickerLoopIfEmpty();
      }
    };
  }

  private ensureTickerLoop(): void {
    if (this.tickerRafId !== 0 || this.tickers.length === 0) return;
    this.lastTickTime = performance.now();
    const step = (now: number) => {
      this.tickerRafId = 0;
      const dtMs = Math.max(0, now - this.lastTickTime);
      this.lastTickTime = now;

      let ranAny = false;
      // 実行中に解除されても安全なようにスナップショットで走査
      const snapshot = [...this.tickers];
      for (const entry of snapshot) {
        if (!this.tickers.includes(entry)) continue;
        if (entry.intervalMs <= 0) {
          entry.callback(dtMs / 1000);
          ranAny = true;
        } else {
          entry.elapsedMs += dtMs;
          if (entry.elapsedMs >= entry.intervalMs) {
            const elapsedSec = entry.elapsedMs / 1000;
            entry.elapsedMs = entry.elapsedMs % entry.intervalMs;
            entry.callback(elapsedSec);
            ranAny = true;
          }
        }
      }

      if (ranAny) {
        this.update();
      }

      if (this.tickers.length > 0) {
        this.tickerRafId = requestAnimationFrame(step);
      }
    };
    this.tickerRafId = requestAnimationFrame(step);
  }

  private stopTickerLoopIfEmpty(): void {
    if (this.tickers.length === 0 && this.tickerRafId !== 0) {
      cancelAnimationFrame(this.tickerRafId);
      this.tickerRafId = 0;
    }
  }

  /**
   * 登録されている全ノードのクリーンアップと全Tickerを破棄する
   */
  dispose(): void {
    this.updatePending = false;
    for (const root of this.rootNodes) {
      this.unregisterSubtree(root);
    }
    this.tickers = [];
    this.stopTickerLoopIfEmpty();
    this.rootNodes = [];
    this.baseNodes = [];
    this.layerStack = [];
    this.baseFocusSnapshot.clear();
    this.nodeRegistry.clear();
    this.nodeBindings.clear();
    this.nodeCleanups.clear();
    this.clearQueue = [];
    this.activePointerNode = null;
    this.hoveredNode = null;
  }

  mount<const T extends readonly UiNodeDef[]>(defs: T): MountedNodes<T> {
    this.dispose();
    this.autoIdCounter = 0;

    this.isBuilding = true;
    try {
      for (const def of defs) {
        const node = this.buildNode(def);
        this.rootNodes.push(node);
        this.baseNodes.push(node);
      }
    } finally {
      this.isBuilding = false;
    }

    this.scheduleUpdate();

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

    let rootNode: UiNode;
    this.isBuilding = true;
    try {
      rootNode = this.buildNode(def);
    } finally {
      this.isBuilding = false;
    }
    this.rootNodes.push(rootNode);
    const entry: LayerEntry = {
      rootNode,
      hiddenTarget,
      modal: options.modal ?? true,
    };
    this.layerStack.push(entry);

    this.applyLayerFocus();
    this.scheduleUpdate();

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
    this.scheduleUpdate();
  }

  private unregisterSubtree(node: UiNode): void {
    node.onDirty = undefined;
    node.onRequestClear = undefined;
    this.nodeRegistry.delete(node.id);
    this.nodeBindings.delete(node);

    const cleanups = this.nodeCleanups.get(node);
    if (cleanups) {
      for (const cleanup of cleanups) {
        cleanup();
      }
      this.nodeCleanups.delete(node);
    }

    const beforeLen = this.tickers.length;
    this.tickers = this.tickers.filter((t) => t.owner !== node);
    if (this.tickers.length !== beforeLen) {
      this.stopTickerLoopIfEmpty();
    }

    if (this.activePointerNode === node) this.activePointerNode = null;
    if (this.hoveredNode === node) this.hoveredNode = null;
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
    const nodeId =
      def.id ??
      ('nodeof' in def && def.nodeof.id ? def.nodeof.id : `__node_${++this.autoIdCounter}`);
    let node: UiNode;

    if ('nodeof' in def) {
      const customNode = def.nodeof;
      customNode.id = nodeId;
      if (def.visible !== undefined) {
        customNode.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => customNode.setVisible(visFn()));
        }
      }
      node = customNode;
    } else if (def.type === 'frame') {
      const defaultFg = this.options.defaultFgColor ?? COLOR.WHITE;
      const defaultBg =
        this.options.frameDefaultBgColor !== undefined
          ? this.options.frameDefaultBgColor
          : COLOR.BLACK;

      const initStyle = def.style !== undefined ? resolveValue(def.style) : 'rounded';
      const initColor = def.color !== undefined ? resolveValue(def.color) : defaultFg;
      const initBackground = def.background !== undefined ? resolveValue(def.background) : defaultBg;

      const frame = new FrameNode(
        nodeId,
        def.x,
        def.y,
        def.width,
        def.height,
        resolveFramePattern(initStyle),
        initColor,
        initBackground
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
      if (
        (def.color !== undefined && isBindableFn(def.color)) ||
        (def.background !== undefined && isBindableFn(def.background))
      ) {
        const colorDef = def.color;
        const bgDef = def.background;
        bindings.push(() =>
          frame.setColors(
            colorDef !== undefined ? resolveValue(colorDef) : defaultFg,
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

      const menu = new MenuNode(nodeId, def.x, def.y, initItems, {
        color: this.options.defaultFgColor ?? COLOR.WHITE,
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
    } else if (def.type === 'iconButton') {
      const btn = new IconButtonNode(nodeId, def.x, def.y, resolveValue(def.label), {
        color: this.options.defaultFgColor ?? COLOR.WHITE,
        ...def.options,
        icon: def.icon !== undefined ? resolveValue(def.icon) : def.options?.icon,
        disabled: def.disabled !== undefined ? resolveValue(def.disabled) : def.options?.disabled,
        onClick: def.onClick ?? def.options?.onClick,
      });

      if (def.visible !== undefined) {
        btn.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => btn.setVisible(visFn()));
        }
      }
      if (isBindableFn(def.label)) {
        const labelFn = def.label;
        bindings.push(() => btn.setLabel(labelFn()));
      }
      if (def.icon !== undefined && isBindableFn(def.icon)) {
        const iconFn = def.icon;
        bindings.push(() => btn.setIcon(iconFn()));
      }
      if (def.disabled !== undefined && isBindableFn(def.disabled)) {
        const disFn = def.disabled;
        bindings.push(() => btn.setDisabled(disFn()));
      }
      node = btn;
    } else if (def.type === 'slider') {
      const slider = new SliderNode(nodeId, def.x, def.y, {
        color: this.options.defaultFgColor ?? COLOR.WHITE,
        ...def.options,
        value: def.value !== undefined ? resolveValue(def.value) : def.options?.value,
        disabled: def.disabled !== undefined ? resolveValue(def.disabled) : def.options?.disabled,
        onChange: def.onChange ?? def.options?.onChange,
      });

      if (def.visible !== undefined) {
        slider.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => slider.setVisible(visFn()));
        }
      }
      if (def.value !== undefined && isBindableFn(def.value)) {
        const valFn = def.value;
        bindings.push(() => slider.setValue(valFn()));
      }
      if (def.disabled !== undefined && isBindableFn(def.disabled)) {
        const disFn = def.disabled;
        bindings.push(() => slider.setDisabled(disFn()));
      }
      node = slider;
    } else if (def.type === 'checkbox') {
      const checkbox = new CheckboxNode(nodeId, def.x, def.y, resolveValue(def.label), {
        color: this.options.defaultFgColor ?? COLOR.WHITE,
        ...def.options,
        checked: def.checked !== undefined ? resolveValue(def.checked) : def.options?.checked,
        disabled: def.disabled !== undefined ? resolveValue(def.disabled) : def.options?.disabled,
        onChange: def.onChange ?? def.options?.onChange,
      });

      if (def.visible !== undefined) {
        checkbox.visible = resolveValue(def.visible);
        if (isBindableFn(def.visible)) {
          const visFn = def.visible;
          bindings.push(() => checkbox.setVisible(visFn()));
        }
      }
      if (isBindableFn(def.label)) {
        const labelFn = def.label;
        bindings.push(() => checkbox.setLabel(labelFn()));
      }
      if (def.checked !== undefined && isBindableFn(def.checked)) {
        const chkFn = def.checked;
        bindings.push(() => checkbox.setChecked(chkFn()));
      }
      if (def.disabled !== undefined && isBindableFn(def.disabled)) {
        const disFn = def.disabled;
        bindings.push(() => checkbox.setDisabled(disFn()));
      }
      node = checkbox;
    } else {
      const defaultFg = this.options.defaultFgColor ?? COLOR.WHITE;
      const initText = resolveValue(def.text);
      const initColor = def.color !== undefined ? resolveValue(def.color) : defaultFg;
      const initBackground = def.background !== undefined ? resolveValue(def.background) : null;

      const textNode = new TextNode(
        nodeId,
        def.x,
        def.y,
        initText,
        initColor,
        initBackground,
        def.maxWidth,
        def.maxHeight,
        def.lineHeight ?? 2,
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
      if (
        (def.color !== undefined && isBindableFn(def.color)) ||
        (def.background !== undefined && isBindableFn(def.background))
      ) {
        const colorDef = def.color;
        const bgDef = def.background;
        bindings.push(() =>
          textNode.setColors(
            colorDef !== undefined ? resolveValue(colorDef) : defaultFg,
            bgDef !== undefined ? resolveValue(bgDef) : null
          )
        );
      }

      node = textNode;
    }

    if ((!('type' in def) || def.type !== 'menu') && def.focused !== undefined) {
      node.focused = resolveValue(def.focused);
      if (isBindableFn(def.focused)) {
        const focusFn = def.focused;
        bindings.push(() => node.setFocused(focusFn()));
      }
    }

    node.onClick = def.onClick ?? node.onClick;
    node.onCancel = def.onCancel;
    const onRequestClear = (bounds: NodeBounds, targetParent: UiNode | null) =>
      this.requestClear(bounds, targetParent);
    const onDirty = () => this.scheduleUpdate();
    if ('nodeof' in def) {
      this.walkSubtree(node, (n) => {
        n.onRequestClear = onRequestClear;
        n.onDirty = onDirty;
      });
    } else {
      node.onRequestClear = onRequestClear;
      node.onDirty = onDirty;
    }

    if (bindings.length > 0) {
      this.nodeBindings.set(node, bindings);
    }
    this.nodeRegistry.set(node.id, node);

    // ライフサイクル onMount(ctx) の実行（クラス側・定義側の両方に対応）
    const addCleanup = (cleanup: () => void) => {
      let list = this.nodeCleanups.get(node);
      if (!list) {
        list = [];
        this.nodeCleanups.set(node, list);
      }
      list.push(cleanup);
    };
    const ctx: NodeContext<UiNode> = {
      node,
      addTicker: (intervalMs, callback) => this.registerTicker(intervalMs, callback, node),
      registerColor: (baseColor, alpha = 1) => {
        const colorIndex = this.renderer.registerColor(baseColor, alpha);
        addCleanup(() => this.renderer.unregisterColor(colorIndex));
        return colorIndex;
      },
      onDispose: addCleanup,
    };
    node.onMount?.(ctx);
    (def.onMount as ((c: NodeContext<UiNode>) => void) | undefined)?.(ctx);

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

  private getActiveScopeRoots(): UiNode[] {
    if (this.layerStack.length > 0) {
      const topLayer = this.layerStack[this.layerStack.length - 1];
      if (topLayer.modal) {
        return [topLayer.rootNode];
      }
    }
    return this.rootNodes;
  }

  private collectFocusableNodes(): UiNode[] {
    const result: UiNode[] = [];
    const walk = (node: UiNode) => {
      if (!node.visible) return;
      if (node.isFocusable()) {
        result.push(node);
      }
      for (const child of node.children) {
        walk(child);
      }
    };
    for (const root of this.getActiveScopeRoots()) {
      walk(root);
    }
    return result;
  }

  /**
   * アクティブスコープ内のフォーカスを指定ノードへ移す（nullで解除）
   */
  setFocus(target: UiNode | null): void {
    for (const root of this.getActiveScopeRoots()) {
      this.walkSubtree(root, (n) => {
        if (n !== target && n.focused) {
          n.setFocused(false);
        }
      });
    }
    if (target) {
      target.setFocused(true);
    }
  }

  /**
   * アクティブスコープ内のフォーカス可能ノード間でフォーカスを前後移動する
   */
  moveFocus(delta: 1 | -1): boolean {
    const focusables = this.collectFocusableNodes();
    if (focusables.length === 0) return false;

    const current = this.findFocusedNode();
    const curIdx = current ? focusables.indexOf(current) : -1;
    const nextIdx =
      curIdx === -1
        ? delta > 0
          ? 0
          : focusables.length - 1
        : (curIdx + delta + focusables.length) % focusables.length;

    this.setFocus(focusables[nextIdx]);
    return true;
  }

  dispatchKey(e: KeyboardEvent): boolean {
    if (e.key === 'Tab') {
      if (this.moveFocus(e.shiftKey ? -1 : 1)) {
        e.preventDefault();
        this.update();
        return true;
      }
      return false;
    }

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

  dispatchPointerMove(bx: number, by: number, buttons = 0, px?: number, py?: number): boolean {
    if (this.activePointerNode) {
      const handled = this.activePointerNode.handlePointerMove?.(bx, by, buttons, px, py) ?? false;
      if ((buttons & 1) === 0 && !handled) {
        this.activePointerNode = null;
      } else if (handled) {
        this.update();
        return true;
      }
    }

    let changed = false;
    const focused = this.findFocusedNode();
    if (focused?.handlePointerMove?.(bx, by, buttons, px, py)) {
      changed = true;
    }

    const hit = this.hitTest(bx, by);
    if (this.hoveredNode && this.hoveredNode !== hit && this.hoveredNode !== focused) {
      if (this.hoveredNode.handlePointerMove?.(bx, by, buttons, px, py)) {
        changed = true;
      }
    }

    let cur = hit;
    while (cur) {
      if (cur !== focused && cur.handlePointerMove?.(bx, by, buttons, px, py)) {
        changed = true;
      }
      cur = cur.parent;
    }
    this.hoveredNode = hit;

    if (changed) {
      this.update();
      return true;
    }
    return false;
  }

  dispatchPointerDown(bx: number, by: number, button: number, px?: number, py?: number): boolean {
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

    if (focused?.handlePointerDown?.(bx, by, button, px, py)) {
      this.activePointerNode = focused;
      this.update();
      return true;
    }

    const depthBefore = this.layerStack.length;
    let cur = this.hitTest(bx, by);
    while (cur) {
      if (cur !== focused && cur.handlePointerDown?.(bx, by, button, px, py)) {
        if (button === 0 && cur.isFocusable() && this.layerStack.length === depthBefore) {
          this.setFocus(cur);
        }
        this.activePointerNode = cur;
        this.update();
        return true;
      }
      if (cur.onClick) {
        if (button === 0 && cur.isFocusable() && this.layerStack.length === depthBefore) {
          this.setFocus(cur);
        }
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

  dispatchPointerUp(bx: number, by: number, button: number): boolean {
    if (this.activePointerNode) {
      const handled = this.activePointerNode.handlePointerUp?.(bx, by, button) ?? false;
      this.activePointerNode = null;
      if (handled) {
        this.update();
        return true;
      }
    }
    return false;
  }

  update(): void {
    this.updatePending = false;
    if (this.isUpdating) return;
    this.isUpdating = true;
    try {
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
            targetParent instanceof FrameNode && targetParent.background !== null
              ? targetParent.background
              : this.options.screenBgColor ?? COLOR.BLACK;

          for (let dy = 0; dy < bounds.height; dy++) {
            for (let dx = 0; dx < bounds.width; dx++) {
              this.renderer.fillBlock(bounds.x + dx, bounds.y + dy, eraseColor);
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
    } finally {
      this.isUpdating = false;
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
    this.scheduleUpdate();
  }
}
