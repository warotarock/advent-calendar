import * as THREE from 'three';
import { LCGsRandomize } from '../animation/ipoEvaluator';
import type { ObjectLayoutData } from '../types/sceneData';

export const CHIMNEY_LOCAL_OFFSETS: Record<
  string,
  Array<[number, number, number]>
> = {
  scene01_House01: [[-4.295, -0.065, 20.05]],
  scene01_House02: [
    [-3.905, -0.065, 20.05],
    [4.315, -0.065, 20.05],
  ],
  scene01_House03: [[-4.295, -0.065, 20.05]],
  scene01_MyHome: [[-4.295, -0.065, 16.95]],
};

const RADIAL_SEGMENTS = 4;
const HEIGHT_SEGMENTS = 40;
const TILT_RAD = (10 * Math.PI) / 180;

export interface ChimneyHouseSource {
  layout: ObjectLayoutData;
  mesh: THREE.Mesh;
}

export interface ChimneySmokeUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uPhase: THREE.IUniform<number>;
  uSpeedScale: THREE.IUniform<number>;
  uSmokeHeight: THREE.IUniform<number>;
  uBaseWidth: THREE.IUniform<number>;
  uTopWidth: THREE.IUniform<number>;
  uBaseRotation: THREE.IUniform<number>;
  uWindRight: THREE.IUniform<THREE.Vector3>;
  uWindDepth: THREE.IUniform<THREE.Vector3>;
  uTiltSin: THREE.IUniform<number>;
  uTiltCos: THREE.IUniform<number>;
  uColorBottom: THREE.IUniform<THREE.Vector3>;
  uColorTop: THREE.IUniform<THREE.Vector3>;
  uBaseOpacity: THREE.IUniform<number>;
  uFogColor: THREE.IUniform<THREE.Vector4>;
  uFogDepthNear: THREE.IUniform<number>;
  uFogDepthFar: THREE.IUniform<number>;
}

export interface ChimneySmokeItem {
  house: ChimneyHouseSource;
  localOffset: THREE.Vector3;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  active: boolean;
}

const SMOKE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uSpeedScale;
  uniform float uSmokeHeight;
  uniform float uBaseWidth;
  uniform float uTopWidth;
  uniform float uBaseRotation;
  uniform vec3 uWindRight;
  uniform vec3 uWindDepth;
  uniform float uTiltSin;
  uniform float uTiltCos;

  varying float vHeightRatio;
  varying float vDepthForFog;

  void main(void) {
    float v = position.z;
    vHeightRatio = v;

    // 断面サイズ（根元から上へ緩やかに広がる）と家の向きに合わせたZ軸回転
    float width = mix(uBaseWidth, uTopWidth, pow(v, 0.75));
    float c = cos(uBaseRotation);
    float s = sin(uBaseRotation);
    vec2 crossXY = vec2(
      position.x * c - position.y * s,
      position.x * s + position.y * c
    ) * width;

    // 立ち上る中心軸：根元は煙突からスッと出て、開始時カメラ右方向へ15度傾いて伸びる
    float zRise = uSmokeHeight * uTiltCos * v;
    float windDrift = uSmokeHeight * uTiltSin * pow(v, 1.10);

    // 根元(v=0)を完全固定した穏やかなS字ゆらぎ（自己交差しない振幅）
    float t = uTime * 0.045 * uSpeedScale;
    float env = pow(v, 1.15);
    float swayRight = sin(v * 15.0 - t + uPhase) * (1.95 * env);
    float swayDepth = cos(v * 9.7 - t * 0.82 + uPhase * 1.63) * (1.55 * env);

    vec3 worldOffset =
      vec3(crossXY.x, crossXY.y, zRise) +
      uWindRight * (windDrift + swayRight) +
      uWindDepth * swayDepth;

    vec4 mvPos = modelViewMatrix * vec4(worldOffset, 1.0);
    gl_Position = projectionMatrix * mvPos;
    vDepthForFog = length(gl_Position) * 0.01;
  }
