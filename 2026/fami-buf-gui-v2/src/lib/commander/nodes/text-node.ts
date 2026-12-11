import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode } from './ui-node';

export class TextNode extends UiNode {
  public text: string;
  public color: number;
  public background: number | null;
  public maxWidth?: number;
  public maxHeight?: number;
  public lineHeight: number;
  public customFont?: { half?: string; full?: string };

  constructor(
    id: string,
    x: number,
    y: number,
    text: string,
    color = COLOR.WHITE,
    background: number | null = null,
    maxWidth?: number,
    maxHeight?: number,
    lineHeight = 2,
    customFont?: { half?: string; full?: string }
  ) {
    super(id, x, y, maxWidth ?? 0, 2);
    this.text = text;
    this.color = color;
    this.background = background;
    this.maxWidth = maxWidth;
    this.maxHeight = maxHeight;
    this.lineHeight = lineHeight;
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

  setColors(color: number, background?: number | null): this {
    const nextBg = background === undefined ? this.background : background;
    if (this.color !== color || this.background !== nextBg) {
      this.color = color;
      this.background = nextBg;
      this.markDirty();
    }
    return this;
  }

  setMaxWidth(maxWidth?: number): this {
    if (this.maxWidth !== maxWidth) {
      this.recordPrevBounds();
      this.maxWidth = maxWidth;
      this.width = maxWidth ?? 0;
      this.markDirty();
    }
    return this;
  }

  setMaxHeight(maxHeight?: number): this {
    if (this.maxHeight !== maxHeight) {
      this.recordPrevBounds();
      this.maxHeight = maxHeight;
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
    const { x, y } = this.getAbsolutePos();
    let curBx = x;
    let curBy = y;

    let maxW = this.maxWidth;
    if (maxW === undefined && this.parent && this.parent.width > 0) {
      maxW = Math.max(1, this.parent.width - this.x - 1);
    }

    let maxH = this.maxHeight;
    if (maxH === undefined && this.parent && this.parent.height > 0) {
      maxH = Math.max(1, this.parent.height - this.y - 1);
    }

    const rowStartBx = x;
    let maxUsedWidth = 0;
    let lines = 1;

    for (let i = 0; i < this.text.length; i++) {
      const char = this.text[i];
      if (char === '\n') {
        curBx = rowStartBx;
        curBy += this.lineHeight;
        lines++;
        if (maxH !== undefined && curBy + 2 > y + maxH) {
          break;
        }
        continue;
      }

      const glyph = fontCache.getGlyph(char, this.customFont);

      if (maxW !== undefined && curBx + glyph.widthBlocks > rowStartBx + maxW) {
        curBx = rowStartBx;
        curBy += this.lineHeight;
        lines++;
        if (maxH !== undefined && curBy + 2 > y + maxH) {
          break;
        }
      }

      if (maxH !== undefined && curBy + 2 > y + maxH) {
        break;
      }

      let blockIdx = 0;
      for (let by = 0; by < glyph.heightBlocks; by++) {
        for (let bx = 0; bx < glyph.widthBlocks; bx++) {
          const pat = glyph.blocks[blockIdx++];
          renderer.blit8x8Pattern(curBx + bx, curBy + by, pat, this.color, this.background);
        }
      }
      curBx += glyph.widthBlocks;
      maxUsedWidth = Math.max(maxUsedWidth, curBx - rowStartBx);
    }

    this.width = this.maxWidth ?? maxUsedWidth;
    this.height = lines * this.lineHeight;
  }
}
