import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export interface WatercolorPassUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  tDiffuse: THREE.IUniform<THREE.Texture | null>;
  tPaper: THREE.IUniform<THREE.Texture>;
  uResolution: THREE.IUniform<THREE.Vector2>;
  uPaperOffset: THREE.IUniform<THREE.Vector2>;
  uPaperScale: THREE.IUniform<number>;
  uPaperStrength: THREE.IUniform<number>;
  uWashStrength: THREE.IUniform<number>;
  uVignetteStrength: THREE.IUniform<number>;
  uWobbleStrength: THREE.IUniform<number>;
  uEdgeStrength: THREE.IUniform<number>;
  uBleedStrength: THREE.IUniform<number>;
}

const PAPER_TEX_SIZE = 512;

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * トーラス（シームレス）境界付きの分離可能ボックスブラー
 * 水平・垂直パスともにスライディングウィンドウ（差分更新）を用い、半径に依存せず O(1)/px で計算する
 */
function boxBlurSeamless(
  src: Float32Array,
  dst: Float32Array,
  size: number,
  radius: number
): void {
  const temp = new Float32Array(size * size);
  const windowSize = radius * 2 + 1;
  const invWindow = 1.0 / windowSize;

  // 水平パス（スライディングウィンドウで窓内の合計を差分更新）
  for (let y = 0; y < size; y++) {
    const row = y * size;
    // 初期位置 (x = 0) の窓内 [-radius, +radius] の合計を計算
    let sum = 0;
    for (let dx = -radius; dx <= radius; dx++) {
      const sx = (dx + size) % size;
      sum += src[row + sx];
    }
    temp[row] = sum * invWindow;

    // 1px右へスライドし、新しく窓に入ったピクセルを足して範囲外に出たピクセルを引く
    for (let x = 1; x < size; x++) {
      const addX = (x + radius) % size;
      const subX = (x - radius - 1 + size) % size;
      sum += src[row + addX] - src[row + subX];
      temp[row + x] = sum * invWindow;
    }
  }

  // 垂直パス（スライディングウィンドウで窓内の合計を差分更新）
  for (let x = 0; x < size; x++) {
    // 初期位置 (y = 0) の窓内 [-radius, +radius] の合計を計算
    let sum = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const sy = (dy + size) % size;
      sum += temp[sy * size + x];
    }
    dst[x] = sum * invWindow;

    // 1px下へスライドし、新しく窓に入ったピクセルを足して範囲外に出たピクセルを引く
    for (let y = 1; y < size; y++) {
      const addY = (y + radius) % size;
      const subY = (y - radius - 1 + size) % size;
      sum += temp[addY * size + x] - temp[subY * size + x];
      dst[y * size + x] = sum * invWindow;
    }
  }
}

function generateSeamlessLayer(
  size: number,
  rand: () => number,
  radius: number,
  passes: number
): Float32Array {
  let bufA = new Float32Array(size * size);
  let bufB = new Float32Array(size * size);
  for (let i = 0; i < bufA.length; i++) {
    bufA[i] = rand();
  }
  for (let p = 0; p < passes; p++) {
    boxBlurSeamless(bufA, bufB, size, radius);
    const tmp = bufA;
    bufA = bufB;
    bufB = tmp;
  }
  return bufA;
}

