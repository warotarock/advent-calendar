import * as THREE from 'three';
import {
  RGBAImageBuffer,
  SerializedVoxelModel,
  VoxelBuildParams,
} from './types';
import { carveSixViewImage } from './SixViewVoxelEngine';

/**
 * Browser helper: decodes an image DataURL or Blob into an RGBAImageBuffer,
 * carves the 64x64x64 voxel model, and encodes the 192x128 atlas PNG DataURL.
 */
export async function buildSerializedVoxelModelFromImageUrl(
  imageSrc: string,
  params?: Partial<VoxelBuildParams>
): Promise<SerializedVoxelModel> {
  const rgba = await decodeImageUrlToRGBA(imageSrc);
  const carved = carveSixViewImage(rgba, params);
  const atlasDataUrl = encodeRGBAToPngDataUrl(carved.atlasBuffer);

  return {
    version: 1,
    gridRes: params?.gridRes ?? 64,
    atlasWidth: carved.atlasBuffer.width,
    atlasHeight: carved.atlasBuffer.height,
    atlasDataUrl,
    positions: carved.positions,
    normals: carved.normals,
    uvs: carved.uvs,
    bounds: carved.bounds,
    voxelCount: carved.voxelCount,
    faceCount: carved.faceCount,
  };
}

export function decodeImageUrlToRGBA(src: string): Promise<RGBAImageBuffer> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, img.width, img.height);
      resolve({
        width: img.width,
        height: img.height,
        data: imgData.data,
      });
    };
    img.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
    img.src = src;
  });
}

export function encodeRGBAToPngDataUrl(buf: RGBAImageBuffer): string {
  const canvas = document.createElement('canvas');
  canvas.width = buf.width;
  canvas.height = buf.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  const imgData = ctx.createImageData(buf.width, buf.height);
  imgData.data.set(buf.data);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

interface CachedVoxelAssets {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshPhongMaterial;
}

const voxelAssetCache = new WeakMap<SerializedVoxelModel, CachedVoxelAssets>();

/**
 * Instantiates a Three.js Mesh from a SerializedVoxelModel with NearestFilter texture.
 * Geometry and material/texture are cached per SerializedVoxelModel instance so multiple
 * racers and repeated races share GPU buffers without leaking VRAM.
 */
export function createThreeMeshFromVoxelModel(model: SerializedVoxelModel): THREE.Mesh {
  let cached = voxelAssetCache.get(model);
  if (!cached) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(model.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(model.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(model.uvs, 2));

    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;

    const img = new Image();
    img.onload = () => {
      tex.image = img;
      tex.needsUpdate = true;
    };
    img.src = model.atlasDataUrl;

    const material = new THREE.MeshPhongMaterial({
      map: tex,
      color: 0xd8d8d8,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.35,
      specular: 0x556677,
      shininess: 32,
    });

    cached = { geometry, material };
    voxelAssetCache.set(model, cached);
  }

  const mesh = new THREE.Mesh(cached.geometry, cached.material);
  mesh.name = 'voxel-machine-hull';
  return mesh;
}

/**
 * Fetches a prebuilt .vmodel.json file from public/models/.
 */
export async function fetchPrebuiltVoxelModel(url: string): Promise<SerializedVoxelModel | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as SerializedVoxelModel;
    if (data && data.version === 1 && Array.isArray(data.positions)) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}
