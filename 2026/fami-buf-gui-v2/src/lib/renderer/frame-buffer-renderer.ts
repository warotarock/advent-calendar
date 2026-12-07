import { NES_PALETTE_RGBA } from '../common/palette';
import type { BlockCoord, PointerCoord, DirtyRect, DirtyStats } from '../common/types';

/**
 * 8x8ブロック単位の差分レンダリングを行う低レベルフレームバッファ
 */
export class FrameBufferRenderer {
  readonly width: number;
  readonly height: number;
  readonly blockSize: number = 8;
  readonly blocksX: number;
  readonly blocksY: number;
  readonly totalBlocks: number;

  private ctx: CanvasRenderingContext2D;
  private vramIndices: Uint8Array;
  private prevVramIndices: Uint8Array;
  private dirtyFlags: Uint8Array;
  private hasPendingWrites: boolean = true;

  /** VRAMへ書き込みがあった際に発火する通知コールバック（イベント駆動描画用） */
  public onDirty?: () => void;

  readonly pixelBuffer: Uint32Array;
  readonly imageData: ImageData;

  constructor(ctx: CanvasRenderingContext2D, width = 256, height = 240) {
    this.ctx = ctx;
    this.width = width;
    this.height = height;
    this.blocksX = Math.floor(width / this.blockSize);
    this.blocksY = Math.floor(height / this.blockSize);
    this.totalBlocks = this.blocksX * this.blocksY;

    this.vramIndices = new Uint8Array(width * height);
    this.prevVramIndices = new Uint8Array(width * height);
    this.dirtyFlags = new Uint8Array(this.totalBlocks);
    this.dirtyFlags.fill(1); // 初期状態は全更新

    this.imageData = ctx.createImageData(width, height);
    this.pixelBuffer = new Uint32Array(this.imageData.data.buffer);
  }

  private markVramDirty(): void {
    if (!this.hasPendingWrites) {
      this.hasPendingWrites = true;
      this.onDirty?.();
    }
  }

  getVram(): Uint8Array {
    return this.vramIndices;
  }

  clear(colorIndex = 0x0f): void {
    this.vramIndices.fill(colorIndex & 0x3f);
    this.markVramDirty();
  }

  setPixel(x: number, y: number, colorIndex: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    this.vramIndices[iy * this.width + ix] = colorIndex & 0x3f;
    this.markVramDirty();
  }

  /**
   * ピクセル単位の直線描画（ブレゼンハムのアルゴリズム＋水平線高速パス）
   */
  drawLine(x0: number, y0: number, x1: number, y1: number, colorIndex: number): void {
    let ix0 = Math.floor(x0);
    let iy0 = Math.floor(y0);
    const ix1 = Math.floor(x1);
    const iy1 = Math.floor(y1);
    const col = colorIndex & 0x3f;

    if (iy0 === iy1) {
      if (iy0 < 0 || iy0 >= this.height) return;
      const startX = Math.max(0, Math.min(ix0, ix1));
      const endX = Math.min(this.width - 1, Math.max(ix0, ix1));
      if (startX <= endX) {
        const rowOffset = iy0 * this.width;
        this.vramIndices.fill(col, rowOffset + startX, rowOffset + endX + 1);
        this.markVramDirty();
      }
      return;
    }

    const dx = Math.abs(ix1 - ix0);
    const sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0);
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    let wrote = false;