function centerAndNormalizeLayer(arr: Float32Array): void {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i];
  }
  const mean = sum / arr.length;

  let sqSum = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean;
    sqSum += d * d;
  }
  const std = Math.sqrt(sqSum / arr.length) || 1;
  // 平均 0.5 に揃え、±3σ を 0.0〜1.0 に収めることで外れ値による暗転を防ぐ
  const scale = 1.0 / (std * 6.0);
  for (let i = 0; i < arr.length; i++) {
    const v = 0.5 + (arr[i] - mean) * scale;
    arr[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
}

/**
 * 斜め模様や格子感のないシームレスな画用紙テクスチャを生成する
 * R: 紙の凹凸・ランダム繊維
 * G: 顔料の塗りムラ用低周波ノイズ
 * B: UVゆらぎ X方向変位
 * A: UVゆらぎ Y方向変位
 */
function createSeamlessPaperTexture(): THREE.DataTexture {
  const size = PAPER_TEX_SIZE;
  const rand = createSeededRandom(20151211);
  const randWobble = createSeededRandom(20151225);

  // マルチスケールの等方的な紙の凹凸
  const fineGrain = generateSeamlessLayer(size, rand, 1, 2);
  const mediumGrain = generateSeamlessLayer(size, rand, 4, 2);
  const broadGrain = generateSeamlessLayer(size, rand, 12, 2);
  const washLayer = generateSeamlessLayer(size, rand, 28, 3);

  centerAndNormalizeLayer(fineGrain);
  centerAndNormalizeLayer(mediumGrain);
  centerAndNormalizeLayer(broadGrain);
  centerAndNormalizeLayer(washLayer);

  // UVゆらぎ用の滑らかな独立ノイズ（X / Y 変位場）
  const wobbleXMid = generateSeamlessLayer(size, randWobble, 10, 3);
  const wobbleXFine = generateSeamlessLayer(size, randWobble, 4, 2);
  const wobbleYMid = generateSeamlessLayer(size, randWobble, 10, 3);
  const wobbleYFine = generateSeamlessLayer(size, randWobble, 4, 2);

  centerAndNormalizeLayer(wobbleXMid);
  centerAndNormalizeLayer(wobbleXFine);
  centerAndNormalizeLayer(wobbleYMid);
  centerAndNormalizeLayer(wobbleYFine);

  const wobbleX = new Float32Array(size * size);
  const wobbleY = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    wobbleX[i] = wobbleXMid[i] * 0.72 + wobbleXFine[i] * 0.28;
    wobbleY[i] = wobbleYMid[i] * 0.72 + wobbleYFine[i] * 0.28;
  }
  centerAndNormalizeLayer(wobbleX);
  centerAndNormalizeLayer(wobbleY);

  // ランダムな向き・長さの細い紙繊維をトーラス状に描き込む
  const fiberRaw = new Float32Array(size * size);
  const fiberCount = 4500;
  for (let i = 0; i < fiberCount; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const angle = rand() * Math.PI * 2;
    const len = 6 + rand() * 14;
    const weight = (rand() - 0.35) * 0.45;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const steps = Math.ceil(len);

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const envelope = Math.sin(t * Math.PI);
      const px = ((Math.floor(x0 + dx * s) % size) + size) % size;
      const py = ((Math.floor(y0 + dy * s) % size) + size) % size;
      fiberRaw[py * size + px] += weight * envelope;
    }
  }

  const fiberBlurred = new Float32Array(size * size);
  boxBlurSeamless(fiberRaw, fiberBlurred, size, 1);
  centerAndNormalizeLayer(fiberBlurred);

  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const h =
      fineGrain[i] * 0.25 +
      mediumGrain[i] * 0.30 +
      broadGrain[i] * 0.20 +
      fiberBlurred[i] * 0.25;
    const hByte = Math.max(0, Math.min(255, Math.round(h * 255)));
    const wByte = Math.max(0, Math.min(255, Math.round(washLayer[i] * 255)));
    const wxByte = Math.max(0, Math.min(255, Math.round(wobbleX[i] * 255)));
    const wyByte = Math.max(0, Math.min(255, Math.round(wobbleY[i] * 255)));

    const idx = i * 4;
    data[idx] = hByte;
    data[idx + 1] = wByte;
    data[idx + 2] = wxByte;
    data[idx + 3] = wyByte;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const WatercolorShader = {
  uniforms: {
    tDiffuse: { value: null },
    tPaper: { value: null as unknown as THREE.Texture },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uPaperOffset: { value: new THREE.Vector2(0, 0) },
    uPaperScale: { value: 1.0 },
    uPaperStrength: { value: 0.155 },
    uWashStrength: { value: 0.04 },
    uVignetteStrength: { value: 0.18 },
    uWobbleStrength: { value: 0.0058 },
    uEdgeStrength: { value: 0.55 },
    uBleedStrength: { value: 0.22 },
  } as WatercolorPassUniforms,

  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform sampler2D tPaper;
    uniform vec2 uResolution;
    uniform vec2 uPaperOffset;
    uniform float uPaperScale;
    uniform float uPaperStrength;
    uniform float uWashStrength;
    uniform float uVignetteStrength;
    uniform float uWobbleStrength;
    uniform float uEdgeStrength;
    uniform float uBleedStrength;

    varying vec2 vUv;

    void main() {
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 aspectScale = vec2(aspect, 1.0);
      vec2 invAspectScale = vec2(1.0 / aspect, 1.0);
      vec2 baseCoord = (vUv - 0.5) * aspectScale * uPaperScale + 0.5 + uPaperOffset * aspectScale;
      vec2 paperUv = baseCoord * 2.2;

      // 0. 微細な輪郭のゆらぎ（2スケール合成で周期性を消し、紙面パンに追従させる）
      vec2 wobA = texture2D(tPaper, baseCoord * 0.75).ba - 0.5;
      vec2 wobB = texture2D(tPaper, baseCoord * 1.45 + vec2(0.41, 0.19)).ba - 0.5;
      vec2 wobble = wobA * 0.72 + wobB * 0.28;
      vec2 sampleUv = clamp(
        vUv + wobble * uWobbleStrength * invAspectScale,
        vec2(0.001),
        vec2(0.999)
      );

      // 8近傍サンプリング（DPI非依存の一定幅）と RGB Sobel エッジ抽出
      vec4 base = texture2D(tDiffuse, sampleUv);
      vec2 edgeStep = invAspectScale * (1.25 / 800.0);
      vec3 cN  = texture2D(tDiffuse, clamp(sampleUv + vec2(0.0, edgeStep.y), 0.001, 0.999)).rgb;
      vec3 cS  = texture2D(tDiffuse, clamp(sampleUv - vec2(0.0, edgeStep.y), 0.001, 0.999)).rgb;
      vec3 cE  = texture2D(tDiffuse, clamp(sampleUv + vec2(edgeStep.x, 0.0), 0.001, 0.999)).rgb;
      vec3 cW  = texture2D(tDiffuse, clamp(sampleUv - vec2(edgeStep.x, 0.0), 0.001, 0.999)).rgb;
      vec3 cNW = texture2D(tDiffuse, clamp(sampleUv + vec2(-edgeStep.x, edgeStep.y), 0.001, 0.999)).rgb;
      vec3 cNE = texture2D(tDiffuse, clamp(sampleUv + vec2(edgeStep.x, edgeStep.y), 0.001, 0.999)).rgb;
      vec3 cSW = texture2D(tDiffuse, clamp(sampleUv + vec2(-edgeStep.x, -edgeStep.y), 0.001, 0.999)).rgb;
      vec3 cSE = texture2D(tDiffuse, clamp(sampleUv + vec2(edgeStep.x, -edgeStep.y), 0.001, 0.999)).rgb;

      vec3 gx = (cNW + 2.0 * cW + cSW) - (cNE + 2.0 * cE + cSE);
      vec3 gy = (cNW + 2.0 * cN + cNE) - (cSW + 2.0 * cS + cSE);
      float edgeGrad = sqrt(dot(gx, gx) + dot(gy, gy)) * 0.35;
      float edge = smoothstep(0.06, 0.38, edgeGrad);

      vec3 avgCol = (cN + cS + cE + cW + cNW + cNE + cSW + cSE) * 0.125;

      // 遠景フォグ減衰と暗転保護マスク
      const vec3 FOG_REF = vec3(0.759, 0.763, 0.842);
      float fogAtten = mix(0.35, 1.0, smoothstep(0.02, 0.20, length(avgCol - FOG_REF)));
      float avgLuma = dot(avgCol, vec3(0.299, 0.587, 0.114));
      float darkProtect = smoothstep(0.04, 0.16, avgLuma);

      float texelEps = 1.5 / 512.0;
      float hC = texture2D(tPaper, paperUv).r;

      // 境界のごく軽い滲み＋水彩の顔料だまり（エッジダークニング）
      vec3 col = mix(base.rgb, avgCol, edge * uBleedStrength * fogAtten);
      vec3 darkNeighbor = min(col, min(min(cN, cS), min(cE, cW)));
      vec3 pigmentBase = mix(col, darkNeighbor, 0.55);
      vec3 pigmentBurn = pigmentBase * mix(vec3(0.72), pigmentBase, 0.65);
      float paperPool = clamp(1.0 + (0.5 - hC) * 0.85, 0.6, 1.4);
      float edgeAmount = clamp(
        edge * fogAtten * darkProtect * paperPool * uEdgeStrength,
        0.0,
        0.85
      );
      col = mix(col, pigmentBurn, edgeAmount);

      // ブルーム加算後のハイライトが白飛びして紙目や雪の陰影が潰れるのを防ぐソフトロールオフ
      vec3 knee = max(col - 0.82, vec3(0.0));
      col = min(col, vec3(0.82)) + knee / (vec3(1.0) + knee * 2.4);

      // 1. シームレス紙目テクスチャによる凹凸陰影と温かみのある紙色
      float hR = texture2D(tPaper, paperUv + vec2(texelEps, 0.0)).r;
      float hU = texture2D(tPaper, paperUv + vec2(0.0, texelEps)).r;
      float bevel = ((hC - hR) + (hC - hU)) * 0.8;

      float paperTone = (hC - 0.5) * 0.8 + bevel;
      // 平均明度を落とさず、明るい雪原にも紙の質感が自然に浮かぶようソフトライト風に合成
      vec3 paperTint = vec3(1.0, 0.996, 0.988);
      col *= mix(vec3(1.0), paperTint, uPaperStrength);
      col += (col * (1.15 - col * 0.5) + 0.08) * paperTone * uPaperStrength;

      // 2. 顔料の塗りムラ（異なるスケールで G チャンネルを参照して繰り返し感を消す）
      float washA = texture2D(tPaper, baseCoord * 0.65).g;
      float washB = texture2D(tPaper, baseCoord * 1.13 + vec2(0.37, 0.71)).g;
      float wash = (washA * 0.65 + washB * 0.35) - 0.5;

      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      float washMask = smoothstep(0.05, 0.45, luma) * (1.0 - smoothstep(0.85, 1.0, luma) * 0.5);
      col *= 1.0 + wash * uWashStrength * (0.4 + 0.6 * washMask);

      // 3. 絵本風の柔らかい周辺減光（ビネット）
      vec2 centered = vUv - 0.5;
      float dist = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.18, 0.72, dist) * uVignetteStrength;
      col *= vig;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
    }
  `,
};

export function createWatercolorPass(
  width: number,
  height: number
): ShaderPass {
  const paperTexture = createSeamlessPaperTexture();
  const pass = new ShaderPass(WatercolorShader);
  const uniforms = pass.uniforms as WatercolorPassUniforms;
  uniforms.tPaper.value = paperTexture;
  uniforms.uResolution.value.set(width, height);
  return pass;
}
