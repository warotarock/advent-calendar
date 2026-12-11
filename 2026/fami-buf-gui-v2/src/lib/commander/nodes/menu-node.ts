import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode, renderSingleLine } from './ui-node';
import { FrameNode } from './frame-node';

export interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  color?: number;
  data?: unknown;
  onSelect?: (item: MenuItem) => void;
}

export interface MenuNodeOptions {
  columns?: number;
  columnWidth?: number;
  rowSpacing?: number;
  color?: number;
  background?: number | null;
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
  public columnWidth: number;
  public rowSpacing: number;
  public color: number;
  public background: number | null;
  public selectedFgColor: number;
  public disabledColor: number;
  public cursorColor: number;
  public cursorChar: string;
  public customFont?: { half?: string; full?: string };

  constructor(
    id: string,
    x: number,
    y: number,
    items: readonly MenuItem[] = [],
    options: MenuNodeOptions = {}
  ) {
    super(id, x, y, 0, 0);
    this.items = [...items];
    this.columns = Math.max(1, options.columns ?? 1);
    this.columnWidth = options.columnWidth ?? 10;
    this.rowSpacing = options.rowSpacing ?? 2;
    this.color = options.color ?? COLOR.WHITE;
    this.background = options.background ?? null;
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
    this.width = this.columns * this.columnWidth;
    this.height = rows * this.rowSpacing;
  }

  setItems(items: readonly MenuItem[]): this {
    const isSame =
      this.items.length === items.length &&
      this.items.every(
        (prev, i) =>
          prev.id === items[i].id &&
          prev.label === items[i].label &&
          prev.disabled === items[i].disabled &&
          prev.color === items[i].color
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

  getItemIndexAtBlock(bx: number, by: number): number {
    if (!this.visible || this.items.length === 0) return -1;
    const { x: originX, y: originY } = this.getAbsolutePos();
    const localX = bx - originX;
    const localY = by - originY;
    if (localX < 0 || localY < 0) return -1;

    const col = Math.floor(localX / this.columnWidth);
    const row = Math.floor(localY / this.rowSpacing);
    if (col < 0 || col >= this.columns) return -1;

    const idx = row * this.columns + col;
    if (idx < 0 || idx >= this.items.length) return -1;
    return idx;
  }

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
    const { x, y } = this.getAbsolutePos();
    this.recalculateBounds();

    const clearBg =
      this.background !== null
        ? this.background
        : this.parent instanceof FrameNode && this.parent.background !== null
        ? this.parent.background
        : null;

    if (clearBg !== null) {
      for (let dy = 0; dy < this.height; dy++) {
        for (let dx = 0; dx < this.width; dx++) {
          renderer.fillBlock(x + dx, y + dy, clearBg);
        }
      }
    }

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const col = i % this.columns;
      const row = Math.floor(i / this.columns);
      const itemX = x + col * this.columnWidth;
      const itemY = y + row * this.rowSpacing;

      const isSelected = i === this.selectedIndex;
      if (isSelected && this.focused) {
        renderSingleLine(
          renderer,
          fontCache,
          itemX,
          itemY,
          this.cursorChar,
          this.cursorColor,
          this.background,
          1,
          this.customFont
        );
      }

      const labelColor = item.disabled
        ? this.disabledColor
        : isSelected && this.focused
        ? this.selectedFgColor
        : (item.color ?? this.color);

      const maxLabelWidth = Math.max(1, this.columnWidth - 1);
      renderSingleLine(
        renderer,
        fontCache,
        itemX + 1,
        itemY,
        item.label,
        labelColor,
        this.background,
        maxLabelWidth,
        this.customFont
      );
    }
  }
}
