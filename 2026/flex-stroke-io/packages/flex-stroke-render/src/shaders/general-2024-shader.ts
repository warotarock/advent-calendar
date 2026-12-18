import { StrokeShaderMode } from '../types'
import { DISTANCE_BEZIER_GLSL_CHUNK } from './glsl-chunks'
import { BezierDistanceStrokeShaderBase } from './stroke-shader-base'

/**
 * General2024 モードのストローク描画シェーダー実装クラス。
 * 固定幅の edgePattern を使わず、4点サブピクセルサンプリングによって
 * ぼかし量 0 時でも 1px 相当のアンチエイリアス付きシャープな輪郭を描画する。
 */
export class General2024StrokeShader extends BezierDistanceStrokeShaderBase {
  protected override shaderModeText: StrokeShaderMode = 'General2024'

  protected override initializeFragmentSourceCode() {
    this.fragmentShaderSourceCode = /* glsl */ `
${this.floatPrecisionDefinitionCode}

#define ${this.shaderModeText} 1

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

const float nib_textureBaseScale = 0.01;
const float nib_baseStrengthScale = 2.0;
const float surface_baseStrengthScale = 1.0;

float linerstep(float step_min, float step_max, float x) {
  float denom = step_max - step_min;
  if (denom <= 1e-5) {
    return x >= step_max ? 1.0 : 0.0;
  }
  float min_t = max(x, step_min);
  return clamp((min_t - step_min) / denom, 0.0, 1.0);
}

void main(void) {
  vec2 p  = vLocalPosition.xy;
  vec2 P0 = vLinePoint1;
  vec2 P1 = vControlPoint1;
  vec2 P2 = vControlPoint2;
  vec2 P3 = vLinePoint2;
  float t;
  vec2 bezP;

  float minRadiusOffset = -100.0;
  const float minSmudgeWidth = 0.001; // linerstep で step_min == step_max となるのを防ぐための最小ぼかし幅
  float smudgeRadius = max(mix(vSmudgeRadius.x, vSmudgeRadius.y, clamp(vLocalPosition.z, 0.0, 1.0)), 0.0);
  float effectiveSmudgeRadius = max(uSmudgeRadius + smudgeRadius, minSmudgeWidth);

  // 4点サブピクセルサンプリング（4x MSAA 相当）
  vec2 p1 = vec2(p.x + uViewScalePixelRate * (0.375 - 0.5), p.y + uViewScalePixelRate * (0.125 - 0.5));
  vec2 p2 = vec2(p.x + uViewScalePixelRate * (0.875 - 0.5), p.y + uViewScalePixelRate * (0.375 - 0.5));
  vec2 p3 = vec2(p.x + uViewScalePixelRate * (0.625 - 0.5), p.y + uViewScalePixelRate * (0.875 - 0.5));
  vec2 p4 = vec2(p.x + uViewScalePixelRate * (0.125 - 0.5), p.y + uViewScalePixelRate * (0.625 - 0.5));

  float distance1 = distanceBezier(p1, P0, P1, P2, P3, t, bezP);
  float width1 = mix(vWidth.x, vWidth.y, t);
  float distance2 = distanceBezier(p2, P0, P1, P2, P3, t, bezP);
  float width2 = mix(vWidth.x, vWidth.y, t);
  float distance3 = distanceBezier(p3, P0, P1, P2, P3, t, bezP);
  float width3 = mix(vWidth.x, vWidth.y, t);
  float distance4 = distanceBezier(p4, P0, P1, P2, P3, t, bezP);
  float width4 = mix(vWidth.x, vWidth.y, t);

  if (width1 <= 0.0 && width2 <= 0.0 && width3 <= 0.0 && width4 <= 0.0) {
    discard;
    return;
  }

  float smudge_strength1 = linerstep(clamp(width1 - effectiveSmudgeRadius, minRadiusOffset, width1), width1, distance1);
  float smudge_strength2 = linerstep(clamp(width2 - effectiveSmudgeRadius, minRadiusOffset, width2), width2, distance2);
  float smudge_strength3 = linerstep(clamp(width3 - effectiveSmudgeRadius, minRadiusOffset, width3), width3, distance3);
  float smudge_strength4 = linerstep(clamp(width4 - effectiveSmudgeRadius, minRadiusOffset, width4), width4, distance4);
  float smudge_strength = 1.0 - (smudge_strength1 + smudge_strength2 + smudge_strength3 + smudge_strength4) / 4.0;

  if (smudge_strength <= 0.0) {
    discard;
    return;
  }

  // ペン先のテクスチャを取得
  float nib_textureScale = nib_textureBaseScale * uTextureScale;
  vec2 nib_textureUV = vec2(vPosition.x * nib_textureScale + vSeedLocation,
                            vPosition.y * nib_textureScale + vSeedLocation * 2.0);
  vec4 nibColor = texture2D(uTexture0, nib_textureUV);

  float nib_strength = nibColor.r * smudge_strength * nib_baseStrengthScale;

  // 紙質のテクスチャを取得
  float surface_textureScale = 0.01 * uTextureScale;
  vec4 surfaceColor = texture2D(uTexture1, vPosition * surface_textureScale);
  float surface_strength = surfaceColor.r * surface_baseStrengthScale * uSurfaceTexture_strength;

  // 最終的な不透明度を計算
  float pointAlpha = mix(vColor.a, vPointParams.w, t);
  float alpha = pointAlpha * clamp(nib_strength - surface_strength, 0.0, 1.0);
  float finalAlpha = clamp(
    uGlobalAlpha >= 0.0
    ? alpha * uGlobalAlpha
    : (1.0 - alpha) * (-uGlobalAlpha)
    , 0.0, 1.0);

  gl_FragColor = vec4(vColor.rgb, finalAlpha);
}
`
  }
}
