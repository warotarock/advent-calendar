import type {
  PixelArtAsset,
  PixelArtCatalogJson,
  PixelArtCategory,
  PixelArtDefinition,
  PixelArtRegistry,
  PixelArtSizeBucket,
} from './types.js';
import { buildTextureArray } from './webgl.js';

export const MAX_COLORS_PER_ART = 4;
export const MAX_COLORS_PER_CHARACTER = 8;

export function getMaxColorsForCategory(category: PixelArtCategory): number {
  return category === 'characters' ? MAX_COLORS_PER_CHARACTER : MAX_COLORS_PER_ART;
}

const BUCKET_DIMENSIONS: readonly [number, number][] = [
  [16, 8],
  [16, 16],
  [16, 32],
  [32, 32],
];

export function resolveSizeBucket(width: number, height: number): PixelArtSizeBucket {
  if (width === 16 && height === 8) return 0;
  if (width === 16 && height === 16) return 1;
  if (width === 16 && (height === 24 || height === 32)) return 2;
  if (width === 32 && height === 32) return 3;
  throw new Error(
    `Unsupported pixel art size ${width}x${height}. Allowed: 16x8, 16x16, 16x24, 16x32, 32x32.`
  );
}

function parseHexRgba(hex: string): [number, number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 6) {
    const num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255, 255];
  }
  if (clean.length === 8) {
    const num = parseInt(clean, 16);
    return [
      (num >>> 24) & 255,
      (num >>> 16) & 255,
      (num >>> 8) & 255,
      num & 255,
    ];
  }
  throw new Error(`Invalid hex color: "${hex}"`);
}

// ピクセルアート定義を検証し、乗算済みアルファの RGBA Uint8Array へ展開
export function rasterizePixelArt(def: PixelArtDefinition): {
  rgba: Uint8Array;
  bucketIndex: PixelArtSizeBucket;
  colorCount: number;
} {
  const bucketIndex = resolveSizeBucket(def.width, def.height);

  if (def.pixels.length !== def.height) {
    throw new Error(
      `Pixel art "${def.id}": expected ${def.height} rows, got ${def.pixels.length}`
    );
  }

  // 非透過色数（最大4色）を検証
  const nonNullColors = new Set<string>();
  const parsedPalette = new Map<string, [number, number, number, number] | null>();

  for (const [symbol, color] of Object.entries(def.palette)) {
    if (symbol.length !== 1) {
      throw new Error(
        `Pixel art "${def.id}": palette key "${symbol}" must be a single character`
      );
    }
    if (color === null) {
      parsedPalette.set(symbol, null);
    } else {
      const normalized = color.toLowerCase();
      nonNullColors.add(normalized);
      parsedPalette.set(symbol, parseHexRgba(normalized));
    }
  }

  const maxColors = getMaxColorsForCategory(def.category);
  if (nonNullColors.size > maxColors) {
    throw new Error(
      `Pixel art "${def.id}" uses ${nonNullColors.size} colors (max ${maxColors} allowed for category "${def.category}")`
    );
  }

  const [bucketWidth, bucketHeight] = BUCKET_DIMENSIONS[bucketIndex];
  const yPadOffset = bucketHeight - def.height;
  const rgba = new Uint8Array(bucketWidth * bucketHeight * 4);

  for (let y = 0; y < def.height; y++) {
    const row = def.pixels[y];
    if (row.length !== def.width) {
      throw new Error(
        `Pixel art "${def.id}" row ${y}: expected length ${def.width}, got ${row.length}`
      );
    }
    const dstY = y + yPadOffset;
    for (let x = 0; x < def.width; x++) {
      const ch = row[x];
      if (!parsedPalette.has(ch)) {
        throw new Error(
          `Pixel art "${def.id}" at (${x}, ${y}): unknown palette symbol "${ch}"`
        );
      }
      const color = parsedPalette.get(ch);
      if (!color) continue;

      const [r, g, b, a] = color;
      const alphaNorm = a / 255;
      const idx = (dstY * bucketWidth + x) * 4;
      // 乗算済みアルファ (Premultiplied Alpha)
      rgba[idx + 0] = Math.round(r * alphaNorm);
      rgba[idx + 1] = Math.round(g * alphaNorm);
      rgba[idx + 2] = Math.round(b * alphaNorm);
      rgba[idx + 3] = a;
    }
  }

  return { rgba, bucketIndex, colorCount: nonNullColors.size };
}

// JSON カタログからサイズ別 TEXTURE_2D_ARRAY と PixelArtRegistry を構築
export function buildPixelArtRegistry(
  gl: WebGL2RenderingContext,
  catalog: PixelArtCatalogJson
): PixelArtRegistry {
  const bucketLayers: [Uint8Array[], Uint8Array[], Uint8Array[], Uint8Array[]] = [
    [],
    [],
    [],
    [],
  ];

  interface PendingAsset {
    def: PixelArtDefinition;
    bucketIndex: PixelArtSizeBucket;
    layerIndex: number;
    colorCount: number;
  }

  const pending: PendingAsset[] = [];
  const seenIds = new Set<string>();

  for (const def of catalog.arts) {
    if (seenIds.has(def.id)) {
      throw new Error(`Duplicate pixel art id: "${def.id}"`);
    }
    seenIds.add(def.id);

    const { rgba, bucketIndex, colorCount } = rasterizePixelArt(def);
    const layerIndex = bucketLayers[bucketIndex].length;
    bucketLayers[bucketIndex].push(rgba);
    pending.push({ def, bucketIndex, layerIndex, colorCount });
  }

  const bucketTextures: [WebGLTexture, WebGLTexture, WebGLTexture, WebGLTexture] = [
    buildTextureArray(
      gl,
      BUCKET_DIMENSIONS[0][0],
      BUCKET_DIMENSIONS[0][1],
      bucketLayers[0]
    ),
    buildTextureArray(
      gl,
      BUCKET_DIMENSIONS[1][0],
      BUCKET_DIMENSIONS[1][1],
      bucketLayers[1]
    ),
    buildTextureArray(
      gl,
      BUCKET_DIMENSIONS[2][0],
      BUCKET_DIMENSIONS[2][1],
      bucketLayers[2]
    ),
    buildTextureArray(
      gl,
      BUCKET_DIMENSIONS[3][0],
      BUCKET_DIMENSIONS[3][1],
      bucketLayers[3]
    ),
  ];

  const assetsById = new Map<string, PixelArtAsset>();
  const assetList: PixelArtAsset[] = [];

  for (const item of pending) {
    const [bucketWidth, bucketHeight] = BUCKET_DIMENSIONS[item.bucketIndex];
    const asset: PixelArtAsset = {
      id: item.def.id,
      name: item.def.name,
      category: item.def.category,
      width: item.def.width,
      height: item.def.height,
      aspectRatio: bucketWidth / bucketHeight,
      heightScaleFactor: bucketHeight / item.def.height,
      defaultScale: item.def.defaultScale,
      colorCount: item.colorCount,
      texture: bucketTextures[item.bucketIndex],
      bucketIndex: item.bucketIndex,
      layerIndex: item.layerIndex,
    };
    assetsById.set(asset.id, asset);
    assetList.push(asset);
  }

  return { assetsById, assetList, bucketTextures };
}
