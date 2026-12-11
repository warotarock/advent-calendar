import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FramePattern } from '../../renderer/frame-patterns';
import { FRAME_PRESETS } from '../../renderer/frame-patterns';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode } from './ui-node';

export class FrameNode extends UiNode {
  public pattern: FramePattern;
  public color: number;
  public background: number | null;

  constructor(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    pattern: FramePattern = FRAME_PRESETS.rounded,
    color = COLOR.WHITE,
    background: number | null = COLOR.BLACK
  ) {
    super(id, x, y, width, height);
    this.pattern = pattern;
    this.color = color;
    this.background = background;
  }

  setPattern(pattern: FramePattern): this {
    if (this.pattern !== pattern) {
      this.onRequestClear?.(this.getAbsoluteBounds(), this.parent);
      this.pattern = pattern;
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

  render(renderer: FrameBufferRenderer, _fontCache: FontGlyphCache): void {
    const { x, y } = this.getAbsolutePos();
    const w = this.width;
    const h = this.height;
    const p = this.pattern;

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        let pattern: number[];
        let bgMask: readonly number[] | undefined;
        if (dy === 0 && dx === 0) {
          pattern = p.topLeft;
          bgMask = p.bgMasks?.topLeft;
        } else if (dy === 0 && dx === w - 1) {
          pattern = p.topRight;
          bgMask = p.bgMasks?.topRight;
        } else if (dy === h - 1 && dx === 0) {
          pattern = p.bottomLeft;
          bgMask = p.bgMasks?.bottomLeft;
        } else if (dy === h - 1 && dx === w - 1) {
          pattern = p.bottomRight;
          bgMask = p.bgMasks?.bottomRight;
        } else if (dy === 0) pattern = p.top;
        else if (dy === h - 1) pattern = p.bottom;
        else if (dx === 0) pattern = p.left;
        else if (dx === w - 1) pattern = p.right;
        else pattern = p.center;

        renderer.blit8x8Pattern(
          x + dx,
          y + dy,
          pattern,
          this.color,
          this.background,
          bgMask
        );
      }
    }
  }
}
