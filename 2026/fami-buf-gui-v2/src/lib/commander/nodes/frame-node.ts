import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FramePattern } from '../../renderer/frame-patterns';
import { FRAME_PRESETS } from '../../renderer/frame-patterns';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode } from './ui-node';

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
