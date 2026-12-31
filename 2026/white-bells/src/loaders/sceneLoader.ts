import * as THREE from 'three';
import { evalIPOCurveOrDefault } from '../animation/ipoEvaluator';
import type {
  DeformModelBone,
  IPOBoneAnimation,
  RawModelData,
  RawSceneData,
} from '../types/sceneData';

export interface SkinnedModelTemplate {
  geometry: THREE.BufferGeometry;
  bones: Record<string, DeformModelBone>;
  boneNamesOrdered: string[];
  boneInverses: THREE.Matrix4[];
  defaultMatrices: Map<string, THREE.Matrix4>;
  imageName: string;
}

export interface LoadedModelAsset {
  name: string;
  modelType: 'buffer_direct' | 'parted_deform';
  imageName: string;
  geometry?: THREE.BufferGeometry;
  skinnedTemplate?: SkinnedModelTemplate;
}

export interface SkinnedInstance {
  mesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  updatePose: (
    boneAnimation: IPOBoneAnimation,
    time: number,
    shaderBoneMatrices?: THREE.Matrix4[]
  ) => void;
}

export interface LoadedSceneAssets {
  sceneData: RawSceneData;
  textures: Record<string, THREE.Texture>;
  models: Record<string, LoadedModelAsset>;
}

const IMAGE_FILES = [
  'scene01_title.png',
  'scene01_01.png',
  'scene01_02.png',
  'system01.png',
];

function loadTexture(
  loader: THREE.TextureLoader,
  url: string
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.flipY = true;
        tex.colorSpace = THREE.NoColorSpace;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err)
    );
  });
}

