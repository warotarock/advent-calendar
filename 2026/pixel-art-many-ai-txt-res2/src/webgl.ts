import type { TerrainMeshData } from './heightmap.js';
import type { RoadDecalMeshData } from './road-decal.js';

export const INSTANCE_STRIDE_FLOATS = 7; // pos(3) + scale(2) + texInfo(2)

export interface InstancedBillboardBuffers {
  vao: WebGLVertexArrayObject;
  instanceBuffer: WebGLBuffer;
  maxInstances: number;
}

export interface TerrainVaoHandle {
  vao: WebGLVertexArrayObject;
  indexCount: number;
}

// 足元中央基準のインスタンス描画用ビルボード VAO を生成
export function createInstancedBillboardVao(
  gl: WebGL2RenderingContext,
  maxInstances: number
): InstancedBillboardBuffers {
  const vao = gl.createVertexArray();
  if (!vao) {
    throw new Error('Failed to create billboard VAO');
  }
  gl.bindVertexArray(vao);

  // 静的クアッド頂点 (aCorner.xy, aUV.xy)
  const quadVertices = new Float32Array([
    // X,    Y,    U,   V
    -0.5,  0.0,  0.0, 1.0,
     0.5,  0.0,  1.0, 1.0,
    -0.5,  1.0,  0.0, 0.0,

     0.5,  0.0,  1.0, 1.0,
     0.5,  1.0,  1.0, 0.0,
    -0.5,  1.0,  0.0, 0.0,
  ]);
  const quadVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
  gl.bufferData(gl.ARRAY_BUFFER, quadVertices, gl.STATIC_DRAW);

  // location = 0: vec2 aCorner
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);

  // location = 1: vec2 aUV
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

  // 動的インスタンスバッファ (STREAM_DRAW)
  const instanceBuffer = gl.createBuffer();
  if (!instanceBuffer) {
    throw new Error('Failed to create instance buffer');
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    Math.max(1, maxInstances) * INSTANCE_STRIDE_FLOATS * 4,
    gl.STREAM_DRAW
  );

  const strideBytes = INSTANCE_STRIDE_FLOATS * 4;

  // location = 2: vec3 aInstancePos
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, strideBytes, 0);
  gl.vertexAttribDivisor(2, 1);

  // location = 3: vec2 aInstanceScale
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.FLOAT, false, strideBytes, 12);
  gl.vertexAttribDivisor(3, 1);

  // location = 4: vec2 aInstanceTexInfo (bucketIndex, layerIndex)
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 2, gl.FLOAT, false, strideBytes, 20);
  gl.vertexAttribDivisor(4, 1);

  gl.bindVertexArray(null);
  return { vao, instanceBuffer, maxInstances };
}

// ハイトマップ地形メッシュ用 VAO を生成
export function createTerrainVao(
  gl: WebGL2RenderingContext,
  mesh: TerrainMeshData
): TerrainVaoHandle {
  const vao = gl.createVertexArray();
  if (!vao) {
    throw new Error('Failed to create terrain VAO');
  }
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);

  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  const stride = 8 * 4;
  // location = 0: vec3 aPosition
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);

  // location = 1: vec3 aColor
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);

  // location = 2: vec2 aUV
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);

  gl.bindVertexArray(null);
  return { vao, indexCount: mesh.indexCount };
}

// ハイトマップ追従 道デカール用 VAO を生成
export function createRoadDecalVao(
  gl: WebGL2RenderingContext,
  mesh: RoadDecalMeshData
): TerrainVaoHandle {
  const vao = gl.createVertexArray();
  if (!vao) {
    throw new Error('Failed to create road decal VAO');
  }
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);

  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  const stride = 8 * 4;
  // location = 0: vec3 aPosition
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);

  // location = 1: vec2 aUV
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);

  // location = 2: vec3 aMeta (styleId, edgeFactor, shade)
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 20);

  gl.bindVertexArray(null);
  return { vao, indexCount: mesh.indexCount };
}

// サイズ別 TEXTURE_2D_ARRAY を LOD 0 のみで構築（ミップマップ生成不要）
// 各レイヤーの RGBA は CPU 側で乗算済みアルファ化済みを前提とする
export function buildTextureArray(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  layers: Uint8Array[]
): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) {
    throw new Error('Failed to create TEXTURE_2D_ARRAY');
  }

  // 空バケットでもサンプラーが完全なテクスチャを参照できるようダミー 1 層を確保
  const effectiveLayers =
    layers.length > 0 ? layers : [new Uint8Array(width * height * 4)];
  const layerCount = effectiveLayers.length;

  const layerByteLen = width * height * 4;
  const packed = new Uint8Array(layerByteLen * layerCount);
  for (let i = 0; i < layerCount; i++) {
    packed.set(effectiveLayers[i], i * layerByteLen);
  }

  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage3D(
    gl.TEXTURE_2D_ARRAY,
    0,
    gl.RGBA,
    width,
    height,
    layerCount,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    packed
  );

  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BASE_LEVEL, 0);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 0);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);

  return texture;
}

// 地形表面用の 16x16 ピクセル調グレインテクスチャ（4階調）
export function createTerrainGrainTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const size = 16;
  const data = new Uint8Array(size * size * 4);
  const levels = [110, 148, 184, 222];

  let seed = 20261130;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let i = 0; i < size * size; i++) {
    const r = nextRand();
    const shade =
      r < 0.16 ? levels[0] : r < 0.55 ? levels[1] : r < 0.88 ? levels[2] : levels[3];
    const idx = i * 4;
    data[idx + 0] = shade;
    data[idx + 1] = shade;
    data[idx + 2] = shade;
    data[idx + 3] = 255;
  }

  const texture = gl.createTexture();
  if (!texture) {
    throw new Error('Failed to create terrain grain texture');
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    size,
    size,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    data
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);

  return texture;
}
