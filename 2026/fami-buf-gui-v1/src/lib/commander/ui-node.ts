import type { FrameBufferRenderer } from '../renderer/frame-buffer-renderer.js';
import type { FramePattern } from '../renderer/frame-patterns.js';
import { FRAME_PRESETS } from '../renderer/frame-patterns.js';
import { FontGlyphCache } from '../renderer/font-glyph-cache.js';
import { COLOR } from '../common/palette.js';

export interface NodeBounds {
  bx: number;
  by: number;
  wBlocks: number;
  hBlocks: number;
}

/**
 * 2つの矩形が重なっている（交差している）か判定 (AABB)
 */
export function intersects(a: NodeBounds, b: NodeBounds): boolean {
  return !(
    a.bx + a.wBlocks <= b.bx ||
    b.bx + b.wBlocks <= a.bx ||
    a.by + a.hBlocks <= b.by ||
    b.by + b.hBlocks <= a.by
  );
}

/**
 * 単一行の文字列をブロック座標に描画し、消費した横ブロック数を返す
 */
function renderSingleLine(
  renderer: FrameBufferRenderer,
  fontCache: FontGlyphCache,
  startBx: number,
  startBy: number,
  text: string,
  fgColor: number,
  bgColor: number | null,
  maxWidthBlocks?: number,
  customFont?: { half?: string; full?: string }
): number {
  let curBx = startBx;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\n') break;
    const glyph = fontCache.getGlyph(char, customFont);
    if (maxWidthBlocks !== undefined && curBx - startBx + glyph.widthBlocks > maxWidthBlocks) {
      break;
    }
    let blockIdx = 0;
    for (let by = 0; by < glyph.heightBlocks; by++) {
      for (let bx = 0; bx < glyph.widthBlocks; bx++) {
        const pat = glyph.blocks[blockIdx++];
        renderer.blit8x8Pattern(curBx + bx, startBy + by, pat, fgColor, bgColor);
      }
    }
    curBx += glyph.widthBlocks;
  }
  return curBx - startBx;
}

export abstract class UiNode {
  public id: string;
  public relBx: number;
  public relBy: number;
  public wBlocks: number;
  public hBlocks: number;
  public visible: boolean = true;
  public focused: boolean = false;
  public parent: UiNode | null = null;
  public children: UiNode[] = [];
  public isDirty: boolean = true;

  // 移動・サイズ変更前の古い絶対矩形（背景復元用）
  public prevBounds: NodeBounds | null = null;

  // コマンダーへの消去領域リクエストコールバック
  public onRequestClear?: (bounds: NodeBounds, targetParent: UiNode | null) => void;

  // 宣言的イベントハンドラ
  public onClick?: () => void;
  public onCancel?: () => void;

  constructor(id: string, relBx: number, relBy: number, wBlocks: number, hBlocks: number) {
    this.id = id;
    this.relBx = relBx;
    this.relBy = relBy;
    this.wBlocks = wBlocks;
    this.hBlocks = hBlocks;
  }

  getAbsolutePos(): { absBx: number; absBy: number } {
    if (!this.parent) {
      return { absBx: this.relBx, absBy: this.relBy };
    }
    const parentPos = this.parent.getAbsolutePos();
    return {
      absBx: parentPos.absBx + this.relBx,
      absBy: parentPos.absBy + this.relBy,
    };
  }

  getAbsoluteBounds(): NodeBounds {
    const { absBx, absBy } = this.getAbsolutePos();
    return {
      bx: absBx,
      by: absBy,
      wBlocks: this.wBlocks,
      hBlocks: this.hBlocks,
    };
  }

  /**
   * 指定ブロック座標がこのノードの可視領域内に含まれるか判定
   */
  containsBlock(bx: number, by: number): boolean {
    if (!this.visible) return false;
    const b = this.getAbsoluteBounds();
    return bx >= b.bx && bx < b.bx + b.wBlocks && by >= b.by && by < b.by + b.hBlocks;
  }

  setVisible(visible: boolean): this {
    if (this.visible !== visible) {
      this.visible = visible;
      if (!visible) {
        if (this.onRequestClear) {
          this.onRequestClear(this.getAbsoluteBounds(), this.parent);
        }
      } else {
        this.markDirty();
      }
    }
    return this;
  }

  setFocused(focused: boolean): this {
    this.focused = focused;
    return this;
  }

