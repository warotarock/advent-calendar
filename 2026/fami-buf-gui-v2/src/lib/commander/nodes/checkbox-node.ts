import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode, measureSingleLineBlocks, render16x16Icon, renderSingleLine } from './ui-node';
import { FrameNode } from './frame-node';

const CHECKBOX_UNCHECKED: readonly number[][] = [
  [0x00, 0x3f, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20],
  [0x00, 0xfc, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  [0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x3f, 0x00],
  [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0xfc, 0x00],
];

const CHECKBOX_CHECKED: readonly number[][] = [
  [0x00, 0x3f, 0x20, 0x20, 0x20, 0x20, 0x24, 0x26],
  [0x00, 0xfc, 0x04, 0x04, 0x0c, 0x1c, 0x34, 0x64],
  [0x27, 0x23, 0x21, 0x20, 0x20, 0x20, 0x3f, 0x00],
  [0xc4, 0x84, 0x04, 0x04, 0x04, 0x04, 0xfc, 0x00],
];

export interface CheckboxNodeOptions {
  checked?: boolean;
  fgColor?: number;
  bgColor?: number | null;
  boxColor?: number;
  checkedColor?: number;
  activeColor?: number;
  disabledColor?: number;
  disabled?: boolean;
  focused?: boolean;
  customFont?: { half?: string; full?: string };
  onChange?: (checked: boolean) => void;
}

/**
 * チェック状態のトグルとラベル表示を行うチェックボックスUIノード
 */
export class CheckboxNode extends UiNode {
  public label: string;
  public checked: boolean;
  public fgColor: number;
  public bgColor: number | null;
  public boxColor: number;
  public checkedColor: number;
  public activeColor: number;
  public disabledColor: number;
  public disabled: boolean;
  public hovered: boolean = false;
  public customFont?: { half?: string; full?: string };
  public onChange?: (checked: boolean) => void;

  constructor(
    id: string,
    relBx: number,
    relBy: number,
    label: string,
    options: CheckboxNodeOptions = {}
  ) {
    super(id, relBx, relBy, 0, 2);
    this.label = label;
    this.checked = options.checked ?? false;
    this.fgColor = options.fgColor ?? COLOR.WHITE;
    this.bgColor = options.bgColor ?? null;
    this.boxColor = options.boxColor ?? COLOR.WHITE;
    this.checkedColor = options.checkedColor ?? COLOR.BRIGHT_GREEN;
    this.activeColor = options.activeColor ?? COLOR.YELLOW;
    this.disabledColor = options.disabledColor ?? COLOR.GRAY;
    this.disabled = options.disabled ?? false;
    this.focused = options.focused ?? false;
    this.customFont = options.customFont;
    this.onChange = options.onChange;
    this.recalculateBounds();
  }

  private recalculateBounds(): void {
    const labelWidth = measureSingleLineBlocks(this.label);
    // ボックス(2) + 余白(1) + ラベル
    this.wBlocks = 2 + (labelWidth > 0 ? 1 + labelWidth : 0);
    this.hBlocks = 2;
  }

  setLabel(label: string): this {
    if (this.label !== label) {
      this.recordPrevBounds();
      this.label = label;
      this.recalculateBounds();
      this.markDirty();
    }
    return this;
  }

  setChecked(checked: boolean): this {
    if (this.checked !== checked) {
      this.checked = checked;
      this.markDirty();
    }
    return this;
  }

  toggle(): boolean {
    if (this.disabled) return false;
    this.checked = !this.checked;
    this.markDirty();
    this.onChange?.(this.checked);
    return true;
  }

  setDisabled(disabled: boolean): this {
    if (this.disabled !== disabled) {
      this.disabled = disabled;
      this.markDirty();
    }
    return this;
  }

  setHovered(hovered: boolean): this {
    if (this.hovered !== hovered) {
      this.hovered = hovered;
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

  override isFocusable(): boolean {
    return !this.disabled;
  }

  handleKeyDown(e: KeyboardEvent): boolean {
    if (this.disabled) return false;
    const key = e.key;
    if (key === 'Enter' || key === ' ' || key === 'z' || key === 'Z') {
      e.preventDefault();
      this.toggle();
      return true;
    }
    return false;
  }

  handlePointerMove(bx: number, by: number): boolean {
    const hit = this.containsBlock(bx, by);
    if (hit !== this.hovered) {
      this.setHovered(hit);
      return true;
    }
    return false;
  }

  handlePointerDown(bx: number, by: number, button: number): boolean {
    if (button !== 0 || this.disabled) return false;
    if (this.containsBlock(bx, by)) {
      this.toggle();
      return true;
    }
    return false;
  }

  render(renderer: FrameBufferRenderer, fontCache: FontGlyphCache): void {
    const { absBx, absBy } = this.getAbsolutePos();
    this.recalculateBounds();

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

    const isHighlighted = !this.disabled && (this.focused || this.hovered);
    const curBoxColor = this.disabled
      ? this.disabledColor
      : isHighlighted
      ? this.activeColor
      : this.checked
      ? this.checkedColor
      : this.boxColor;

    const curLabelColor = this.disabled
      ? this.disabledColor
      : isHighlighted
      ? this.activeColor
      : this.fgColor;

    const pattern = this.checked ? CHECKBOX_CHECKED : CHECKBOX_UNCHECKED;
    render16x16Icon(renderer, absBx, absBy, pattern, curBoxColor, clearBg);

    if (this.label.length > 0) {
      renderSingleLine(
        renderer,
        fontCache,
        absBx + 3,
        absBy,
        this.label,
        curLabelColor,
        clearBg,
        undefined,
        this.customFont
      );
    }
  }
}
