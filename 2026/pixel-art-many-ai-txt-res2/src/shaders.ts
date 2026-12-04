// インスタンス描画対応 ビルボード頂点シェーダー
// バイリニア補間時のみ、ぼかし半径分の UV・クアッド余白を動的に外側へ拡張し
// テクスチャ端のピクセルも外側へ完全に溶け込むよう描画する
export const billboardVsSource = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 aUV;
layout(location = 2) in vec3 aInstancePos;
layout(location = 3) in vec2 aInstanceScale;
layout(location = 4) in vec2 aInstanceTexInfo; // x: bucket (0..3), y: layer

uniform mat4 uViewMatrix;
uniform mat4 uProjectionMatrix;
uniform vec3 uCamRight;

uniform float uNearMaxBlur;
uniform float uNearFocus;
uniform float uFarFocus;
uniform float uFarMaxBlur;
uniform float uMaxLod;
uniform int uBilinearMode;
uniform int uShaderPixelProtect;

out vec2 vUV;
out float vViewZ;
flat out int vBucket;
flat out float vLayer;

vec2 getBucketBaseSize(int bucket) {
    if (bucket == 0) return vec2(16.0, 8.0);
    if (bucket == 1) return vec2(16.0, 16.0);
    if (bucket == 2) return vec2(16.0, 32.0);
    return vec2(32.0, 32.0);
}

