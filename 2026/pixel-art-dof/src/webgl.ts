import type { MipLevelData } from './types.js';

export const GROUND_Y = -1.2;

// 頂点属性バッファ(X, Y, Z, U, V)からVAOを生成
export function createVao(
  gl: WebGL2RenderingContext,
  vertices: Float32Array
): WebGLVertexArrayObject {
  const vao = gl.createVertexArray();
  if (!vao) {
    throw new Error('Failed to create VAO');
  }
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

  // location = 0: vec3 aPosition (offset 0, stride 20)
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);

  // location = 1: vec2 aUV (offset 12, stride 20)
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);

  gl.bindVertexArray(null);
  return vao;
}

// 実験用シンプルシーン向け：中心基準クアッド (-0.8 〜 +0.8)
export function createSimpleQuadVao(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const vertices = new Float32Array([
    // X,    Y,    Z,    U,   V
    -0.8, -0.8,  0.0,  0.0, 1.0,
     0.8, -0.8,  0.0,  1.0, 1.0,
    -0.8,  0.8,  0.0,  0.0, 0.0,

     0.8, -0.8,  0.0,  1.0, 1.0,
     0.8,  0.8,  0.0,  1.0, 0.0,
    -0.8,  0.8,  0.0,  0.0, 0.0,
  ]);
  return createVao(gl, vertices);
}

// 自然シーン向け：足元中央基準ビルボード (X: -0.5〜+0.5, Y: 0.0〜1.0)
export function createBottomBillboardVao(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const vertices = new Float32Array([
    // X,    Y,    Z,    U,   V
    -0.5,  0.0,  0.0,  0.0, 1.0,
     0.5,  0.0,  0.0,  1.0, 1.0,
    -0.5,  1.0,  0.0,  0.0, 0.0,

     0.5,  0.0,  0.0,  1.0, 1.0,
     0.5,  1.0,  0.0,  1.0, 0.0,
    -0.5,  1.0,  0.0,  0.0, 0.0,
  ]);
  return createVao(gl, vertices);
}

// 地面用メッシュ (水平な巨大平面)
export function createGroundVao(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const groundSizeX = 120.0;
  const groundMinZ = -140.0;
  const groundMaxZ = 30.0;
  const uvScale = 0.45;
  const uMax = groundSizeX * 2 * uvScale;
  const vMax = (groundMaxZ - groundMinZ) * uvScale;

  const vertices = new Float32Array([
    // X,           Y,         Z,           U,     V
    -groundSizeX, GROUND_Y,  groundMaxZ,  0.0,   0.0,
     groundSizeX, GROUND_Y,  groundMaxZ,  uMax,  0.0,
    -groundSizeX, GROUND_Y,  groundMinZ,  0.0,   vMax,

     groundSizeX, GROUND_Y,  groundMaxZ,  uMax,  0.0,
     groundSizeX, GROUND_Y,  groundMinZ,  uMax,  vMax,
    -groundSizeX, GROUND_Y,  groundMinZ,  0.0,   vMax,
  ]);
  return createVao(gl, vertices);
}

// ピクセルアート用ニアレストダウンサンプリング（最近傍サンプリングで粗くする）
export function downsampleNearest(
  srcData: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number
): MipLevelData {
  const nextWidth = Math.max(1, Math.floor(width / 2));
  const nextHeight = Math.max(1, Math.floor(height / 2));
  const dstData = new Uint8Array(nextWidth * nextHeight * 4);

  for (let y = 0; y < nextHeight; y++) {
    for (let x = 0; x < nextWidth; x++) {
      const srcX = x * 2;
      const srcY = y * 2;
      const srcIdx = (srcY * width + srcX) * 4;
      const dstIdx = (y * nextWidth + x) * 4;

      dstData[dstIdx + 0] = srcData[srcIdx + 0];
      dstData[dstIdx + 1] = srcData[srcIdx + 1];
      dstData[dstIdx + 2] = srcData[srcIdx + 2];
      dstData[dstIdx + 3] = srcData[srcIdx + 3];
    }
  }
  return { data: dstData, width: nextWidth, height: nextHeight };
}

// ピクセルアート用ミップマップテクスチャ生成
export function buildMipmapTextureFromData(
  gl: WebGL2RenderingContext,
  baseSize: number,
  initialData: Uint8Array | Uint8ClampedArray,
  wrapMode: number = gl.CLAMP_TO_EDGE
): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) {
    throw new Error('Failed to create WebGL texture');
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // テクスチャ転送時にRGBへアルファ値を乗算（Premultiplied Alpha）
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  let currentWidth = baseSize;
  let currentHeight = baseSize;
  let currentData: Uint8Array | Uint8ClampedArray = initialData;
  let level = 0;

  while (true) {
    gl.texImage2D(
      gl.TEXTURE_2D,
      level,
      gl.RGBA,
      currentWidth,
      currentHeight,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      currentData
    );

    if (currentWidth === 1 && currentHeight === 1) break;

    const next = downsampleNearest(currentData, currentWidth, currentHeight);
    currentData = next.data;
    currentWidth = next.width;
    currentHeight = next.height;
    level++;
  }

  // テクスチャサンプラは NEAREST（補間なし）
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.NEAREST_MIPMAP_NEAREST
  );

  return texture;
}