    while (true) {
      if (ix0 >= 0 && ix0 < this.width && iy0 >= 0 && iy0 < this.height) {
        this.vramIndices[iy0 * this.width + ix0] = col;
        wrote = true;
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
    if (wrote) this.markVramDirty();
  }

  /**
   * ピクセル単位の矩形塗りつぶし
   */
  fillRectPx(x: number, y: number, w: number, h: number, colorIndex: number): void {
    const startX = Math.max(0, Math.floor(x));
    const startY = Math.max(0, Math.floor(y));
    const endX = Math.min(this.width, Math.floor(x + w));
    const endY = Math.min(this.height, Math.floor(y + h));
    if (startX >= endX || startY >= endY) return;

    const col = colorIndex & 0x3f;
    for (let py = startY; py < endY; py++) {
      const rowOffset = py * this.width;
      this.vramIndices.fill(col, rowOffset + startX, rowOffset + endX);
    }
    this.markVramDirty();
  }

  /**
   * ピクセル単位の矩形枠線描画
   */
  strokeRectPx(x: number, y: number, w: number, h: number, colorIndex: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iw = Math.floor(w);
    const ih = Math.floor(h);
    if (iw <= 0 || ih <= 0) return;

    const x1 = ix + iw - 1;
    const y1 = iy + ih - 1;
    this.drawLine(ix, iy, x1, iy, colorIndex);
    this.drawLine(ix, y1, x1, y1, colorIndex);
    this.drawLine(ix, iy, ix, y1, colorIndex);
    this.drawLine(x1, iy, x1, y1, colorIndex);
  }

  fillBlock(bx: number, by: number, colorIndex: number): void {
    if (bx < 0 || bx >= this.blocksX || by < 0 || by >= this.blocksY) return;
    const startX = bx * this.blockSize;
    const startY = by * this.blockSize;
    const col = colorIndex & 0x3f;

    for (let dy = 0; dy < this.blockSize; dy++) {
      const offset = (startY + dy) * this.width + startX;
      this.vramIndices.fill(col, offset, offset + this.blockSize);
    }
    this.markVramDirty();
  }

  blit8x8Pattern(
    bx: number,
    by: number,
    pattern: number[],
    fgColor: number,
    bgColor: number | null
  ): void {
    if (bx < 0 || bx >= this.blocksX || by < 0 || by >= this.blocksY) return;
    const startX = bx * this.blockSize;
    const startY = by * this.blockSize;

    for (let dy = 0; dy < 8; dy++) {
      const rowBits = pattern[dy];
      const offset = (startY + dy) * this.width + startX;

      for (let dx = 0; dx < 8; dx++) {
        const bit = (rowBits >> (7 - dx)) & 1;
        if (bit) {
          this.vramIndices[offset + dx] = fgColor & 0x3f;
        } else if (bgColor !== null) {
          this.vramIndices[offset + dx] = bgColor & 0x3f;
        }
      }
    }
    this.markVramDirty();
  }

  markAllDirty(): void {
    this.dirtyFlags.fill(1);
    this.prevVramIndices.fill(0xff);
    this.hasPendingWrites = true;
    this.onDirty?.();
  }

  /**
   * 8x8ブロック差分比較とRGBAピクセルバッファへの反映
   */
  flush(highlightDirty = false): DirtyStats {
    if (!this.hasPendingWrites) {
      return {
        totalBlocks: this.totalBlocks,
        dirtyBlocks: 0,
        skipRatePercent: 100,
        flushTimeMs: 0,
        dirtyRect: null,
      };
    }
    this.hasPendingWrites = false;

    const t0 = performance.now();
    const cur32 = new Uint32Array(this.vramIndices.buffer);
    const prev32 = new Uint32Array(this.prevVramIndices.buffer);
    const wordsPerRow = this.width / 4; // 8px = 2 words

    let dirtyCount = 0;
    let minBx = this.blocksX;
    let maxBx = -1;
    let minBy = this.blocksY;
    let maxBy = -1;

    for (let by = 0; by < this.blocksY; by++) {
      const blockRowStart = by * this.blocksX;
      const pyBase = by * this.blockSize;

      for (let bx = 0; bx < this.blocksX; bx++) {
        const bIdx = blockRowStart + bx;
        const pxWordBase = (bx * this.blockSize) / 4;

        let isDirty = false;
        for (let dy = 0; dy < this.blockSize; dy++) {
          const rowWordOffset = (pyBase + dy) * wordsPerRow + pxWordBase;
          if (
            cur32[rowWordOffset] !== prev32[rowWordOffset] ||
            cur32[rowWordOffset + 1] !== prev32[rowWordOffset + 1]
          ) {
            isDirty = true;
            break;
          }
        }

        if (isDirty) {
          this.dirtyFlags[bIdx] = 1;
          dirtyCount++;
          if (bx < minBx) minBx = bx;
          if (bx > maxBx) maxBx = bx;
          if (by < minBy) minBy = by;
          if (by > maxBy) maxBy = by;
        } else {
          this.dirtyFlags[bIdx] = 0;
        }
      }
    }

    let dirtyRect: DirtyRect | null = null;
    if (dirtyCount > 0) {
      dirtyRect = {
        x: minBx * this.blockSize,
        y: minBy * this.blockSize,
        width: (maxBx - minBx + 1) * this.blockSize,
        height: (maxBy - minBy + 1) * this.blockSize,
      };

      const cur = this.vramIndices;
      const prev = this.prevVramIndices;
      const out = this.pixelBuffer;
      const pal = NES_PALETTE_RGBA;

      for (let by = minBy; by <= maxBy; by++) {
        const bRow = by * this.blocksX;
        const startY = by * this.blockSize;

        for (let bx = minBx; bx <= maxBx; bx++) {
          if (this.dirtyFlags[bRow + bx] === 0) continue;

          const startX = bx * this.blockSize;

          for (let dy = 0; dy < this.blockSize; dy++) {
            const pixelRow = (startY + dy) * this.width + startX;

            for (let dx = 0; dx < this.blockSize; dx++) {
              const pIdx = pixelRow + dx;
              const colIdx = cur[pIdx];
              prev[pIdx] = colIdx;

              if (highlightDirty && (dx === 0 || dy === 0)) {
                out[pIdx] = 0xff00ffff; // ダーティ境界線
              } else {
                out[pIdx] = pal[colIdx];
              }
            }
          }
        }
      }
    }

    const t1 = performance.now();
    return {
      totalBlocks: this.totalBlocks,
      dirtyBlocks: dirtyCount,
      skipRatePercent: ((this.totalBlocks - dirtyCount) / this.totalBlocks) * 100,
      flushTimeMs: t1 - t0,
      dirtyRect,
    };
  }

  /**
   * 現在の imageData を表画面 Canvas へ転送する（ハイブリッド部分反映）
   * - dirtyRect が null の場合は転送をスキップして null を返す
   * - dirtyRect の面積比が fullFallbackRatio 未満なら 7 引数 putImageData で部分転送
   * - それ以外（または dirtyRect 省略時）は 3 引数 putImageData で全画面転送
   * @returns 実際に Canvas へ転送した矩形（スキップ時は null）
   */
  present(
    dirtyRect?: DirtyRect | null,
    targetCtx?: CanvasRenderingContext2D,
    fullFallbackRatio = 0.5
  ): DirtyRect | null {
    if (dirtyRect === null) return null;

    const ctx = targetCtx ?? this.ctx;
    if (dirtyRect) {
      const areaRatio = (dirtyRect.width * dirtyRect.height) / (this.width * this.height);
      if (areaRatio < fullFallbackRatio) {
        ctx.putImageData(
          this.imageData,
          0,
          0,
          dirtyRect.x,
          dirtyRect.y,
          dirtyRect.width,
          dirtyRect.height
        );
        return dirtyRect;
      }
    }

    ctx.putImageData(this.imageData, 0, 0);
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  /**
   * ブラウザのクライアント座標をピクセル座標（256x240）および8x8ブロック座標に変換
   * clamp = true の場合は画面外でも端にクランプして返す（ドラッグ追従用）
   */
  clientToPixel(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
    clamp = false
  ): PointerCoord | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const rawPx = ((clientX - rect.left) / rect.width) * this.width;
    const rawPy = ((clientY - rect.top) / rect.height) * this.height;

    let px = Math.floor(rawPx);
    let py = Math.floor(rawPy);

    if (clamp) {
      px = Math.max(0, Math.min(this.width - 1, px));
      py = Math.max(0, Math.min(this.height - 1, py));
    } else if (px < 0 || px >= this.width || py < 0 || py >= this.height) {
      return null;
    }

    const bx = Math.floor(px / this.blockSize);
    const by = Math.floor(py / this.blockSize);
    return { px, py, bx, by };
  }

  /**
   * ブラウザのクライアント座標を8x8ブロック座標に変換
   */
  clientToBlock(canvas: HTMLCanvasElement, clientX: number, clientY: number): BlockCoord | null {
    const coord = this.clientToPixel(canvas, clientX, clientY, false);
    return coord ? { bx: coord.bx, by: coord.by } : null;
  }
}