void main() {
    vBucket = int(aInstanceTexInfo.x + 0.5);
    vLayer = aInstanceTexInfo.y;

    // ビルボード中心の奥行きから必要最小限のぼかし拡張マージンを算出
    vec3 centerWorld = aInstancePos + vec3(0.0, aInstanceScale.y * 0.5, 0.0);
    float centerViewZ = -(uViewMatrix * vec4(centerWorld, 1.0)).z;

    float stepLod = 0.0;
    if (centerViewZ < uNearFocus) {
        float span = max(0.001, uNearFocus - uNearMaxBlur);
        float t = clamp((uNearFocus - centerViewZ) / span, 0.0, 1.0);
        stepLod = ceil(t * uMaxLod);
    } else if (centerViewZ > uFarFocus) {
        float span = max(0.001, uFarMaxBlur - uFarFocus);
        float t = clamp((centerViewZ - uFarFocus) / span, 0.0, 1.0);
        stepLod = ceil(t * uMaxLod);
    }
    stepLod = clamp(stepLod, 0.0, uMaxLod);

    bool useBilinear = (uBilinearMode == 2) || (uBilinearMode == 1 && centerViewZ < uNearFocus + 0.5);
    vec2 uvMargin = vec2(0.0);
    if (useBilinear) {
        vec2 baseSize = getBucketBaseSize(vBucket);
        vec2 blockSize = min(vec2(exp2(stepLod)), baseSize);
        vec2 blurTexels = (uShaderPixelProtect == 1) ? vec2(0.5) : (0.5 * blockSize);
        uvMargin = blurTexels / baseSize;
    }

    float dirX = aCorner.x * 2.0;        // -1 (左) / +1 (右)
    float dirY = aCorner.y * 2.0 - 1.0;  // -1 (下) / +1 (上)

    vec2 expandedCorner = vec2(
        aCorner.x + dirX * uvMargin.x,
        aCorner.y + dirY * uvMargin.y
    );
    vUV = vec2(
        aUV.x + dirX * uvMargin.x,
        aUV.y - dirY * uvMargin.y
    );

    vec3 worldPos = aInstancePos
        + uCamRight * (expandedCorner.x * aInstanceScale.x)
        + vec3(0.0, expandedCorner.y * aInstanceScale.y, 0.0);

    vec4 viewPos = uViewMatrix * vec4(worldPos, 1.0);
    vViewZ = -viewPos.z;
    gl_Position = uProjectionMatrix * viewPos;
}
`;

// インスタンス描画対応 ビルボードフラグメントシェーダー
// ミップマップを使わず LOD 0 のみからブロックサンプリング＆バイリニア補間を行う
// 仮想透明境界（範囲外を vec4(0.0) 扱い）により、テクスチャ端も滑らかにぼかす
export const billboardFsSource = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;

in vec2 vUV;
in float vViewZ;
flat in int vBucket;
flat in float vLayer;
out vec4 fragColor;

uniform sampler2DArray uTex16x8;
uniform sampler2DArray uTex16x16;
uniform sampler2DArray uTex16x32;
uniform sampler2DArray uTex32x32;

uniform float uNearMaxBlur;
uniform float uNearFocus;
uniform float uFarFocus;
uniform float uFarMaxBlur;
uniform float uMaxLod;
uniform int uBilinearMode;       // 0: OFF, 1: 近くのみ, 2: 全体ON
uniform int uShaderPixelProtect; // 0: 広いボケ（ミップマップ相当）, 1: ピクセル保護（境界1pxのみ補間）

uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogEnd;

vec4 fetchBlock(
    sampler2DArray tex,
    vec2 b,
    vec2 virtualSize,
    vec2 blockSize,
    vec2 invBaseSize,
    float layer
) {
    // 仮想透明境界: テクスチャ範囲外は完全透明として扱う
    if (b.x < 0.0 || b.y < 0.0 || b.x >= virtualSize.x || b.y >= virtualSize.y) {
        return vec4(0.0);
    }
    vec2 uv = (b * blockSize + 0.5) * invBaseSize;
    return textureLod(tex, vec3(uv, layer), 0.0);
}

// シェーダリサイズ方式: ミップマップを一切使わず LOD 0 のみからブロックサンプリング
vec4 sampleShaderResizeArray(sampler2DArray tex, vec2 uv, float layer, float lod, bool useBilinear) {
    vec2 baseSize = vec2(textureSize(tex, 0).xy);
    vec2 invBaseSize = 1.0 / baseSize;
    // 非正方形(16x8等)でも各軸の仮想解像度が 1.0 未満にならないよう軸ごとにクランプ
    vec2 blockSize = min(vec2(exp2(lod)), baseSize);

    if (!useBilinear) {
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x >= 1.0 || uv.y >= 1.0) {
            return vec4(0.0);
        }
        vec2 blockCoord = floor(uv * baseSize / blockSize) * blockSize;
        vec2 sampleUV = (blockCoord + 0.5) * invBaseSize;
        return textureLod(tex, vec3(sampleUV, layer), 0.0);
    }

    vec2 virtualSize = baseSize / blockSize;
    vec2 coord = uv * virtualSize - 0.5;
    vec2 base = floor(coord);
    vec2 f = (uShaderPixelProtect == 1)
        ? clamp((coord - base - 0.5) * blockSize + 0.5, 0.0, 1.0)
        : (coord - base);

    vec4 c00 = fetchBlock(tex, base + vec2(0.0, 0.0), virtualSize, blockSize, invBaseSize, layer);
    vec4 c10 = fetchBlock(tex, base + vec2(1.0, 0.0), virtualSize, blockSize, invBaseSize, layer);
    vec4 c01 = fetchBlock(tex, base + vec2(0.0, 1.0), virtualSize, blockSize, invBaseSize, layer);
    vec4 c11 = fetchBlock(tex, base + vec2(1.0, 1.0), virtualSize, blockSize, invBaseSize, layer);

    return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

vec4 sampleBucket(int bucket, vec2 uv, float layer, float lod, bool useBilinear) {
    if (bucket == 0) {
        return sampleShaderResizeArray(uTex16x8, uv, layer, lod, useBilinear);
    } else if (bucket == 1) {
        return sampleShaderResizeArray(uTex16x16, uv, layer, lod, useBilinear);
    } else if (bucket == 2) {
        return sampleShaderResizeArray(uTex16x32, uv, layer, lod, useBilinear);
    } else {
        return sampleShaderResizeArray(uTex32x32, uv, layer, lod, useBilinear);
    }
}

void main() {
    float stepLod = 0.0;

    if (vViewZ < uNearFocus) {
        float span = max(0.001, uNearFocus - uNearMaxBlur);
        float t = clamp((uNearFocus - vViewZ) / span, 0.0, 1.0);
        stepLod = ceil(t * uMaxLod);
    } else if (vViewZ > uFarFocus) {
        float span = max(0.001, uFarMaxBlur - uFarFocus);
        float t = clamp((vViewZ - uFarFocus) / span, 0.0, 1.0);
        stepLod = ceil(t * uMaxLod);
    }

    stepLod = clamp(stepLod, 0.0, uMaxLod);

    bool useBilinear = (uBilinearMode == 2) || (uBilinearMode == 1 && vViewZ < uNearFocus);
    vec4 texColor = sampleBucket(vBucket, vUV, vLayer, stepLod, useBilinear);

    if (texColor.a < 0.01) {
        discard;
    }

    // 乗算済みアルファを維持した大気フォグ
    float fogFactor = clamp((vViewZ - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogFactor = fogFactor * fogFactor * 0.65;
    vec3 finalRgb = mix(texColor.rgb, uFogColor * texColor.a, fogFactor);

    fragColor = vec4(finalRgb, texColor.a);
}
`;

// ハイトマップ地形用 頂点シェーダー
export const terrainVsSource = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec2 aUV;

uniform mat4 uViewMatrix;
uniform mat4 uProjectionMatrix;

out vec3 vColor;
out vec2 vUV;
out float vViewZ;

