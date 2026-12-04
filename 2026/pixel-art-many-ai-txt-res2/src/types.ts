export type Vec3 = [number, number, number];

// 許可されるピクセルアートサイズ (0: 16x8, 1: 16x16, 2: 16x32, 3: 32x32)
export type PixelArtSizeBucket = 0 | 1 | 2 | 3;

export type PixelArtCategory =
  | 'grass'
  | 'flowers'
  | 'bushes'
  | 'trees_broadleaf'
  | 'trees_conifer'
  | 'village_buildings'
  | 'village_props'
  | 'rocks'
  | 'animals'
  | 'characters'
  | 'sky';

export interface PixelArtDefinition {
  id: string;
  name: string;
  category: PixelArtCategory;
  width: 16 | 32;
  height: 8 | 16 | 24 | 32;
  defaultScale: number;
  attributes?: string;
  palette: Record<string, string | null>;
  pixels: string[];
}

export interface PixelArtCatalogJson {
  arts: PixelArtDefinition[];
}

export interface PixelArtManifestJson {
  files: string[];
}

// ランタイムで保持するピクセルアートオブジェクト（メタデータ＋WebGLテクスチャ情報）
export interface PixelArtAsset {
  id: string;
  name: string;
  category: PixelArtCategory;
  width: number;
  height: number;
  aspectRatio: number;
  heightScaleFactor: number;
  defaultScale: number;
  colorCount: number;
  texture: WebGLTexture;
  bucketIndex: PixelArtSizeBucket;
  layerIndex: number;
}

export interface PixelArtRegistry {
  assetsById: Map<string, PixelArtAsset>;
  assetList: PixelArtAsset[];
  bucketTextures: [WebGLTexture, WebGLTexture, WebGLTexture, WebGLTexture];
}

export interface HeightmapDefinition {
  originX: number;
  originZ: number;
  sizeX: number;
  sizeZ: number;
  baseY: number;
  heightScale: number;
  grid: number[][];
}

export type RoadStyle = 'dirt' | 'cobble';

export interface RoadSplineDefinition {
  id: string;
  style: RoadStyle;
  width: number;
  clearance?: number;
  points: [number, number][];
}

export interface RoadPlazaDefinition {
  id: string;
  style: RoadStyle;
  center: [number, number];
  radiusX: number;
  radiusZ: number;
  clearance?: number;
}

export interface PlacementPaletteObject {
  artId?: string;
  variants?: string[];
  frames?: string[];
  frameDuration?: number;
  scale?: number;
  yOffset?: number;
  jitter?: number;
  scaleJitter?: number;
  driftSpeed?: number;
  clusterCount?: number | [number, number];
  clusterRadius?: number;
  avoidRoads?: boolean;
}

export type PlacementPaletteEntry = string | null | PlacementPaletteObject;

export interface PlacementSetDefinition {
  id: string;
  origin: Vec3;
  cellSize: [number, number];
  heightMode: 'terrain' | 'absolute';
  jitter?: number;
  scaleJitter?: number;
  driftSpeed?: number;
  seed?: number;
  avoidRoads?: boolean;
  palette: Record<string, PlacementPaletteEntry>;
  grid: string[];
}

export interface CameraPreset {
  id: string;
  label: string;
  pos: Vec3;
  heightOffset?: number;
  yaw: number;
  pitch: number;
}

export interface SceneDefinition {
  name: string;
  skyColor: Vec3;
  fogColor: Vec3;
  fogStart: number;
  fogEnd: number;
  cloudWrapBounds: [number, number];
  cameraPresets: CameraPreset[];
  heightmap: HeightmapDefinition;
  roads?: RoadSplineDefinition[];
  plazas?: RoadPlazaDefinition[];
  placements: PlacementSetDefinition[];
}

export interface DofParams {
  nearMaxBlur: number;
  nearFocus: number;
  farFocus: number;
  farMaxBlur: number;
  maxLod: number;
}

export interface CameraState {
  pos: Vec3;
  yaw: number;
  pitch: number;
  heightAboveGround: number;
}

export interface BillboardAnimationFrame {
  bucketIndex: PixelArtSizeBucket;
  layerIndex: number;
}

export interface BillboardInstance {
  asset: PixelArtAsset;
  pos: Vec3;
  scaleX: number;
  scaleY: number;
  bucketIndex: PixelArtSizeBucket;
  layerIndex: number;
  driftSpeed: number;
  depth: number;
  animFrames?: BillboardAnimationFrame[];
  frameDuration?: number;
  animTime?: number;
}
