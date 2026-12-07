/**
 * 8x16 (英数) および 16x16 (日本語) のフォントグリフキャッシュ
 * フォントファミリー指定やカスタムフォントに対応
 */
export interface CachedGlyph {
  widthBlocks: number;
  heightBlocks: number;
  blocks: number[][];
}

export interface FontConfig {
  halfWidthFont?: string; // 英数用 (8x16)
  fullWidthFont?: string; // 日本語用 (16x16)
}

export class FontGlyphCache {
  private cache: Map<string, CachedGlyph> = new Map();
  private offscreenCanvas: HTMLCanvasElement;
  private offscreenCtx: CanvasRenderingContext2D;
  private halfWidthFont: string;
  private fullWidthFont: string;

  constructor(config?: FontConfig) {
    this.halfWidthFont = config?.halfWidthFont ?? "bold 14px 'Courier New', monospace";
    this.fullWidthFont = config?.fullWidthFont ?? "bold 13px 'MS Gothic', 'Hiragino Sans', monospace";

    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = 32;
    this.offscreenCanvas.height = 32;
    this.offscreenCtx = this.offscreenCanvas.getContext('2d', {
      willReadFrequently: true,
    })!;

    this.preloadBasicGlyphs();
  }

  setFont(config: FontConfig): void {
    let changed = false;
    if (config.halfWidthFont && config.halfWidthFont !== this.halfWidthFont) {
      this.halfWidthFont = config.halfWidthFont;
      changed = true;
    }
    if (config.fullWidthFont && config.fullWidthFont !== this.fullWidthFont) {
      this.fullWidthFont = config.fullWidthFont;
      changed = true;
    }
    if (changed) {
      this.cache.clear();
      this.preloadBasicGlyphs();
    }
  }

  getFontConfig(): { halfWidthFont: string; fullWidthFont: string } {
    return {
      halfWidthFont: this.halfWidthFont,
      fullWidthFont: this.fullWidthFont,
    };
  }

  private preloadBasicGlyphs(): void {
    const ascii = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";
    for (const char of ascii) {
      this.rasterizeAndCache(char, false);
    }

    const commonChars = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポァィゥェォャュョッー' +
                        'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゃゅょっ、。！？' +
                        '年月日時間分秒決定取消攻撃防御回復道具装備魔法状態勇者戦士僧侶強使渡捨調薬草剣盾鎧炎氷毒力守素早賢運▶▼';
    for (const char of commonChars) {
      this.rasterizeAndCache(char, true);
    }
  }

  public getGlyph(char: string, customFont?: { half?: string; full?: string }): CachedGlyph {
    const cacheKey = customFont ? `${char}_${customFont.half || ''}_${customFont.full || ''}` : char;
    let glyph = this.cache.get(cacheKey);
    if (!glyph) {
      const isFullWidth = char.charCodeAt(0) > 0x7f;
      glyph = this.rasterizeAndCache(char, isFullWidth, customFont, cacheKey);
    }
    return glyph;
  }

  private rasterizeAndCache(
    char: string,
    isFullWidth: boolean,
    customFont?: { half?: string; full?: string },
    cacheKey?: string
  ): CachedGlyph {
    const ctx = this.offscreenCtx;
    const width = isFullWidth ? 16 : 8;
    const height = 16;
    const widthBlocks = isFullWidth ? 2 : 1;
    const heightBlocks = 2;

    ctx.clearRect(0, 0, 32, 32);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#ffffff';
    if (isFullWidth) {
      ctx.font = customFont?.full ?? this.fullWidthFont;
    } else {
      ctx.font = customFont?.half ?? this.halfWidthFont;
    }
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(char, width / 2, height / 2);

    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    const blocks: number[][] = [];
    for (let by = 0; by < heightBlocks; by++) {
      for (let bx = 0; bx < widthBlocks; bx++) {
        const blockBits: number[] = [];
        for (let py = 0; py < 8; py++) {
          let row = 0;
          for (let px = 0; px < 8; px++) {
            const ix = bx * 8 + px;
            const iy = by * 8 + py;
            const idx = (iy * width + ix) * 4;
            const brightness = data[idx];
            if (brightness > 120) {
              row |= 1 << (7 - px);
            }
          }
          blockBits.push(row);
        }
        blocks.push(blockBits);
      }
    }

    const cached: CachedGlyph = {
      widthBlocks,
      heightBlocks,
      blocks,
    };

    this.cache.set(cacheKey ?? char, cached);
    return cached;
  }
}
