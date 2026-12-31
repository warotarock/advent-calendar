import * as THREE from 'three';

export interface PlainMaterialParams {
  texture: THREE.Texture;
  culling?: boolean;
  depthTest?: boolean;
  depthWrite?: boolean;
  depthOffset?: number;
}

export interface FoggedSpecularMaterialParams {
  texture: THREE.Texture;
  ambientLightColor: THREE.Vector3;
  directionalLightColor: THREE.Vector3;
  specular: number;
  specularColor: THREE.Vector3;
  fogColor: THREE.Vector4;
  fogDepthNear: number;
  fogDepthFar: number;
  culling?: boolean;
  depthTest?: boolean;
  depthWrite?: boolean;
  depthOffset?: number;
  skinned?: boolean;
  maxBones?: number;
  storybookShading?: boolean;
}

export interface PlainMaterialUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uSampler: THREE.IUniform<THREE.Texture>;
  uObjectColor: THREE.IUniform<THREE.Vector4>;
  uObjectColorInfluence: THREE.IUniform<THREE.Vector4>;
  uDepthOffset: THREE.IUniform<number>;
}

export interface FoggedSpecularUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uSampler: THREE.IUniform<THREE.Texture>;
  uAmbientLightColor: THREE.IUniform<THREE.Vector3>;
  uDirectionalLightColor: THREE.IUniform<THREE.Vector3>;
  uDirectionalLightVector: THREE.IUniform<THREE.Vector3>;
  uSpecular: THREE.IUniform<number>;
  uSpecularColor: THREE.IUniform<THREE.Vector3>;
  uObjectColor: THREE.IUniform<THREE.Vector4>;
  uObjectColorInfluence: THREE.IUniform<THREE.Vector4>;
  uDepthOffset: THREE.IUniform<number>;
  uFogColor: THREE.IUniform<THREE.Vector4>;
  uFogDepthNear: THREE.IUniform<number>;
  uFogDepthFar: THREE.IUniform<number>;
  uStorybookShading: THREE.IUniform<number>;
}

export interface FoggedSpecularSkinnedUniforms extends FoggedSpecularUniforms {
  uBoneMatrices: THREE.IUniform<THREE.Matrix4[]>;
}

export interface ScreenTransitionUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTransitionColor: THREE.IUniform<THREE.Vector4>;
}

const PLAIN_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  uniform float uDepthOffset;

  void main(void) {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z += uDepthOffset * 100.0;
    vUv = uv;
  }
`;

const PLAIN_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  varying vec2 vUv;
  uniform sampler2D uSampler;
  uniform vec4 uObjectColor;
  uniform vec4 uObjectColorInfluence;

  void main(void) {
    vec4 texColor = texture2D(uSampler, vUv);
    gl_FragColor = vec4(
      texColor.r * (1.0 - uObjectColorInfluence.r) + uObjectColor.r * uObjectColorInfluence.r,
      texColor.g * (1.0 - uObjectColorInfluence.g) + uObjectColor.g * uObjectColorInfluence.g,
      texColor.b * (1.0 - uObjectColorInfluence.b) + uObjectColor.b * uObjectColorInfluence.b,
      texColor.a * (1.0 + (uObjectColor.a - 1.0) * uObjectColorInfluence.a)
    );
  }
`;