  addChild(child: UiNode): this {
    if (child.parent) {
      child.parent.removeChild(child);
    }
    child.parent = this;
    child.onRequestClear = this.onRequestClear;
    this.children.push(child);
    child.markDirty();
    this.markDirty();
    return this;
  }

  removeChild(child: UiNode): boolean {
    const idx = this.children.indexOf(child);
    if (idx !== -1) {
      if (child.visible && this.onRequestClear) {
        this.onRequestClear(child.getAbsoluteBounds(), this);
      }
      this.children.splice(idx, 1);
      child.parent = null;
      child.markDirty();
      this.markDirty();
      return true;
    }
    return false;
  }

  setPosition(relBx: number, relBy: number): this {
    if (this.relBx !== relBx || this.relBy !== relBy) {
      this.recordPrevBounds();
      this.relBx = relBx;
      this.relBy = relBy;
      this.markDirty();
    }
    return this;
  }

  setSize(wBlocks: number, hBlocks: number): this {
    if (this.wBlocks !== wBlocks || this.hBlocks !== hBlocks) {
      this.recordPrevBounds();
      this.wBlocks = wBlocks;
      this.hBlocks = hBlocks;
      this.markDirty();
    }
    return this;
  }

  markDirty(): void {
    this.isDirty = true;
    for (const child of this.children) {
      child.markDirty();
    }
    if (this.parent && !this.parent.isDirty) {
      this.parent.markSelfDirty();
    }
  }

  markSelfDirty(): void {
    this.isDirty = true;
  }

  protected recordPrevBounds(): void {
    if (!this.prevBounds) {
      this.prevBounds = this.getAbsoluteBounds();
    }
  }

  /**
   * フォーカス対象になり得るノードかどうか
   */
  isFocusable(): boolean {
    return this.focused || Boolean(this.onClick || this.onCancel);
  }

  handleKeyDown?(e: KeyboardEvent): boolean;
  handlePointerMove?(bx: number, by: number): boolean;
  handlePointerDown?(bx: number, by: number, button: number): boolean;

  abstract render(renderer: FrameBufferRenderer, fontCache: FontGlyphCache): void;
}

export class FrameNode extends UiNode {
  public pattern: FramePattern;
  public fgColor: number;
  public bgColor: number | null;

  constructor(
    id: string,
    relBx: number,
    relBy: number,
    wBlocks: number,
    hBlocks: number,
    pattern: FramePattern = FRAME_PRESETS.rounded,
    fgColor = COLOR.WHITE,
    bgColor: number | null = COLOR.BLACK
  ) {
    super(id, relBx, relBy, wBlocks, hBlocks);
    this.pattern = pattern;
    this.fgColor = fgColor;
    this.bgColor = bgColor;
  }

  setPattern(pattern: FramePattern): this {
    if (this.pattern !== pattern) {
      this.pattern = pattern;
      this.markDirty();
    }
    return this;
  }

  setColors(fgColor: number, bgColor?: number | null): this {
    const nextBg = bgColor === undefined ? this.bgColor : bgColor;
    if (this.fgColor !== fgColor || this.bgColor !== nextBg) {
      this.fgColor = fgColor;
      this.bgColor = nextBg;
      this.markDirty();
    }
    return this;
  }

  render(renderer: FrameBufferRenderer, _fontCache: FontGlyphCache): void {
    if (!this.visible) return;
    const { absBx, absBy } = this.getAbsolutePos();
    const w = this.wBlocks;
    const h = this.hBlocks;
    const p = this.pattern;

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        let pattern: number[];
        if (dy === 0 && dx === 0) pattern = p.topLeft;
        else if (dy === 0 && dx === w - 1) pattern = p.topRight;
        else if (dy === h - 1 && dx === 0) pattern = p.bottomLeft;
        else if (dy === h - 1 && dx === w - 1) pattern = p.bottomRight;
        else if (dy === 0) pattern = p.top;
        else if (dy === h - 1) pattern = p.bottom;
        else if (dx === 0) pattern = p.left;
        else if (dx === w - 1) pattern = p.right;
        else pattern = p.center;

        renderer.blit8x8Pattern(absBx + dx, absBy + dy, pattern, this.fgColor, this.bgColor);
      }
    }
  }
}