`;

const SMOKE_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform vec3 uColorBottom;
  uniform vec3 uColorTop;
  uniform float uBaseOpacity;
  uniform vec4 uFogColor;
  uniform float uFogDepthNear;
  uniform float uFogDepthFar;

  varying float vHeightRatio;
  varying float vDepthForFog;

  void main(void) {
    float v = clamp(vHeightRatio, 0.0, 1.0);

    // 単純な2色グラデーション
    vec3 smokeCol = mix(uColorBottom, uColorTop, smoothstep(0.0, 0.85, v));

    // 根元は不透明度が高く、上に行くほど滑らかに薄くなり上端(v=1)で0になる
    float rootFade = smoothstep(0.0, 0.035, v);
    float topFade = pow(1.0 - v, 1.35);
    float alpha = uBaseOpacity * rootFade * topFade;

    // シーン共通の距離フォグを適用
    float fogInfluence = clamp(
      (vDepthForFog - uFogDepthNear) / (uFogDepthFar - uFogDepthNear) - pow(length(smokeCol), 2.0) * 0.2,
      0.0,
      1.0
    );
    vec3 finalCol = mix(smokeCol, uFogColor.rgb, fogInfluence);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

function createSmokeLatticeGeometry(
  radialSegments = RADIAL_SEGMENTS,
  heightSegments = HEIGHT_SEGMENTS
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const radius = radialSegments === 4 ? Math.SQRT2 / 2 : 0.5;
  const startAngle = radialSegments === 4 ? -Math.PI / 4 : 0;

  for (let j = 0; j <= heightSegments; j++) {
    const v = j / heightSegments;
    for (let i = 0; i < radialSegments; i++) {
      const theta = startAngle + (2 * Math.PI * i) / radialSegments;
      positions.push(Math.cos(theta) * radius, Math.sin(theta) * radius, v);
      uvs.push(i / radialSegments, v);
    }
  }

  for (let j = 0; j < heightSegments; j++) {
    const row0 = j * radialSegments;
    const row1 = (j + 1) * radialSegments;
    for (let i = 0; i < radialSegments; i++) {
      const iNext = (i + 1) % radialSegments;
      const a = row0 + i;
      const b = row0 + iNext;
      const c = row1 + i;
      const d = row1 + iNext;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(positions), 3)
  );
  geometry.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array(uvs), 2)
  );
  geometry.setIndex(indices);
  return geometry;
}

export class ChimneySmokeSystem {
  readonly items: ChimneySmokeItem[] = [];

  private readonly tmpWorldPos = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    houses: ChimneyHouseSource[],
    fogColor: THREE.Vector4,
    fogDepthNear: number,
    fogDepthFar: number
  ) {
    const geometry = createSmokeLatticeGeometry();
    const rng = new LCGsRandomize(20151224);

    // ムービー開始時 (t=1) のカメラから見て向かって右方向
    const forwardXY = new THREE.Vector3(
      -0.082 - 498.7766,
      -7.0343 - -39.9959,
      0
    ).normalize();
    const windRight = new THREE.Vector3()
      .crossVectors(forwardXY, new THREE.Vector3(0, 0, 1))
      .normalize();
    const windDepth = new THREE.Vector3()
      .crossVectors(new THREE.Vector3(0, 0, 1), windRight)
      .normalize();

    const tiltSin = Math.sin(TILT_RAD);
    const tiltCos = Math.cos(TILT_RAD);

    for (const house of houses) {
      const offsets = CHIMNEY_LOCAL_OFFSETS[house.layout.ModelName];
      if (!offsets) continue;

      for (const offset of offsets) {
        const speedScale = 0.22 + rng.random() * 0.16;
        const heightScale = 0.92 + rng.random() * 0.16;
        const uniforms: ChimneySmokeUniforms = {
          uTime: { value: 0.0 },
          uPhase: { value: rng.random() * Math.PI * 2 },
          uSpeedScale: { value: speedScale },
          uSmokeHeight: { value: 24.5 * heightScale },
          uBaseWidth: { value: 0.64 },
          uTopWidth: { value: 2.05 },
          uBaseRotation: { value: house.layout.YawPitchRoll[0] },
          uWindRight: { value: windRight.clone() },
          uWindDepth: { value: windDepth.clone() },
          uTiltSin: { value: tiltSin },
          uTiltCos: { value: tiltCos },
          uColorBottom: { value: new THREE.Vector3(0.88, 0.87, 0.98) },
          uColorTop: { value: new THREE.Vector3(0.97, 0.97, 1.0) },
          uBaseOpacity: { value: 0.98 },
          uFogColor: { value: fogColor.clone() },
          uFogDepthNear: { value: fogDepthNear },
          uFogDepthFar: { value: fogDepthFar },
        };

        const material = new THREE.ShaderMaterial({
          uniforms,
          vertexShader: SMOKE_VERTEX_SHADER,
          fragmentShader: SMOKE_FRAGMENT_SHADER,
          transparent: true,
          depthTest: true,
          depthWrite: false,
          side: THREE.FrontSide,
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        mesh.visible = false;
        scene.add(mesh);

        this.items.push({
          house,
          localOffset: new THREE.Vector3(offset[0], offset[1], offset[2]),
          mesh,
          material,
          active: false,
        });
      }
    }
  }

  update(animTime: number): void {
    for (const item of this.items) {
      const { layout, mesh: houseMesh } = item.house;
      if (animTime < layout.ShowTime || animTime >= layout.HideTime) {
        item.active = false;
        item.mesh.visible = false;
        continue;
      }

      item.active = true;
      this.tmpWorldPos.copy(item.localOffset).applyMatrix4(houseMesh.matrix);
      item.mesh.matrix.makeTranslation(
        this.tmpWorldPos.x,
        this.tmpWorldPos.y,
        this.tmpWorldPos.z
      );
      item.mesh.matrixWorld.copy(item.mesh.matrix);

      (item.material.uniforms as ChimneySmokeUniforms).uTime.value = animTime;
    }
  }
}
