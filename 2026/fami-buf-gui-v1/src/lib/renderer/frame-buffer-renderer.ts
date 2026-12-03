import { NES_PALETTE_RGBA } from '../common/palette.js';
import type { BlockCoord, DirtyStats } from '../common/types.js';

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

  private vramIndices: Uint8Array;
  private prevVramIndices: Uint8Array;
  private dirtyFlags: Uint8Array;

  readonly pixelBuffer: Uint32Array;
  readonly imageData: ImageData;

  constructor(ctx: CanvasRenderingContext2D, width = 256, height = 240) {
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

  getVram(): Uint8Array {
    return this.vramIndices;
  }

  clear(colorIndex = 0x0f): void {
    this.vramIndices.fill(colorIndex & 0x3f);
  }

  setPixel(x: number, y: number, colorIndex: number): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    this.vramIndices[y * this.width + x] = colorIndex & 0x3f;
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
  }

  markAllDirty(): void {
    this.dirtyFlags.fill(1);
    this.prevVramIndices.fill(0xff);
  }

  /**
   * 8x8ブロック差分比較とRGBAピクセルバッファへの反映
   */
  flush(highlightDirty = false): DirtyStats {
    const t0 = performance.now();
    const cur32 = new Uint32Array(this.vramIndices.buffer);
    const prev32 = new Uint32Array(this.prevVramIndices.buffer);
    const wordsPerRow = this.width / 4; // 8px = 2 words

    let dirtyCount = 0;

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
        } else {
          this.dirtyFlags[bIdx] = 0;
        }
      }
    }

    if (dirtyCount > 0) {
      const cur = this.vramIndices;
      const prev = this.prevVramIndices;
      const out = this.pixelBuffer;
      const pal = NES_PALETTE_RGBA;

      for (let by = 0; by < this.blocksY; by++) {
        const bRow = by * this.blocksX;
        const startY = by * this.blockSize;

        for (let bx = 0; bx < this.blocksX; bx++) {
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
    };
  }

  /**
   * ブラウザのクライアント座標を8x8ブロック座標に変換
   */
  clientToBlock(canvas: HTMLCanvasElement, clientX: number, clientY: number): BlockCoord | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const px = ((clientX - rect.left) / rect.width) * this.width;
    const py = ((clientY - rect.top) / rect.height) * this.height;
    const bx = Math.floor(px / this.blockSize);
    const by = Math.floor(py / this.blockSize);

    if (bx < 0 || bx >= this.blocksX || by < 0 || by >= this.blocksY) {
      return null;
    }
    return { bx, by };
  }
}