function buildFoggedSpecularVertexShader(skinned: boolean, maxBones: number): string {
  const skinDecl = skinned
    ? `
#ifndef USE_SKINNING
  attribute vec4 skinIndex;
  attribute vec4 skinWeight;
#endif
  uniform mat4 uBoneMatrices[${maxBones}];
`
    : '';

  const skinCalc = skinned
    ? `
    mat4 skinMat =
      uBoneMatrices[int(skinIndex.x)] * skinWeight.x +
      uBoneMatrices[int(skinIndex.y)] * skinWeight.y +
      uBoneMatrices[int(skinIndex.z)] * skinWeight.z +
      uBoneMatrices[int(skinIndex.w)] * skinWeight.w;
    vec3 localPos = (skinMat * vec4(position, 1.0)).xyz;
    vec3 localNormal = mat3(skinMat) * normal;
`
    : `
    vec3 localPos = position;
    vec3 localNormal = normal;
`;

  return /* glsl */ `
  ${skinDecl}
  uniform float uDepthOffset;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewPosition;
  varying float vDepthForFog;

  void main(void) {
    ${skinCalc}
    vec4 mvPos = modelViewMatrix * vec4(localPos, 1.0);
    vViewPosition = mvPos.xyz;
    vViewNormal = normalMatrix * localNormal;
    gl_Position = projectionMatrix * mvPos;
    gl_Position.z += uDepthOffset * 100.0;
    vDepthForFog = length(gl_Position) * 0.01;
    vUv = uv;
  }
`;
}

const FOGGED_SPECULAR_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform sampler2D uSampler;
  uniform vec3 uAmbientLightColor;
  uniform vec3 uDirectionalLightColor;
  uniform vec3 uDirectionalLightVector;
  uniform float uSpecular;
  uniform vec3 uSpecularColor;

  uniform vec4 uObjectColor;
  uniform vec4 uObjectColorInfluence;

  uniform vec4 uFogColor;
  uniform float uFogDepthNear;
  uniform float uFogDepthFar;
  uniform float uStorybookShading;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewPosition;
  varying float vDepthForFog;

  void main(void) {
    vec4 texColor = texture2D(uSampler, vUv);

    vec3 nnormal = normalize(vViewNormal);
    float ndotl = dot(nnormal, uDirectionalLightVector);
    float lambert = clamp(ndotl, 0.0, 1.0);
    // Half-Lambert でローポリゴンの硬い稜線を水彩グラデーションのように滑らかに繋ぐ
    float halfLambert = pow(ndotl * 0.5 + 0.5, 2.0);
    float directional = mix(lambert, mix(lambert, halfLambert, 0.72), uStorybookShading);

    vec3 viewVec = normalize(vViewPosition);
    float rawSpec = pow(
      max(dot(nnormal, normalize(uDirectionalLightVector - viewVec)), 0.0),
      max(uSpecular, 0.0001)
    );
    // uSpecular が小さい自然物・雪原・気球(< 6.0)のプラスチック的な広いテカリを抑え、
    // オーナメントやツリーの星(>= 6.0)のきらめきはしっかり残してブルームに繋げる
    float specScale = mix(
      1.0,
      mix(0.30, 1.20, smoothstep(4.5, 10.0, uSpecular)),
      uStorybookShading
    );
    float specular = rawSpec * specScale;

    // Shadow01 や SnowPetal など DirectionalLightColor=(0,0,0) の特殊オブジェクトには色味変化を掛けない
    float dirWeight = clamp(length(uDirectionalLightColor) * 1.5, 0.0, 1.0) * uStorybookShading;

    // 日陰にほんのり澄んだ冬の空色（シアンブルー）、日向にほんのり温かい陽光を添える
    float shadowMask = 1.0 - smoothstep(-0.35, 0.45, ndotl);
    vec3 coolShadowTint = mix(vec3(1.0), vec3(0.75, 0.95, 1.05), shadowMask * dirWeight * 0.75);
    vec3 warmSunTint = mix(vec3(1.0), vec3(1.04, 1.01, 0.96), dirWeight);

    // 輪郭の空気感を出すごく控えめなリムライト
    float rim = pow(1.0 - clamp(abs(dot(nnormal, -viewVec)), 0.0, 1.0), 2.0);
    vec3 rimLight = texColor.rgb * vec3(0.96, 0.48, 1.04) * rim * 0.07 * dirWeight * (0.4 + 0.6 * halfLambert);

    vec3 ambientColor = texColor.rgb * uAmbientLightColor * coolShadowTint;
    vec3 dirColor = texColor.rgb * uDirectionalLightColor * warmSunTint * directional;
    vec3 specColor = uSpecularColor * specular;

    vec4 color = vec4(ambientColor + dirColor + specColor + rimLight, texColor.a);

    color = vec4(
      color.r * (1.0 - uObjectColorInfluence.r) + uObjectColor.r * uObjectColorInfluence.r,
      color.g * (1.0 - uObjectColorInfluence.g) + uObjectColor.g * uObjectColorInfluence.g,
      color.b * (1.0 - uObjectColorInfluence.b) + uObjectColor.b * uObjectColorInfluence.b,
      color.a * (1.0 + (uObjectColor.a - 1.0) * uObjectColorInfluence.a)
    );

    float fogInfluence = clamp(
      (vDepthForFog - uFogDepthNear) / (uFogDepthFar - uFogDepthNear) - pow(length(color.rgb), 2.0) * 0.2,
      0.0,
      1.0
    );
    vec4 tempFogColor = vec4(uFogColor.rgb, color.a);
    gl_FragColor = tempFogColor * fogInfluence + color * (1.0 - fogInfluence);
  }
