import type { Vec3, BillboardItem } from './types.js';
import { GROUND_Y } from './webgl.js';

export interface NatureTextures {
  flowerTextures: WebGLTexture[];
  grassShortTex: WebGLTexture;
  grassTallTex: WebGLTexture;
  bushPlainTex: WebGLTexture;
  bushBerryTex: WebGLTexture;
  treeBroadTex: WebGLTexture;
  treePineTex: WebGLTexture;
  cloudTextures: WebGLTexture[];
}

// 再現性のあるシード付き乱数
export function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 実験用シンプルシーンの花の位置（奥行き方向に等間隔）
export const simpleFlowerPositions: Vec3[] = [
  [-1.6, 0.1, -3.5],  // 超至近（手前ボケ）
  [1.4, -0.4, -6.0],  // やや手前
  [-0.5, -0.8, -9.0], // 【デフォルト焦点】合焦・高解像度
  [1.8, 0.1, -25.0],  // やや奥
  [-5.6, -0.3, -50.5], // 奥ボケ（低解像度）
  [0.7, 0.4, -80.0],  // 最遠面（極小解像度）
];

// 自然シーンのオブジェクトデータ（木・茂み・花・草・雲）の生成
export function generateNatureSceneData(textures: NatureTextures): {
  natureObjects: BillboardItem[];
  cloudObjects: BillboardItem[];
} {
  const natureObjects: BillboardItem[] = [];
  const cloudObjects: BillboardItem[] = [];
  const rand = createSeededRandom(42);

  // 1) 木々の配置（中央の視界・小道を空けつつ手前脇〜遠景の森まで配置）
  for (let i = 0; i < 110; i++) {
    const z = -3.8 - Math.pow(rand(), 1.15) * 95.0;
    // カメラ正面の小道(X=0付近)は避ける
    const minAbsX = z > -18 ? 3.2 : 1.6;
    const spreadX = 48.0;
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * (minAbsX + Math.pow(rand(), 1.1) * spreadX);

    const isPine = rand() < 0.42;
    const baseHeight = isPine ? 4.2 + rand() * 2.2 : 3.8 + rand() * 2.4;
    const baseWidth = isPine ? baseHeight * 0.78 : baseHeight * 0.95;

    natureObjects.push({
      texture: isPine ? textures.treePineTex : textures.treeBroadTex,
      pos: [x, GROUND_Y, z],
      scaleX: baseWidth,
      scaleY: baseHeight,
    });
  }

  // 2) 茂み（ブッシュ）の配置
  for (let i = 0; i < 95; i++) {
    const z = -2.8 - rand() * 75.0;
    const side = rand() < 0.5 ? -1 : 1;
    const minAbsX = z > -12 ? 1.5 : 0.4;
    const x = side * (minAbsX + rand() * 34.0);
    const scale = 1.15 + rand() * 0.85;
    natureObjects.push({
      texture: rand() < 0.35 ? textures.bushBerryTex : textures.bushPlainTex,
      pos: [x, GROUND_Y, z],
      scaleX: scale * 1.15,
      scaleY: scale,
    });
  }

  // 3) 花と草の群生（手前ボケ領域 Z=-2.2 から 合焦領域 Z=-9、遠景 Z=-65 まで高密度に配置）
  for (let i = 0; i < 420; i++) {
    // 手前〜中景に多く配置されるよう分布を調整
    const t = Math.pow(rand(), 1.35);
    const z = -2.2 - t * 65.0;
    const maxSpread = 8.0 + Math.abs(z) * 0.55;
    const x = (rand() - 0.5) * 2.0 * maxSpread;

    const rType = rand();
    if (rType < 0.48) {
      // 花
      const flowerTex =
        textures.flowerTextures[Math.floor(rand() * textures.flowerTextures.length)];
      const scale = 0.75 + rand() * 0.45;
      natureObjects.push({
        texture: flowerTex,
        pos: [x, GROUND_Y, z],
        scaleX: scale,
        scaleY: scale,
      });
    } else {
      // 草
      const isTall = rand() < 0.45;
      const scale = 0.65 + rand() * 0.55;
      natureObjects.push({
        texture: isTall ? textures.grassTallTex : textures.grassShortTex,
        pos: [x, GROUND_Y, z],
        scaleX: scale,
        scaleY: scale,
      });
    }
  }

  // カメラ初期位置から見て手前ボケ・合焦・奥ボケがひと目でわかる象徴的な花を小道沿いに配置
  const heroFlowers: { pos: Vec3; texIdx: number; scale: number }[] = [
    { pos: [-0.9, GROUND_Y, -3.4], texIdx: 0, scale: 1.05 }, // 超至近（手前ボケ）
    { pos: [1.1, GROUND_Y, -5.2], texIdx: 1, scale: 1.0 },   // やや手前
    { pos: [-0.3, GROUND_Y, -9.0], texIdx: 0, scale: 1.1 },  // デフォルト合焦位置（Z=-9）
    { pos: [0.8, GROUND_Y, -9.2], texIdx: 2, scale: 1.0 },   // デフォルト合焦位置（白花）
    { pos: [-1.2, GROUND_Y, -9.5], texIdx: 3, scale: 0.95 }, // デフォルト合焦位置（青花）
    { pos: [0.4, GROUND_Y, -15.5], texIdx: 4, scale: 1.05 }, // やや奥
    { pos: [-0.8, GROUND_Y, -24.0], texIdx: 1, scale: 1.1 }, // 奥ボケ
  ];
  for (const hf of heroFlowers) {
    natureObjects.push({
      texture: textures.flowerTextures[hf.texIdx],
      pos: hf.pos,
      scaleX: hf.scale,
      scaleY: hf.scale,
    });
  }

  // 4) 空に浮かぶ雲の配置（適度な密度で上空に配置）
  for (let i = 0; i < 42; i++) {
    const z = -12.0 - rand() * 105.0;
    const x = (rand() - 0.5) * 140.0;
    const y = 6.5 + rand() * 11.5;
    const cloudTex = textures.cloudTextures[i % textures.cloudTextures.length];
    const width = 4.8 + rand() * 5.5;
    const height = width * (0.58 + rand() * 0.12);
    cloudObjects.push({
      texture: cloudTex,
      pos: [x, y, z],
      scaleX: width,
      scaleY: height,
      driftSpeed: 0.25 + rand() * 0.35,
    });
  }

  return { natureObjects, cloudObjects };
}