export class TextNode extends UiNode {
  public text: string;
  public fgColor: number;
  public bgColor: number | null;
  public maxWidthBlocks?: number;
  public maxHeightBlocks?: number;
  public lineSpacingBlocks: number;
  public customFont?: { half?: string; full?: string };

  constructor(
    id: string,
    relBx: number,
    relBy: number,
    text: string,
    fgColor = COLOR.WHITE,
    bgColor: number | null = null,
    maxWidthBlocks?: number,
    maxHeightBlocks?: number,
    lineSpacingBlocks = 2,
    customFont?: { half?: string; full?: string }
  ) {
    super(id, relBx, relBy, maxWidthBlocks ?? 0, 2);
    this.text = text;
    this.fgColor = fgColor;
    this.bgColor = bgColor;
    this.maxWidthBlocks = maxWidthBlocks;
    this.maxHeightBlocks = maxHeightBlocks;
    this.lineSpacingBlocks = lineSpacingBlocks;
    this.customFont = customFont;
  }

  setText(text: string): this {
    if (this.text !== text) {
      this.recordPrevBounds();
      this.text = text;
      this.markDirty();
    }
    return this;
  }

  setColors(fgColor: number, bgColor?: number | null): this {
    const nextBg = bgColor === undefined ? this.bgColor : bgColor;
    if (this.fgColor !== fgColor || this.bgColor !== nextBg) {
      this.fgColor = fgColor;
      this.bgColor = nextBg;
      this.markDirty();
    }
    return this;
  }

  setMaxWidthBlocks(maxWidthBlocks?: number): this {
    if (this.maxWidthBlocks !== maxWidthBlocks) {
      this.recordPrevBounds();
      this.maxWidthBlocks = maxWidthBlocks;
      this.wBlocks = maxWidthBlocks ?? 0;
      this.markDirty();
    }
    return this;
  }

  setMaxHeightBlocks(maxHeightBlocks?: number): this {
    if (this.maxHeightBlocks !== maxHeightBlocks) {
      this.recordPrevBounds();
      this.maxHeightBlocks = maxHeightBlocks;
      this.markDirty();
    }
    return this;
  }

  setFont(font: { half?: string; full?: string }): this {
    this.recordPrevBounds();
    this.customFont = font;
    this.markDirty();
    return this;
  }

  render(renderer: FrameBufferRenderer, fontCache: FontGlyphCache): void {
    if (!this.visible) return;
    const { absBx, absBy } = this.getAbsolutePos();
    let curBx = absBx;
    let curBy = absBy;

    let maxW = this.maxWidthBlocks;
    if (maxW === undefined && this.parent && this.parent.wBlocks > 0) {
      maxW = Math.max(1, this.parent.wBlocks - this.relBx - 1);
    }

    let maxH = this.maxHeightBlocks;
    if (maxH === undefined && this.parent && this.parent.hBlocks > 0) {
      maxH = Math.max(1, this.parent.hBlocks - this.relBy - 1);
    }

    const rowStartBx = absBx;
    let maxUsedWidth = 0;
    let lines = 1;

    for (let i = 0; i < this.text.length; i++) {
      const char = this.text[i];
      if (char === '\n') {
        curBx = rowStartBx;
        curBy += this.lineSpacingBlocks;
        lines++;
        if (maxH !== undefined && curBy + 2 > absBy + maxH) {
          break;
        }
        continue;
      }

      const glyph = fontCache.getGlyph(char, this.customFont);

      if (maxW !== undefined && curBx + glyph.widthBlocks > rowStartBx + maxW) {
        curBx = rowStartBx;
        curBy += this.lineSpacingBlocks;
        lines++;
        if (maxH !== undefined && curBy + 2 > absBy + maxH) {
          break;
        }
      }

      if (maxH !== undefined && curBy + 2 > absBy + maxH) {
        break;
      }

      let blockIdx = 0;
      for (let by = 0; by < glyph.heightBlocks; by++) {
        for (let bx = 0; bx < glyph.widthBlocks; bx++) {
          const pat = glyph.blocks[blockIdx++];
          renderer.blit8x8Pattern(curBx + bx, curBy + by, pat, this.fgColor, this.bgColor);
        }
      }
      curBx += glyph.widthBlocks;
      maxUsedWidth = Math.max(maxUsedWidth, curBx - rowStartBx);
    }

    this.wBlocks = this.maxWidthBlocks ?? maxUsedWidth;
    this.hBlocks = lines * this.lineSpacingBlocks;
  }
}

export interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  fgColor?: number;
  data?: unknown;
  onSelect?: (item: MenuItem) => void;
}

export interface MenuNodeOptions {
  columns?: number;
  columnWidthBlocks?: number;
  rowSpacingBlocks?: number;
  fgColor?: number;
  bgColor?: number | null;
  selectedFgColor?: number;
  disabledColor?: number;
  cursorColor?: number;
  cursorChar?: string;
  focused?: boolean;
  customFont?: { half?: string; full?: string };
}

/**
 * 選択可能なリストメニューUIノード（キーボード・ポインター入力対応）
 */
export class MenuNode extends UiNode {
  public items: MenuItem[];
  public selectedIndex: number = 0;
  public columns: number;
  public columnWidthBlocks: number;
  public rowSpacingBlocks: number;
  public fgColor: number;
  public bgColor: number | null;
  public selectedFgColor: number;
  public disabledColor: number;
  public cursorColor: number;
  public cursorChar: string;
  public customFont?: { half?: string; full?: string };

  constructor(
    id: string,
    relBx: number,
    relBy: number,
    items: readonly MenuItem[] = [],
    options: MenuNodeOptions = {}
  ) {
    super(id, relBx, relBy, 0, 0);
    this.items = [...items];
    this.columns = Math.max(1, options.columns ?? 1);
    this.columnWidthBlocks = options.columnWidthBlocks ?? 10;
    this.rowSpacingBlocks = options.rowSpacingBlocks ?? 2;
    this.fgColor = options.fgColor ?? COLOR.WHITE;
    this.bgColor = options.bgColor ?? null;
    this.selectedFgColor = options.selectedFgColor ?? COLOR.YELLOW;
    this.disabledColor = options.disabledColor ?? COLOR.GRAY;
    this.cursorColor = options.cursorColor ?? COLOR.BRIGHT_RED;
    this.cursorChar = options.cursorChar ?? '>';
    this.focused = options.focused ?? true;
    this.customFont = options.customFont;
    this.recalculateBounds();
  }

  private recalculateBounds(): void {
    const rows = Math.max(1, Math.ceil(this.items.length / this.columns));
    this.wBlocks = this.columns * this.columnWidthBlocks;
    this.hBlocks = rows * this.rowSpacingBlocks;
  }

  setItems(items: readonly MenuItem[]): this {
    const isSame =
      this.items.length === items.length &&
      this.items.every(
        (prev, i) =>
          prev.id === items[i].id &&
          prev.label === items[i].label &&
          prev.disabled === items[i].disabled &&
          prev.fgColor === items[i].fgColor
      );

    this.items = [...items];
    if (isSame) {
      return this;
    }

    this.recordPrevBounds();
    if (this.items.length === 0) {
      this.selectedIndex = 0;
    } else if (this.selectedIndex >= this.items.length) {
      this.selectedIndex = this.items.length - 1;
    }
    this.recalculateBounds();
    this.markDirty();
    return this;
  }

  setSelectedIndex(index: number): this {
    if (this.items.length === 0) return this;
    const clamped = Math.max(0, Math.min(this.items.length - 1, index));
    if (this.selectedIndex !== clamped) {
      this.selectedIndex = clamped;
      this.markDirty();
    }
    return this;
  }

  override setFocused(focused: boolean): this {
    if (this.focused !== focused) {
      this.focused = focused;
      this.markDirty();
    }
    return this;
  }

  /**
   * 方向入力（dx, dy）でカーソルを移動する
   */
  moveCursor(dx: number, dy: number): boolean {
    if (this.items.length === 0) return false;
    const cols = this.columns;
    const rows = Math.ceil(this.items.length / cols);
    let col = this.selectedIndex % cols;
    let row = Math.floor(this.selectedIndex / cols);

    if (dx !== 0) {
      col = (col + dx + cols) % cols;
    }
    if (dy !== 0) {
      row = (row + dy + rows) % rows;
    }

    let nextIndex = row * cols + col;
    if (nextIndex >= this.items.length) {
      nextIndex = this.items.length - 1;
    }
    if (nextIndex !== this.selectedIndex) {
      this.selectedIndex = nextIndex;
      this.markDirty();
      return true;
    }
    return false;
  }

