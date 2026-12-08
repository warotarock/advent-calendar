import * as THREE from 'three';

export interface PixelArtTextureJson {
  name: string;
  width: number;
  height: number;
  /** Map of single-character palette keys to CSS hex colors (or 'transparent') */
  palette: Record<string, string>;
  /** Row strings of length `width` (length of array === `height`) */
  pixels: string[];
  repeatX?: number;
  repeatY?: number;
}

/**
 * Generates Three.js CanvasTextures from low-resolution JSON palette + pixel data
 * with strict NearestFilter (nearest-neighbor interpolation) and disabled mipmaps.
 */
export class PixelTextureGenerator {
  private cache = new Map<string, THREE.CanvasTexture>();

  public createTexture(data: PixelArtTextureJson, cacheKey?: string): THREE.CanvasTexture {
    const key = cacheKey ?? data.name;
    const cached = this.cache.get(key);
    if (cached) {
      return cached;
    }

    const canvas = document.createElement('canvas');
    canvas.width = data.width;
    canvas.height = data.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(`Failed to acquire 2D canvas context for texture "${data.name}"`);
    }

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, data.width, data.height);

    for (let y = 0; y < data.height; y++) {
      const row = data.pixels[y] ?? '';
      for (let x = 0; x < data.width; x++) {
        const ch = row[x] ?? '.';
        const color = data.palette[ch];
        if (!color || color === 'transparent') continue;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    if (data.repeatX !== undefined || data.repeatY !== undefined) {
      texture.repeat.set(data.repeatX ?? 1, data.repeatY ?? 1);
    }
    texture.needsUpdate = true;

    this.cache.set(key, texture);
    return texture;
  }

  /**
   * Create a recolored variant of a base pixel-art JSON by overriding palette entries.
   */
  public createRecoloredTexture(
    base: PixelArtTextureJson,
    paletteOverrides: Record<string, string>,
    cacheKey: string
  ): THREE.CanvasTexture {
    const merged: PixelArtTextureJson = {
      ...base,
      name: cacheKey,
      palette: { ...base.palette, ...paletteOverrides },
    };
    return this.createTexture(merged, cacheKey);
  }

  public disposeAll(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
  }
}
