import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode, renderSingleLine } from './ui-node';
import { FrameNode } from './frame-node';

export interface SliderNodeOptions {
  min?: number;
  max?: number;
  step?: number;
  value?: number;
  trackWidthBlocks?: number;
  showValue?: boolean;
  fgColor?: number;
  bgColor?: number | null;
  trackColor?: number;
  knobColor?: number;
  activeKnobColor?: number;
  valueColor?: number;
  disabledColor?: number;
  disabled?: boolean;
  focused?: boolean;
  customFont?: { half?: string; full?: string };
  onChange?: (value: number) => void;
}

/**
 * ドラッグ追従＆キーボード増減に対応したスライダーUIノード
 */
export class SliderNode extends UiNode {
  public min: number;
  public max: number;
  public step: number;
  public value: number;
  public trackWidthBlocks: number;
  public showValue: boolean;
  public fgColor: number;
  public bgColor: number | null;
  public trackColor: number;
  public knobColor: number;
  public activeKnobColor: number;
  public valueColor: number;
  public disabledColor: number;
  public disabled: boolean;
  public isDragging: boolean = false;
  public customFont?: { half?: string; full?: string };
  public onChange?: (value: number) => void;

  constructor(
    id: string,
    relBx: number,
    relBy: number,
    options: SliderNodeOptions = {}
  ) {
    super(id, relBx, relBy, 0, 2);
    this.min = options.min ?? 0;
    this.max = options.max ?? 100;
    this.step = Math.max(0.0001, options.step ?? 1);
    this.trackWidthBlocks = Math.max(2, options.trackWidthBlocks ?? 10);
    this.showValue = options.showValue ?? true;
    this.fgColor = options.fgColor ?? COLOR.WHITE;
    this.bgColor = options.bgColor ?? null;
    this.trackColor = options.trackColor ?? COLOR.GRAY;
    this.knobColor = options.knobColor ?? COLOR.WHITE;
    this.activeKnobColor = options.activeKnobColor ?? COLOR.YELLOW;
    this.valueColor = options.valueColor ?? COLOR.SKY_BLUE;
    this.disabledColor = options.disabledColor ?? COLOR.GRAY;
    this.disabled = options.disabled ?? false;
    this.focused = options.focused ?? false;
    this.customFont = options.customFont;
    this.onChange = options.onChange;
    this.value = this.clampAndSnap(options.value ?? this.min);
    this.recalculateBounds();
  }

  private recalculateBounds(): void {
    // トラック幅 + (数値表示時: 1余白 + 4ブロック)
    this.wBlocks = this.trackWidthBlocks + (this.showValue ? 5 : 0);
    this.hBlocks = 2;
  }

  private clampAndSnap(raw: number): number {
    const clamped = Math.max(this.min, Math.min(this.max, raw));
    const steps = Math.round((clamped - this.min) / this.step);
    const snapped = this.min + steps * this.step;
    return Math.max(this.min, Math.min(this.max, snapped));
  }

  setValue(raw: number): this {
    const next = this.clampAndSnap(raw);
    if (this.value !== next) {
      this.value = next;
      this.markDirty();
    }
    return this;
  }