void main() {
    vColor = aColor;
    vUV = aUV;
    vec4 viewPos = uViewMatrix * vec4(aPosition, 1.0);
    vViewZ = -viewPos.z;
    gl_Position = uProjectionMatrix * viewPos;
}
`;

// ハイトマップ地形用 フラグメントシェーダー
export const terrainFsSource = `#version 300 es
precision highp float;

in vec3 vColor;
in vec2 vUV;
in float vViewZ;
out vec4 fragColor;

uniform sampler2D uGrainTex;
uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogEnd;

void main() {
    float grain = texture(uGrainTex, vUV).r;
    vec3 baseColor = vColor * (0.86 + grain * 0.24);

    float fogFactor = clamp((vViewZ - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogFactor = fogFactor * fogFactor * 0.72;
    vec3 finalRgb = mix(baseColor, uFogColor, fogFactor);

    fragColor = vec4(finalRgb, 1.0);
}
`;

// ハイトマップ追従 道デカール用 頂点シェーダー
export const roadDecalVsSource = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aUV;
layout(location = 2) in vec3 aMeta; // x: styleId (0=dirt, 1=cobble), y: edgeFactor (0..1), z: shade

uniform mat4 uViewMatrix;
uniform mat4 uProjectionMatrix;

out vec2 vUV;
out float vStyle;
out float vEdge;
out float vShade;
out float vViewZ;

void main() {
    vUV = aUV;
    vStyle = aMeta.x;
    vEdge = aMeta.y;
    vShade = aMeta.z;
    vec4 viewPos = uViewMatrix * vec4(aPosition, 1.0);
    vViewZ = -viewPos.z;
    gl_Position = uProjectionMatrix * viewPos;
}
`;

// ハイトマップ追従 道デカール用 フラグメントシェーダー
// 4色のピクセル調土道・石畳パターンと、道端のピクセル調ディザ馴染ませを描画
export const roadDecalFsSource = `#version 300 es
precision highp float;

in vec2 vUV;
in float vStyle;
in float vEdge;
in float vShade;
in float vViewZ;
out vec4 fragColor;

uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogEnd;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

void main() {
    // 1ワールド単位あたり約8ピクセルのドットグリッドへ量子化
    vec2 px = floor(vUV * 8.0);
    float n = hash21(px);

    // 道端 (vEdge: 0.72 .. 1.0) をピクセル粒のディザで草原へ自然に馴染ませる
    float edgeT = clamp((vEdge - 0.70) / 0.30, 0.0, 1.0);
    if (edgeT > 0.0) {
        if (n < edgeT * 1.08) {
            discard;
        }
    }

    vec3 col;
    if (vStyle > 0.5) {
        // ヨーロッパ山村の石畳 (4色パレット)
        vec2 tile = floor(px / vec2(4.0, 3.0));
        float rowOffset = mod(tile.y, 2.0) * 2.0;
        vec2 shifted = vec2(px.x + rowOffset, px.y);
        vec2 local = mod(shifted, vec2(4.0, 3.0));
        bool isMortar = (local.x < 0.5 || local.y < 0.5);
        float stoneRnd = hash21(floor(shifted / vec2(4.0, 3.0)));

        vec3 mortarCol = vec3(0.42, 0.43, 0.41);
        vec3 stoneDark = vec3(0.58, 0.60, 0.58);
        vec3 stoneMid  = vec3(0.70, 0.71, 0.68);
        vec3 stoneWarm = vec3(0.78, 0.76, 0.71);

        if (isMortar) {
            col = mortarCol;
        } else if (stoneRnd < 0.33) {
            col = stoneDark;
        } else if (stoneRnd < 0.72) {
            col = stoneMid;
        } else {
            col = stoneWarm;
        }
    } else {
        // 踏み固めたアルプスの土道 (4色パレット)
        vec3 dirtDark  = vec3(0.54, 0.44, 0.31);
        vec3 dirtMain  = vec3(0.69, 0.58, 0.42);
        vec3 dirtLight = vec3(0.79, 0.69, 0.52);
        vec3 pebble    = vec3(0.84, 0.80, 0.72);

        if (vEdge > 0.62 && n < 0.45) {
            col = dirtDark;
        } else if (n < 0.16) {
            col = dirtDark;
        } else if (n < 0.70) {
            col = dirtMain;
        } else if (n < 0.93) {
            col = dirtLight;
        } else {
            col = pebble;
        }
    }

    vec3 shaded = col * vShade;
    float fogFactor = clamp((vViewZ - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogFactor = fogFactor * fogFactor * 0.72;
    vec3 finalRgb = mix(shaded, uFogColor, fogFactor);

    fragColor = vec4(finalRgb, 1.0);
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