function buildStaticGeometry(raw: RawModelData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const posArr = new Float32Array(raw.vertex_positions);
  geometry.setAttribute('position', new THREE.BufferAttribute(posArr, 3));

  const vertexCount = raw.vertex_positions.length / 3;

  if (raw.model_subtype === 'bump_map') {
    const normals = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    for (let i = 0; i < vertexCount; i++) {
      normals[i * 3] = raw.vertex_normals[i * 6] ?? 0;
      normals[i * 3 + 1] = raw.vertex_normals[i * 6 + 1] ?? 0;
      normals[i * 3 + 2] = raw.vertex_normals[i * 6 + 2] ?? 1;

      uvs[i * 2] = raw.vertex_texturecoords[i * 6] ?? 0;
      uvs[i * 2 + 1] = raw.vertex_texturecoords[i * 6 + 1] ?? 0;
    }
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  } else {
    const normals = new Float32Array(raw.vertex_normals);
    const uvs = new Float32Array(raw.vertex_texturecoords);
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  return geometry;
}

function buildSkinnedTemplate(raw: RawModelData): SkinnedModelTemplate {
  const bones = raw.bones ?? {};
  const parts = raw.parts ?? [];

  // 親が先に評価される順序でボーン名リストを作成
  const boneNamesOrdered: string[] = [];
  const visited = new Set<string>();
  const addBoneOrder = (name: string) => {
    if (visited.has(name)) return;
    const bone = bones[name];
    if (!bone) return;
    if (bone.Parent && !visited.has(bone.Parent)) {
      addBoneOrder(bone.Parent);
    }
    visited.add(name);
    boneNamesOrdered.push(name);
  };
  for (const name of Object.keys(bones)) {
    addBoneOrder(name);
  }

  const defaultMatrices = new Map<string, THREE.Matrix4>();
  const bindPoseByName = new Map<string, THREE.Matrix4>();
  const bindPoseByIndex: THREE.Matrix4[] = [];
  const boneInverses: THREE.Matrix4[] = [];

  for (const name of boneNamesOrdered) {
    const bone = bones[name];
    const defMat = new THREE.Matrix4().fromArray(bone.DefaultMatrix);
    defaultMatrices.set(name, defMat);

    const bindMat = new THREE.Matrix4();
    if (bone.Parent) {
      const parentBind = bindPoseByName.get(bone.Parent);
      if (parentBind) {
        bindMat.multiplyMatrices(parentBind, defMat);
      } else {
        bindMat.copy(defMat);
      }
    } else {
      bindMat.copy(defMat);
    }

    bindPoseByName.set(name, bindMat);
    bindPoseByIndex[bone.BoneIndex] = bindMat;
    boneInverses[bone.BoneIndex] = bindMat.clone().invert();
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];

  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const normalMat3 = new THREE.Matrix3();
  const accPos = new THREE.Vector3();
  const accNorm = new THREE.Vector3();

  let vertexOffset = 0;

  for (const part of parts) {
    const slots = part.bone_index.length;
    const stride = slots * 7;
    const nVerts = part.positions.length / stride;
    const brokenFlags = new Array<boolean>(nVerts).fill(false);

    for (let v = 0; v < nVerts; v++) {
      let wSum = 0;
      const slotIndices: [number, number, number, number] = [0, 0, 0, 0];
      const slotWeights: [number, number, number, number] = [0, 0, 0, 0];

      accPos.set(0, 0, 0);
      accNorm.set(0, 0, 0);

      for (let s = 0; s < slots; s++) {
        const bIdx = part.bone_index[s];
        const base = v * stride + s * 7;
        const w = part.positions[base + 3];

        if (bIdx !== -1 && w > 0) {
          wSum += w;
          slotIndices[s] = bIdx;
          slotWeights[s] = w;

          const bindMat = bindPoseByIndex[bIdx];
          tmpPos
            .set(
              part.positions[base],
              part.positions[base + 1],
              part.positions[base + 2]
            )
            .applyMatrix4(bindMat);
          accPos.addScaledVector(tmpPos, w);

          normalMat3.setFromMatrix4(bindMat);
          tmpNorm
            .set(
              part.positions[base + 4],
              part.positions[base + 5],
              part.positions[base + 6]
            )
            .applyMatrix3(normalMat3);
          accNorm.addScaledVector(tmpNorm, w);
        }
      }

      if (wSum < 0.001) {
        brokenFlags[v] = true;
        positions.push(0, 0, 0);
        normals.push(0, 0, 1);
        skinIndices.push(0, 0, 0, 0);
        skinWeights.push(0, 0, 0, 0);
      } else {
        if (accNorm.lengthSq() > 0) {
          accNorm.normalize();
        } else {
          accNorm.set(0, 0, 1);
        }
        positions.push(accPos.x, accPos.y, accPos.z);
        normals.push(accNorm.x, accNorm.y, accNorm.z);
        skinIndices.push(
          slotIndices[0],
          slotIndices[1],
          slotIndices[2],
          slotIndices[3]
        );
        skinWeights.push(
          slotWeights[0],
          slotWeights[1],
          slotWeights[2],
          slotWeights[3]
        );
      }

      uvs.push(part.texcoords[v * 2] ?? 0, part.texcoords[v * 2 + 1] ?? 0);
    }

    for (let f = 0; f < part.faces.length; f += 3) {
      const i0 = part.faces[f];
      const i1 = part.faces[f + 1];
      const i2 = part.faces[f + 2];
      if (brokenFlags[i0] || brokenFlags[i1] || brokenFlags[i2]) {
        continue;
      }
      indices.push(vertexOffset + i0, vertexOffset + i1, vertexOffset + i2);
    }

    vertexOffset += nVerts;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(positions), 3)
  );
  geometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(new Float32Array(normals), 3)
  );
  geometry.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array(uvs), 2)
  );
  geometry.setAttribute(
    'skinIndex',
    new THREE.Uint16BufferAttribute(skinIndices, 4)
  );
  geometry.setAttribute(
    'skinWeight',
    new THREE.Float32BufferAttribute(skinWeights, 4)
  );
  geometry.setIndex(indices);

  return {
    geometry,
    bones,
    boneNamesOrdered,
    boneInverses,
    defaultMatrices,
    imageName: raw.image_name[0] ?? 'scene01_01.png',
  };
}

