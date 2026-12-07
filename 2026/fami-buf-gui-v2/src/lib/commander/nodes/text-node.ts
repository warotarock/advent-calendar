import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode } from './ui-node';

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