  setDisabled(disabled: boolean): this {
    if (this.disabled !== disabled) {
      this.disabled = disabled;
      if (disabled) this.isDragging = false;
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

  private updateValueFromRatio(ratio: number): boolean {
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const next = this.clampAndSnap(this.min + clampedRatio * (this.max - this.min));
    if (next !== this.value) {
      this.value = next;
      this.markDirty();
      this.onChange?.(this.value);
      return true;
    }
    return false;
  }

  private updateValueFromBlock(bx: number): boolean {
    const { absBx } = this.getAbsolutePos();
    const localBx = bx - absBx;
    const denom = Math.max(1, this.trackWidthBlocks - 1);
    return this.updateValueFromRatio(localBx / denom);
  }

  private updateValueFromPixel(px: number): boolean {
    const { absBx } = this.getAbsolutePos();
    const totalTrackPx = this.trackWidthBlocks * 8;
    const knobWidthPx = 4;
    const halfKnob = knobWidthPx / 2;
    const travelPx = Math.max(1, totalTrackPx - knobWidthPx);
    const localPx = px - absBx * 8;
    return this.updateValueFromRatio((localPx - halfKnob) / travelPx);
  }

  private updateValueFromPointer(bx: number, px?: number): boolean {
    return px !== undefined ? this.updateValueFromPixel(px) : this.updateValueFromBlock(bx);
  }

  handleKeyDown(e: KeyboardEvent): boolean {
    if (this.disabled) return false;
    const key = e.key;
    let next = this.value;
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      e.preventDefault();
      next = this.value - this.step;
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      e.preventDefault();
      next = this.value + this.step;
    } else if (key === 'Home') {
      e.preventDefault();
      next = this.min;
    } else if (key === 'End') {
      e.preventDefault();
      next = this.max;
    } else {
      return false;
    }

    const snapped = this.clampAndSnap(next);
    if (snapped !== this.value) {
      this.value = snapped;
      this.markDirty();
      this.onChange?.(this.value);
    }
    return true;
  }

  handlePointerDown(bx: number, by: number, button: number, px?: number): boolean {
    if (button !== 0 || this.disabled) return false;
    if (!this.containsBlock(bx, by)) return false;

    this.isDragging = true;
    this.markDirty();
    this.updateValueFromPointer(bx, px);
    return true;
  }

  handlePointerMove(bx: number, _by: number, buttons?: number, px?: number): boolean {
    if (!this.isDragging || this.disabled) return false;
    if (buttons !== undefined && (buttons & 1) === 0) {
      this.isDragging = false;
      this.markDirty();
      return false;
    }
    this.updateValueFromPointer(bx, px);
    return true;
  }

  handlePointerUp(_bx: number, _by: number, button: number): boolean {
    if (button === 0 && this.isDragging) {
      this.isDragging = false;
      this.markDirty();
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
        : COLOR.BLACK;

    // 領域全体の背景クリア
    for (let dy = 0; dy < this.hBlocks; dy++) {
      for (let dx = 0; dx < this.wBlocks; dx++) {
        renderer.fillBlock(absBx + dx, absBy + dy, clearBg);
      }
    }

    const span = Math.max(0.0001, this.max - this.min);
    const ratio = Math.max(0, Math.min(1, (this.value - this.min) / span));
    const totalTrackPx = this.trackWidthBlocks * 8;
    const knobWidthPx = 4;
    const knobStartPx = Math.round(ratio * (totalTrackPx - knobWidthPx));
    const knobEndPx = knobStartPx + knobWidthPx;

    const curTrackColor = this.disabled ? this.disabledColor : this.trackColor;
    const curKnobColor = this.disabled
      ? this.disabledColor
      : this.focused || this.isDragging
      ? this.activeKnobColor
      : this.knobColor;

    // トラック（上段y=7、下段y=8の2px線）＋ツマミ（y=3..12）を8x8ブロック単位で描画
    for (let dx = 0; dx < this.trackWidthBlocks; dx++) {
      const blockPxStart = dx * 8;
      let knobMask = 0;
      for (let px = 0; px < 8; px++) {
        const globalPx = blockPxStart + px;
        if (globalPx >= knobStartPx && globalPx < knobEndPx) {
          knobMask |= 1 << (7 - px);
        }
      }

      // 上段ブロック (dy = 0: y = 0..7)
      const topTrackPattern = [0, 0, 0, 0, 0, 0, 0, 0xff];
      const topKnobPattern = [0, 0, 0, knobMask, knobMask, knobMask, knobMask, knobMask];
      renderer.blit8x8Pattern(absBx + dx, absBy, topTrackPattern, curTrackColor, clearBg);
      if (knobMask !== 0) {
        renderer.blit8x8Pattern(absBx + dx, absBy, topKnobPattern, curKnobColor, null);
      }

      // 下段ブロック (dy = 1: y = 8..15)
      const botTrackPattern = [0xff, 0, 0, 0, 0, 0, 0, 0];
      const botKnobPattern = [knobMask, knobMask, knobMask, knobMask, knobMask, 0, 0, 0];
      renderer.blit8x8Pattern(absBx + dx, absBy + 1, botTrackPattern, curTrackColor, clearBg);
      if (knobMask !== 0) {
        renderer.blit8x8Pattern(absBx + dx, absBy + 1, botKnobPattern, curKnobColor, null);
      }
    }

    // 現在値の数値表示
    if (this.showValue) {
      const valText = String(Math.round(this.value)).padStart(3, ' ');
      const curValColor = this.disabled
        ? this.disabledColor
        : this.focused || this.isDragging
        ? this.activeKnobColor
        : this.valueColor;
      renderSingleLine(
        renderer,
        fontCache,
        absBx + this.trackWidthBlocks + 1,
        absBy,
        valText,
        curValColor,
        clearBg,
        4,
        this.customFont
      );
    }
  }
}