  /**
   * 絶対ブロック座標に対応するメニュー項目インデックスを返す（該当なしは -1）
   */
  getItemIndexAtBlock(absBx: number, absBy: number): number {
    if (!this.visible || this.items.length === 0) return -1;
    const { absBx: originX, absBy: originY } = this.getAbsolutePos();
    const localX = absBx - originX;
    const localY = absBy - originY;
    if (localX < 0 || localY < 0) return -1;

    const col = Math.floor(localX / this.columnWidthBlocks);
    const row = Math.floor(localY / this.rowSpacingBlocks);
    if (col < 0 || col >= this.columns) return -1;

    const idx = row * this.columns + col;
    if (idx < 0 || idx >= this.items.length) return -1;
    return idx;
  }

  /**
   * 現在選択中の有効な項目を返す（無効または空の場合は null）
   */
  selectCurrent(): MenuItem | null {
    if (this.items.length === 0) return null;
    const item = this.items[this.selectedIndex];
    if (!item || item.disabled) return null;
    return item;
  }

  override isFocusable(): boolean {
    return true;
  }

  handleKeyDown(e: KeyboardEvent): boolean {
    const key = e.key;
    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      e.preventDefault();
      this.moveCursor(0, -1);
      return true;
    }
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      e.preventDefault();
      this.moveCursor(0, 1);
      return true;
    }
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      e.preventDefault();
      this.moveCursor(-1, 0);
      return true;
    }
    if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      e.preventDefault();
      this.moveCursor(1, 0);
      return true;
    }
    if (key === 'Enter' || key === ' ' || key === 'z' || key === 'Z') {
      e.preventDefault();
      const item = this.selectCurrent();
      if (item?.onSelect) {
        item.onSelect(item);
      }
      return true;
    }
    if (key === 'Escape' || key === 'Backspace' || key === 'x' || key === 'X') {
      if (this.onCancel) {
        e.preventDefault();
        this.onCancel();
        return true;
      }
      return false;
    }
    return false;
  }

  handlePointerMove(bx: number, by: number): boolean {
    const idx = this.getItemIndexAtBlock(bx, by);
    if (idx !== -1 && idx !== this.selectedIndex) {
      this.setSelectedIndex(idx);
      return true;
    }
    return false;
  }

  handlePointerDown(bx: number, by: number, button: number): boolean {
    if (button !== 0) return false;
    const idx = this.getItemIndexAtBlock(bx, by);
    if (idx !== -1) {
      this.setSelectedIndex(idx);
      const item = this.selectCurrent();
      if (item?.onSelect) {
        item.onSelect(item);
      }
      return true;
    }
    return false;
  }

  render(renderer: FrameBufferRenderer, fontCache: FontGlyphCache): void {
    if (!this.visible) return;
    const { absBx, absBy } = this.getAbsolutePos();
    this.recalculateBounds();

    // メニュー領域の背景をクリア（親フレームの背景色があればそれを使う）
    const clearBg =
      this.bgColor !== null
        ? this.bgColor
        : this.parent instanceof FrameNode && this.parent.bgColor !== null
        ? this.parent.bgColor
        : null;

    if (clearBg !== null) {
      for (let dy = 0; dy < this.hBlocks; dy++) {
        for (let dx = 0; dx < this.wBlocks; dx++) {
          renderer.fillBlock(absBx + dx, absBy + dy, clearBg);
        }
      }
    }

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const col = i % this.columns;
      const row = Math.floor(i / this.columns);
      const itemBx = absBx + col * this.columnWidthBlocks;
      const itemBy = absBy + row * this.rowSpacingBlocks;

      const isSelected = i === this.selectedIndex;
      if (isSelected && this.focused) {
        renderSingleLine(
          renderer,
          fontCache,
          itemBx,
          itemBy,
          this.cursorChar,
          this.cursorColor,
          this.bgColor,
          1,
          this.customFont
        );
      }

      const labelColor = item.disabled
        ? this.disabledColor
        : isSelected && this.focused
        ? this.selectedFgColor
        : (item.fgColor ?? this.fgColor);

      const maxLabelWidth = Math.max(1, this.columnWidthBlocks - 1);
      renderSingleLine(
        renderer,
        fontCache,
        itemBx + 1,
        itemBy,
        item.label,
        labelColor,
        this.bgColor,
        maxLabelWidth,
        this.customFont
      );
    }
  }
}
