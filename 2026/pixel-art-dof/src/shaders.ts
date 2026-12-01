// 頂点シェーダー
export const vsSource = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aUV;

uniform mat4 uModelMatrix;
uniform mat4 uViewMatrix;
uniform mat4 uProjectionMatrix;

out vec2 vUV;
out float vViewZ;

void main() {
    vUV = aUV;
    vec4 viewPos = uViewMatrix * uModelMatrix * vec4(aPosition, 1.0);
    vViewZ = -viewPos.z;
    gl_Position = uProjectionMatrix * viewPos;
}
`;

// フラグメントシェーダー (被写界深度 LOD 計算 & アルファテスト)
export const fsSource = `#version 300 es
precision highp float;

in vec2 vUV;
in float vViewZ;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform float uNearMaxBlur;
uniform float uNearFocus;
uniform float uFarFocus;
uniform float uFarMaxBlur;
uniform float uMaxLod;
uniform int uBilinearMode;       // 0: OFF, 1: 近くのみ, 2: 全体ON
uniform int uMosaicMode;         // 0: ミップマップ, 1: シェーダ（LOD 0のみ使用）
uniform int uShaderPixelProtect; // 0: 広いボケ（ミップマップ相当）, 1: ピクセル保護（境界1pxのみ補間）

// ミップマップ方式 (uMosaicMode == 0): 該当LODのミップマップをバイリニア補間サンプリング
vec4 sampleBilinearLod(sampler2D tex, vec2 uv, float lod) {
    int iLod = int(lod);
    vec2 texSize = vec2(textureSize(tex, iLod));
    vec2 invSize = 1.0 / texSize;
    vec2 coord = uv * texSize - 0.5;
    vec2 base = floor(coord);
    vec2 f = coord - base;

    vec2 uv00 = (base + vec2(0.5, 0.5)) * invSize;
    vec2 uv10 = (base + vec2(1.5, 0.5)) * invSize;
    vec2 uv01 = (base + vec2(0.5, 1.5)) * invSize;
    vec2 uv11 = (base + vec2(1.5, 1.5)) * invSize;

    vec4 c00 = textureLod(tex, uv00, lod);
    vec4 c10 = textureLod(tex, uv10, lod);
    vec4 c01 = textureLod(tex, uv01, lod);
    vec4 c11 = textureLod(tex, uv11, lod);

    return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

// シェーダリサイズ方式 (uMosaicMode == 1): ミップマップを一切使わず LOD 0 のみからブロックサンプリング
vec4 sampleShaderResize(sampler2D tex, vec2 uv, float lod, bool useBilinear) {
    vec2 baseSize = vec2(textureSize(tex, 0));
    vec2 invBaseSize = 1.0 / baseSize;
    float blockSize = exp2(lod);

    if (!useBilinear) {
        vec2 blockCoord = floor(uv * baseSize / blockSize) * blockSize;
        vec2 sampleUV = (blockCoord + 0.5) * invBaseSize;
        return textureLod(tex, sampleUV, 0.0);
    }

    vec2 virtualSize = baseSize / blockSize;
    vec2 coord = uv * virtualSize - 0.5;
    vec2 base = floor(coord);
    vec2 f = (uShaderPixelProtect == 1)
        ? clamp((coord - base - 0.5) * blockSize + 0.5, 0.0, 1.0)
        : (coord - base);

    vec2 uv00 = (base * blockSize + 0.5) * invBaseSize;
    vec2 uv10 = ((base + vec2(1.0, 0.0)) * blockSize + 0.5) * invBaseSize;
    vec2 uv01 = ((base + vec2(0.0, 1.0)) * blockSize + 0.5) * invBaseSize;
    vec2 uv11 = ((base + vec2(1.0, 1.0)) * blockSize + 0.5) * invBaseSize;

    vec4 c00 = textureLod(tex, uv00, 0.0);
    vec4 c10 = textureLod(tex, uv10, 0.0);
    vec4 c01 = textureLod(tex, uv01, 0.0);
    vec4 c11 = textureLod(tex, uv11, 0.0);

    return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

void main() {
    float stepLod = 0.0;

    if (vViewZ < uNearFocus) {
        // 近距離側 (手前): uNearFocus で 0.0 → uNearMaxBlur で 1.0 になる線形割合
        float span = max(0.001, uNearFocus - uNearMaxBlur);
        float t = clamp((uNearFocus - vViewZ) / span, 0.0, 1.0);
        stepLod = ceil(t * uMaxLod);
    } else if (vViewZ > uFarFocus) {
        // 遠距離側 (奥): uFarFocus で 0.0 → uFarMaxBlur で 1.0 になる線形割合
        float span = max(0.001, uFarMaxBlur - uFarFocus);
        float t = clamp((vViewZ - uFarFocus) / span, 0.0, 1.0);
        stepLod = ceil(t * uMaxLod);
    }

    stepLod = clamp(stepLod, 0.0, uMaxLod);

    bool useBilinear = (uBilinearMode == 2) || (uBilinearMode == 1 && vViewZ < uNearFocus);
    vec4 texColor;
    if (uMosaicMode == 1) {
        texColor = sampleShaderResize(uTexture, vUV, stepLod, useBilinear);
    } else {
        texColor = useBilinear
            ? sampleBilinearLod(uTexture, vUV, stepLod)
            : textureLod(uTexture, vUV, stepLod);
    }

    // アルファテスト（完全な透明部分のみ破棄し、バイリニア補間の半透明境界は保持）
    if (texColor.a < 0.01) {
        discard;
    }

    fragColor = texColor;
}
`;

export function createShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Failed to create shader');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(info ?? 'Unknown shader compile error');
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertexShaderSource: string,
  fragmentShaderSource: string
): WebGLProgram {
  const program = gl.createProgram();
  if (!program) {
    throw new Error('Failed to create WebGL program');
  }
  const vs = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const fs = createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(log ?? 'Failed to link program');
  }
  return program;
}
