import { StrokeShaderMode } from '../types'
import { DISTANCE_BEZIER_GLSL_CHUNK } from './glsl-chunks'
import { BezierDistanceStrokeShaderBase } from './stroke-shader-base'

/**
 * General2025 モードのストローク描画シェーダー実装クラス
 */
export class General2025StrokeShader extends BezierDistanceStrokeShaderBase {
  protected override shaderModeText: StrokeShaderMode = 'General2025'

  protected override initializeFragmentSourceCode() {
    this.fragmentShaderSourceCode = /* glsl */ `
${this.floatPrecisionDefinitionCode}

#define ${this.shaderModeText} 1
#if defined(General2025) || defined(WaterColor2025)
#define NewStrokeStyle2025 1
#endif

${DISTANCE_BEZIER_GLSL_CHUNK}

uniform float uSmudgeRadius;
uniform float uTextureScale;
uniform float uSurfaceTexture_strength;
uniform float uViewScalePixelRate;
uniform float uGlobalAlpha;

uniform sampler2D uTexture0;
uniform sampler2D uTexture1;
uniform sampler2D uPatternTex;

varying vec2 vPosition;
varying vec3 vLocalPosition;
varying vec4 vPointParams;

varying vec2 vLinePoint1;
varying vec2 vControlPoint1;
varying vec2 vControlPoint2;
varying vec2 vLinePoint2;

varying vec2 vWidth;
varying vec2 vSmudgeRadius;
varying vec4 vColor;

varying float vSeedLocation;

const float nib_textureOffset = 0.5; // ペン先のベースのテクスチャとずらすため0.5を足している

#ifdef WaterColor2025
  const float nib_textureBaseScale = 0.01;
  const float nib_baseStrengthScale = 1.3; // 水彩は色を薄くして、紙質も弱くする
  const float nib_textureBaseStrength = 0.4;
  const float surface_baseStrengthScale = 0.05;
#else
  const float nib_textureBaseScale = 0.01;
  const float nib_baseStrengthScale = 2.0;
  const float nib_textureBaseStrength = 0.5;
  const float surface_baseStrengthScale = 1.0;
#endif

const float minSmudgeWidth = 0.001; // smoothstep で edge0 >= edge1 となるのを防ぐための最小ぼかし幅

// 補間関数
float linerstep(float step_min, float step_max, float x) {
  float min_t = max(x, step_min);
  float result = clamp((min_t - step_min) / (step_max - step_min), 0.0, 1.0);
  return result;
}

float limitSmudgeRadius(float smudgeRadius) {
  return clamp(uSmudgeRadius + smudgeRadius, minSmudgeWidth, max(vPointParams.z, minSmudgeWidth));
}

// ペン先のメインパターン
float nib_mainPattern(vec2 uv, float width, float distance, float smudgeRadius) {
  float smudgeEdgeWidth = width - limitSmudgeRadius(smudgeRadius);
  float radialSmudgeStrength = 1.0 - smoothstep(smudgeEdgeWidth, width, distance);
  float nibValue = texture2D(uTexture0, uv).r;
  float nib_strength = clamp((nibValue - nib_textureBaseStrength) + radialSmudgeStrength, 0.0, 1.0);
  return nib_strength;
}

#define PI 3.1415926535897932384626433832795
float atan2(in float y, in float x) {
  return x == 0.0 ? sign(y) * PI / 2.0 : atan(y, x);
}

// ペン先のエッジのテクスチャ取得
float edgeTexture(float u, float v, float value) {
  // エッジ値とテクスチャ値を足した値が０を超えた分だけをマスク値とすることで、
  // テクスチャの値が大きいところから先にマスクされていくようになる
  float nibValue = 1.0 - texture2D(uTexture0, vec2(u, v)).r;
  float negativeStrength = clamp((nibValue - nib_textureBaseStrength) + value, 0.0, 1.0);
  return negativeStrength;
}

// ペン先のエッジパターン
float edgePattern(in vec2 p, in vec2 bezP, in float width, in float t, in float distance, in vec2 nib_textureUV, in vec2 P3) {
  float edge_strength = 0.0;
  float edgeWidth = 2.0;
  float edgeWidthRate = min(edgeWidth / width / uTextureScale, 0.5); // エッジは線幅の半分を最大値とする
  float edgeUVScale = 1.0;
  float left_u = mix(vPointParams.x, vPointParams.y, t) * edgeUVScale;
  const float angleAlphaStartRate = 0.3;
  const float angleAlphaWidthRate = 0.4;
  const float cornerStartRatio = angleAlphaStartRate;
  const float cornerEndRatio = (angleAlphaStartRate + angleAlphaWidthRate);
  if (t <= 0.0) {
    // ストロークの左側から右側に向けて大きくなる値
    float normalizedV = (distance + width) / (width * 2.0);
    // 内側から外側に向けて大きくなる値
    float cornerValue = clamp(1.0 - (1.0 - normalizedV) / edgeWidthRate, 0.0, 1.0);
    // 末尾側
    {
      float pAngle = clamp((atan2(p.x, p.y) + PI) / PI, 0.0, 1.0);
      float leftNegaAlpha = 0.0;
      float leftValue = (1.0 - smoothstep(cornerStartRatio, cornerEndRatio, pAngle));
      if (leftValue > 0.0) {
        leftNegaAlpha = edgeTexture(nib_textureUV.x, nib_textureUV.y, cornerValue) * leftValue;
      }
      float rightNegaAlpha = 0.0;
      float rightValue = (1.0 - smoothstep(cornerStartRatio, cornerEndRatio, 1.0 - pAngle));
      if (rightValue > 0.0) {
        rightNegaAlpha = edgeTexture(nib_textureUV.x, nib_textureUV.y, cornerValue) * rightValue;
      }
      edge_strength = (leftNegaAlpha + rightNegaAlpha);
    }
  }
  // 先端側
  else if (t >= 1.0) {
    p -= P3; // 先端側は先端の頂点位置を原点にする
    float normalizedV = (distance + width) / (width * 2.0);
    float cornerValue = clamp(1.0 - (1.0 - normalizedV) / edgeWidthRate, 0.0, 1.0);
    {
      float pAngle = clamp((atan2(-p.x, p.y) + PI) / PI, 0.0, 1.0);
      float leftNegaAlpha = 0.0;
      float leftValue = (1.0 - smoothstep(cornerStartRatio, cornerEndRatio, pAngle));
      if (leftValue > 0.0) {
        leftNegaAlpha = edgeTexture(nib_textureUV.x, nib_textureUV.y, cornerValue) * leftValue;
      }
      float rightNegaAlpha = 0.0;
      float rightValue = (1.0 - smoothstep(cornerStartRatio, cornerEndRatio, 1.0 - pAngle));
      if (rightValue > 0.0) {
        rightNegaAlpha = edgeTexture(nib_textureUV.x, nib_textureUV.y, cornerValue) * rightValue;
      }
      edge_strength = (leftNegaAlpha + rightNegaAlpha);
    }
  }
  // 中間
  else {
    float py = distance * (p.y > bezP.y ? 1.0 : -1.0);
    float normalizedV = (py + width) / (width * 2.0); // ストローク中心を半径だけずらしたうえで線幅で割ることで正規化
    float leftValue = clamp(1.0 - (normalizedV) / edgeWidthRate, 0.0, 1.0);
    float rightValue = clamp(1.0 - (1.0 - normalizedV) / edgeWidthRate, 0.0, 1.0);
    edge_strength = edgeTexture(nib_textureUV.x, nib_textureUV.y, leftValue + rightValue);
  }

  return 1.0 - edge_strength;
}

void main(void) {
  // 基本パラメータの計算
  vec2 p  = vLocalPosition.xy;
  vec2 P0 = vLinePoint1;
  vec2 P1 = vControlPoint1;
  vec2 P2 = vControlPoint2;
  vec2 P3 = vLinePoint2;
  float t;
  vec2 bezP;
  float main_distance = distanceBezier(p, P0, P1, P2, P3, t, bezP);
  float main_width = mix(vWidth.x, vWidth.y, t);
  if (main_width <= 0.0) {
    discard;
    return;
  }

  float minRadiusOffset = -100.0;
  float smudgeRadius = max(mix(vSmudgeRadius.x, vSmudgeRadius.y, clamp(vLocalPosition.z, 0.0, 1.0)), 0.0);
  float effectiveSmudgeRadius = max(uSmudgeRadius + smudgeRadius, minSmudgeWidth);
  float smudged_strength = 1.0 - smoothstep(max(main_width - effectiveSmudgeRadius, minRadiusOffset), main_width, main_distance);

  if (smudged_strength <= 0.0) {
    discard;
    return;
  }

  // ペン先のテクスチャを取得
  float nib_textureScale = nib_textureBaseScale * uTextureScale;
  vec2 nib_textureUV = vec2(vPosition.x * nib_textureScale + vSeedLocation,
                            vPosition.y * nib_textureScale + vSeedLocation * 2.0);
  vec4 nibColor = texture2D(uTexture0, nib_textureUV);

  // ペン先の強度を計算
  // ペンのテクスチャのピクセルは0.5を基準とした強度になっている。
  // 2.0を掛けることで、ストロークの中心で黒くなるよう塗りつぶすことができる。
  vec2 nib_pos = vPosition * nib_textureScale * uTextureScale + nib_textureOffset;
  float nib_mainPatternStrength = nib_mainPattern(nib_pos, main_width, main_distance, smudgeRadius);
  float nib_edgePatternStrength = edgePattern(p, bezP, main_width, t, main_distance, nib_textureUV + 0.5, P3);

  float nib_strength = clamp(
    nibColor.r * nib_baseStrengthScale
     * nib_mainPatternStrength
     * nib_edgePatternStrength
    , 0.0, 2.0);

  // 紙質のテクスチャを取得
  float surface_textureScale = 0.02 * uTextureScale;
  vec4 surfaceColor = texture2D(uTexture1, vPosition * surface_textureScale);

  // 紙質の強度を計算
  float surface_strength = surfaceColor.r * surface_baseStrengthScale * uSurfaceTexture_strength;

  // 最終的な不透明度を計算
  float pointAlpha = mix(vColor.a, vPointParams.w, t);
  float alpha = pointAlpha * clamp(nib_strength - surface_strength, 0.0, 1.0);
  float finalAlpha = clamp(
    uGlobalAlpha >= 0.0
    ? alpha * uGlobalAlpha  // 通常のアルファ合成
    : (1.0 - alpha) * (-uGlobalAlpha) // 囲み塗りで内側にぼかす場合のアルファ合成
    , 0.0, 1.0);

  gl_FragColor = vec4(vColor.rgb, finalAlpha);
}
`
  }
}

// 既存コードのクラス名との互換エイリアス
export { General2025StrokeShader as BezierDistanceStrokeShader_2025 }
