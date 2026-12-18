/**
 * ストローク描画シェーダーで共通利用するGLSLコード断片
 */
export const BEZIER_DISTANCE_VERTEX_SHADER_BODY = /* glsl */ `
uniform mat4 uPMatrix;
uniform mat4 uModelMatrix;

uniform float uViewScalePixelRate;

attribute vec2 aPosition;
attribute vec2 aNormal;
attribute vec3 aLocalPosition;
attribute vec2 aLocalNormal;
attribute vec4 aPointParams;

attribute vec2 aLinePoint1;
attribute vec2 aControlPoint1;
attribute vec2 aControlPoint2;
attribute vec2 aLinePoint2;

attribute vec2 aWidth;
attribute vec2 aSmudgeRadius;
attribute vec4 aColor;

attribute float aSeedLocation;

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

void main(void) {
  vPosition = aPosition + aNormal * uViewScalePixelRate;
  vLocalPosition = aLocalPosition + vec3(aLocalNormal * uViewScalePixelRate, 0.0);
  vPointParams = aPointParams;

  gl_Position = uPMatrix * uModelMatrix * vec4(vPosition, 0.0, 1.0);

  vLinePoint1 = aLinePoint1;
  vControlPoint1 = aControlPoint1;
  vControlPoint2 = aControlPoint2;
  vLinePoint2 = aLinePoint2;

  vWidth = aWidth;
  vSmudgeRadius = aSmudgeRadius;
  vColor = aColor;

  vSeedLocation = aSeedLocation;
}
`

/**
 * 三次ベジエ曲線への最短距離を計算するGLSL関数コード
 * From https://www.shadertoy.com/view/4sXyDr
 */
export const DISTANCE_BEZIER_GLSL_CHUNK = /* glsl */ `
#define CLAMP

float distanceBezier(vec2 p, vec2 P0, vec2 P1, vec2 P2, vec2 P3, out float t, out vec2 bezP) {
  // Cubic Bezier curve
  vec2 A = -P0 + 3.0 * P1 - 3.0 * P2 + P3;
  vec2 B = 3.0 * (P0 - 2.0 * P1 + P2);
  vec2 C = 3.0 * (P1 - P0);
  vec2 D = P0;

  float a5 =  6.0 * dot(A, A);
  float a4 = 10.0 * dot(A, B);
  float a3 =  8.0 * dot(A, C)     + 4.0 * dot(B, B);
  float a2 =  6.0 * dot(A, D - p) + 6.0 * dot(B, C);
  float a1 =  4.0 * dot(B, D - p) + 2.0 * dot(C, C);
  float a0 =  2.0 * dot(C, D - p);

  // calculate distances to the control points
  float d0 = length(p - P0);
  float d1 = length(p - P1);
  float d2 = length(p - P2);
  float d3 = length(p - P3);
  float d = min(d0, min(d1, min(d2, d3)));

  // Initial value of t
  t = 0.5;

  // iteration
  for (int i = 0; i < 10; i++) {
    float t2 = t * t;
    float t3 = t2 * t;
    float t4 = t3 * t;
    float t5 = t4 * t;

    float f = a5*t5 + a4*t4 + a3*t3 + a2*t2 + a1*t + a0;
    float df = 5.0*a5*t4 + 4.0*a4*t3 + 3.0*a3*t2 + 2.0*a2*t + a1;

    t = t - f / df;
  }

  // clamp to edge of bezier segment
  #ifdef CLAMP
  t = clamp(t, 0.0, 1.0);
  #endif
  
  // get the point on the curve
  bezP = A*t*t*t + B*t*t + C*t + D;

  // return distance to the point on the curve
  float distance_to_point = length(p - bezP);
  float distance_to_cap_min = min(d0, d3);
  if (distance_to_point < distance_to_cap_min) {
    return distance_to_point;
  }
  else {
    if (d0 <= d3) {
      t = 0.0;
    }
    else {
      t = 1.0;
    }
    return distance_to_cap_min;
  }
}
`
