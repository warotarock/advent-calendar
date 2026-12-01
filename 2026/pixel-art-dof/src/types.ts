export type Vec3 = [number, number, number];
export type SceneType = 'nature' | 'simple';

export interface MipLevelData {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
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
}

export interface BillboardItem {
  texture: WebGLTexture;
  pos: Vec3;
  scaleX: number;
  scaleY: number;
  driftSpeed?: number;
}
