export interface RGBAImageBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface ViewFlipOptions {
  flipH: boolean;
  flipV: boolean;
}

export interface Machine6ViewFlips {
  front: ViewFlipOptions;
  leftSide: ViewFlipOptions;
  rightSide: ViewFlipOptions;
  top: ViewFlipOptions;
  bottom: ViewFlipOptions;
  rear: ViewFlipOptions;
}

export interface DimensionPriorityConfig {
  xPriority: 'max' | 'front' | 'top';
  yPriority: 'max' | 'front' | 'leftSide';
  zPriority: 'max' | 'leftSide' | 'top';
}

export interface VoxelBuildParams {
  /** Voxel carving resolution (default 64 => 64x64x64) */
  gridRes: number;
  /** Per-view texture resolution (default 64 => 192x128 3x2 atlas) */
  cellTexSize: number;
  /** Background flood-fill color tolerance (0-120, default 32) */
  tolerance: number;
  /** Skip background removal when corners are already transparent (default true) */
  autoSkipTransparent: boolean;
  /** Dimension alignment priorities across views */
  dimensionPriority: DimensionPriorityConfig;
  /** Optional per-view flips */
  viewFlips: Machine6ViewFlips;
  /** Merge adjacent horizontal faces for lower triangle count (default true) */
  mergeHorizontalPolygons: boolean;
}

export const DEFAULT_VIEW_FLIPS: Machine6ViewFlips = {
  front: { flipH: false, flipV: false },
  leftSide: { flipH: false, flipV: false },
  rightSide: { flipH: false, flipV: false },
  top: { flipH: false, flipV: false },
  bottom: { flipH: false, flipV: false },
  rear: { flipH: false, flipV: false },
};

export const DEFAULT_DIMENSION_PRIORITY: DimensionPriorityConfig = {
  xPriority: 'max',
  yPriority: 'max',
  zPriority: 'max',
};

export const DEFAULT_VOXEL_BUILD_PARAMS: VoxelBuildParams = {
  gridRes: 64,
  cellTexSize: 64,
  tolerance: 32,
  autoSkipTransparent: true,
  dimensionPriority: DEFAULT_DIMENSION_PRIORITY,
  viewFlips: DEFAULT_VIEW_FLIPS,
  mergeHorizontalPolygons: true,
};

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  targetWidth?: number;
  targetHeight?: number;
}

export interface BoundingBoxSet {
  front: BoundingBox;
  leftSide: BoundingBox;
  rightSide: BoundingBox;
  top: BoundingBox;
  bottom: BoundingBox;
  rear: BoundingBox;
}

export interface ThrusterConfig {
  /** Local X position on machine hull (+X = right, -X = left) */
  x: number;
  /** Local Y position on machine hull (+Y = up) */
  y: number;
  /** Local Z position on machine hull (+Z = rear, -Z = nose) */
  z: number;
  /** Flame size multiplier (default 1.0) */
  scale: number;
  /** Outer flame CSS hex color */
  outerColor: string;
  /** Inner core flame CSS hex color */
  innerColor: string;
}

export function getDefaultThrustersForBounds(
  bounds: SerializedVoxelModel['bounds']
): ThrusterConfig[] {
  return [
    {
      x: -bounds.thrusterHalfSpacing,
      y: bounds.thrusterY,
      z: Number((bounds.rearZ - 0.12).toFixed(3)),
      scale: 1.0,
      outerColor: '#ff6b1a',
      innerColor: '#fff59d',
    },
    {
      x: bounds.thrusterHalfSpacing,
      y: bounds.thrusterY,
      z: Number((bounds.rearZ - 0.12).toFixed(3)),
      scale: 1.0,
      outerColor: '#ff6b1a',
      innerColor: '#fff59d',
    },
  ];
}

/**
 * Game-ready serialized 3D voxel model generated from a 6-view pixel-art sheet.
 * Stored as .vmodel.json for built-in machines and in IndexedDB for user-imported machines.
 */
export interface SerializedVoxelModel {
  version: 1;
  gridRes: number;
  atlasWidth: number;
  atlasHeight: number;
  /** Data URL (data:image/png;base64,...) of the 192x128 3x2 nearest-neighbor texture atlas */
  atlasDataUrl: string;
  /** Flat Float32 vertex positions (rotated so nose faces -Z and scaled to game meters) */
  positions: number[];
  /** Flat Float32 vertex normals */
  normals: number[];
  /** Flat Float32 texture UVs */
  uvs: number[];
  /** Final model bounds in game meters */
  bounds: {
    width: number;
    height: number;
    length: number;
    rearZ: number;
    thrusterY: number;
    thrusterHalfSpacing: number;
  };
  /** Configurable thruster flames (count, positions, scales, colors) */
  thrusters?: ThrusterConfig[];
  voxelCount: number;
  faceCount: number;
}