`;

export function createPlainMaterial(
  params: PlainMaterialParams
): THREE.ShaderMaterial {
  const uniforms: PlainMaterialUniforms = {
    uSampler: { value: params.texture },
    uObjectColor: { value: new THREE.Vector4(0, 0, 0, 0) },
    uObjectColorInfluence: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDepthOffset: { value: params.depthOffset ?? 0.0 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: PLAIN_VERTEX_SHADER,
    fragmentShader: PLAIN_FRAGMENT_SHADER,
    transparent: true,
    depthTest: params.depthTest ?? true,
    depthWrite: params.depthWrite ?? true,
    side: (params.culling ?? true) ? THREE.FrontSide : THREE.DoubleSide,
  });
}

export function createFoggedSpecularMaterial(
  params: FoggedSpecularMaterialParams
): THREE.ShaderMaterial {
  const skinned = params.skinned ?? false;
  const maxBones = params.maxBones ?? 16;

  const uniforms: FoggedSpecularUniforms = {
    uSampler: { value: params.texture },
    uAmbientLightColor: { value: params.ambientLightColor.clone() },
    uDirectionalLightColor: { value: params.directionalLightColor.clone() },
    uDirectionalLightVector: { value: new THREE.Vector3(0, 0, 1) },
    uSpecular: { value: params.specular },
    uSpecularColor: { value: params.specularColor.clone() },
    uObjectColor: { value: new THREE.Vector4(0, 0, 0, 0) },
    uObjectColorInfluence: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDepthOffset: { value: params.depthOffset ?? 0.0 },
    uFogColor: { value: params.fogColor.clone() },
    uFogDepthNear: { value: params.fogDepthNear },
    uFogDepthFar: { value: params.fogDepthFar },
    uStorybookShading: { value: params.storybookShading === false ? 0.0 : 1.0 },
  };

  if (skinned) {
    const matrices: THREE.Matrix4[] = [];
    for (let i = 0; i < maxBones; i++) {
      matrices.push(new THREE.Matrix4());
    }
    (uniforms as FoggedSpecularSkinnedUniforms).uBoneMatrices = {
      value: matrices,
    };
  }

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: buildFoggedSpecularVertexShader(skinned, maxBones),
    fragmentShader: FOGGED_SPECULAR_FRAGMENT_SHADER,
    transparent: true,
    depthTest: params.depthTest ?? true,
    depthWrite: params.depthWrite ?? true,
    side: (params.culling ?? true) ? THREE.FrontSide : THREE.DoubleSide,
  });
}

export function createScreenTransitionMaterial(): THREE.ShaderMaterial {
  const uniforms: ScreenTransitionUniforms = {
    uTransitionColor: { value: new THREE.Vector4(0, 0, 0, 1) },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      void main(void) {
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform vec4 uTransitionColor;
      void main(void) {
        gl_FragColor = uTransitionColor;
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