export function instantiateSkinnedObject(
  template: SkinnedModelTemplate,
  material: THREE.Material
): SkinnedInstance {
  const threeBonesByName = new Map<string, THREE.Bone>();
  const threeBonesByIndex: THREE.Bone[] = [];

  for (const name of template.boneNamesOrdered) {
    const def = template.bones[name];
    const threeBone = new THREE.Bone();
    threeBone.name = name;
    threeBone.matrixAutoUpdate = false;
    threeBonesByName.set(name, threeBone);
    threeBonesByIndex[def.BoneIndex] = threeBone;
  }

  const rootBones: THREE.Bone[] = [];
  for (const name of template.boneNamesOrdered) {
    const def = template.bones[name];
    const threeBone = threeBonesByName.get(name)!;
    if (def.Parent && threeBonesByName.has(def.Parent)) {
      threeBonesByName.get(def.Parent)!.add(threeBone);
    } else {
      rootBones.push(threeBone);
    }
  }

  const mesh = new THREE.SkinnedMesh(template.geometry, material);
  mesh.frustumCulled = false;
  for (const root of rootBones) {
    mesh.add(root);
  }

  const skeleton = new THREE.Skeleton(
    threeBonesByIndex,
    template.boneInverses.map((m) => m.clone())
  );
  mesh.bind(skeleton, new THREE.Matrix4());

  const animatedBoneByName = new Map<string, THREE.Matrix4>();
  for (const name of template.boneNamesOrdered) {
    animatedBoneByName.set(name, new THREE.Matrix4());
  }

  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpAnimLocal = new THREE.Matrix4();
  const tmpBoneLocal = new THREE.Matrix4();

  const updatePose = (
    boneAnimation: IPOBoneAnimation,
    time: number,
    shaderBoneMatrices?: THREE.Matrix4[]
  ): void => {
    for (const name of template.boneNamesOrdered) {
      const def = template.bones[name];
      const animBone = boneAnimation[name];
      const defaultMat = template.defaultMatrices.get(name)!;

      if (animBone) {
        const tx = evalIPOCurveOrDefault(animBone.LocX, time, 0.0);
        const ty = evalIPOCurveOrDefault(animBone.LocY, time, 0.0);
        const tz = evalIPOCurveOrDefault(animBone.LocZ, time, 0.0);

        const qx = evalIPOCurveOrDefault(animBone.QuatX, time, 0.0);
        const qy = evalIPOCurveOrDefault(animBone.QuatY, time, 0.0);
        const qz = evalIPOCurveOrDefault(animBone.QuatZ, time, 0.0);
        const qw = evalIPOCurveOrDefault(animBone.QuatW, time, 1.0);
        tmpQuat.set(qx, qy, qz, qw).normalize();

        const sx = evalIPOCurveOrDefault(animBone.ScaleX, time, 1.0);
        const sy = evalIPOCurveOrDefault(animBone.ScaleY, time, 1.0);
        const sz = evalIPOCurveOrDefault(animBone.ScaleZ, time, 1.0);
        tmpScale.set(sx, sy, sz);

        tmpAnimLocal.makeRotationFromQuaternion(tmpQuat);
        tmpAnimLocal.elements[12] = tx;
        tmpAnimLocal.elements[13] = ty;
        tmpAnimLocal.elements[14] = tz;
        tmpAnimLocal.scale(tmpScale);

        tmpBoneLocal.multiplyMatrices(defaultMat, tmpAnimLocal);
      } else {
        tmpBoneLocal.copy(defaultMat);
      }

      const threeBone = threeBonesByIndex[def.BoneIndex];
      threeBone.matrix.copy(tmpBoneLocal);

      const worldMat = animatedBoneByName.get(name)!;
      if (def.Parent && animatedBoneByName.has(def.Parent)) {
        worldMat.multiplyMatrices(
          animatedBoneByName.get(def.Parent)!,
          tmpBoneLocal
        );
      } else {
        worldMat.copy(tmpBoneLocal);
      }

      threeBone.matrixWorld.copy(worldMat);

      if (shaderBoneMatrices && shaderBoneMatrices[def.BoneIndex]) {
        shaderBoneMatrices[def.BoneIndex].multiplyMatrices(
          worldMat,
          template.boneInverses[def.BoneIndex]
        );
      }
    }
  };

  return { mesh, skeleton, updatePose };
}

export async function loadSceneAssets(
  basePath = '.'
): Promise<LoadedSceneAssets> {
  const sceneResp = await fetch(`${basePath}/src/scene01_scene.txt`);
  if (!sceneResp.ok) {
    throw new Error(`Failed to load scene01_scene.txt: ${sceneResp.status}`);
  }
  const sceneData = (await sceneResp.json()) as RawSceneData;

  const textureLoader = new THREE.TextureLoader();
  const textures: Record<string, THREE.Texture> = {};
  await Promise.all(
    IMAGE_FILES.map(async (fileName) => {
      textures[fileName] = await loadTexture(
        textureLoader,
        `${basePath}/src/${fileName}`
      );
    })
  );

  const models: Record<string, LoadedModelAsset> = {};
  for (const [modelName, rawModel] of Object.entries(sceneData.models)) {
    const imageName = rawModel.image_name[0] ?? 'scene01_01.png';
    if (rawModel.model_type === 'parted_deform') {
      models[modelName] = {
        name: modelName,
        modelType: 'parted_deform',
        imageName,
        skinnedTemplate: buildSkinnedTemplate(rawModel),
      };
    } else {
      models[modelName] = {
        name: modelName,
        modelType: 'buffer_direct',
        imageName,
        geometry: buildStaticGeometry(rawModel),
      };
    }
  }

  return { sceneData, textures, models };
}
