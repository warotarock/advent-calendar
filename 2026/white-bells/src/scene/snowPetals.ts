import * as THREE from 'three';
import {
  CameraState,
  LCGsRandomize,
  timeLerp,
} from '../animation/ipoEvaluator';

const LIFE_TIME_MAX = 270.0;
const FADE_TIME_MAX = 15.0;
const FADE_OUT_TIME_MAX = 15.0;
const CAMERA_MOVE_PARALLAX = 0.35;

interface SnowParticleState {
  location: THREE.Vector3;
  lifeTime: number;
  fadeTime: number;
  fadeOut: boolean;
  fadeOutTime: number;
}

const SNOW_VERTEX_SHADER = /* glsl */ `
  attribute float aInstanceAlphaInfluence;

  varying vec2 vUv;
  varying float vDepthForFog;
  varying float vAlphaInfluence;

  void main(void) {
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    vDepthForFog = length(gl_Position) * 0.01;
    vUv = uv;
    vAlphaInfluence = aInstanceAlphaInfluence;
  }
`;

const SNOW_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform sampler2D uSampler;
  uniform vec4 uFogColor;
  uniform float uFogDepthNear;
  uniform float uFogDepthFar;

  varying vec2 vUv;
  varying float vDepthForFog;
  varying float vAlphaInfluence;

  void main(void) {
    vec4 texColor = texture2D(uSampler, vUv);
    vec4 color = vec4(texColor.rgb, texColor.a * (1.0 - vAlphaInfluence));

    float fogInfluence = clamp(
      (vDepthForFog - uFogDepthNear) / (uFogDepthFar - uFogDepthNear) - pow(length(color.rgb), 2.0) * 0.2,
      0.0,
      1.0
    );
    vec4 tempFogColor = vec4(uFogColor.rgb, color.a);
    gl_FragColor = tempFogColor * fogInfluence + color * (1.0 - fogInfluence);
  }
`;

export class SnowPetalSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly particles: SnowParticleState[] = [];
  private readonly alphaArray: Float32Array;
  private readonly alphaAttr: THREE.InstancedBufferAttribute;
  private readonly rng = new LCGsRandomize(0);
  private initialized = false;
  private readonly prevCamPos = new THREE.Vector3();
  private readonly prevCamForward = new THREE.Vector3();

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpCamForward = new THREE.Vector3();
  private readonly tmpCamDelta = new THREE.Vector3();
  private readonly tmpTrans = new THREE.Matrix4();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpRotY = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  private readonly tmpScale = new THREE.Matrix4().makeScale(0.3, 0.3, 0.3);

  constructor(
    scene: THREE.Scene,
    geometry: THREE.BufferGeometry,
    texture: THREE.Texture,
    fogColor: THREE.Vector4,
    fogDepthNear: number,
    fogDepthFar: number,
    count = 100
  ) {
    const instancedGeo = geometry.clone();
    this.alphaArray = new Float32Array(count);
    this.alphaAttr = new THREE.InstancedBufferAttribute(this.alphaArray, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    instancedGeo.setAttribute('aInstanceAlphaInfluence', this.alphaAttr);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uSampler: { value: texture },
        uFogColor: { value: fogColor.clone() },
        uFogDepthNear: { value: fogDepthNear },
        uFogDepthFar: { value: fogDepthFar },
      },
      vertexShader: SNOW_VERTEX_SHADER,
      fragmentShader: SNOW_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(instancedGeo, material, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrix.identity();
    this.mesh.matrixWorld.identity();
    this.mesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      this.particles.push({
        location: new THREE.Vector3(),
        lifeTime: 0.0,
        fadeTime: 0.0,
        fadeOut: false,
        fadeOutTime: 0.0,
      });
    }

    scene.add(this.mesh);
  }

  private resetParticle(
    p: SnowParticleState,
    allRange: boolean,
    cameraState: CameraState
  ): void {
    p.lifeTime = allRange
      ? (0.2 + 0.8 * this.rng.random()) * LIFE_TIME_MAX
      : LIFE_TIME_MAX;
    p.fadeTime = allRange ? FADE_TIME_MAX : 0.0;
    p.fadeOut = false;
    p.fadeOutTime = 0.0;

    const distance = 15.0 + this.rng.random() * 120.0;
    const isFront = this.rng.random() < 0.85;

    const z = distance * (isFront ? 1 : -1);
    const x =
      this.rng.random() * (distance + 10.0) - (distance + 10.0) / 2;
    const y = allRange
      ? this.rng.random() * (distance / 2 + 20.0) - (distance / 2 + 20.0) / 2
      : this.rng.random() * (distance / 2 + 20.0) - 15.0;

    this.tmpVec.set(z, x, y);
    this.tmpVec.applyMatrix4(cameraState.cameraMatrix);
    this.tmpVec.applyMatrix4(cameraState.cameraTranslationInvMatrix);
    p.location.copy(this.tmpVec);
  }

  update(dtFrames: number, cameraState: CameraState): void {
    const tm = cameraState.cameraTranslationMatrix.elements;
    const rm = cameraState.cameraViewRotationMatrix.elements;
    this.tmpCamPos.set(tm[12], tm[13], tm[14]);
    this.tmpCamForward.set(-rm[8], -rm[9], -rm[10]).normalize();

    const isCutJump =
      this.initialized &&
      (this.tmpCamPos.distanceTo(this.prevCamPos) >= 15.0 ||
        this.tmpCamForward.dot(this.prevCamForward) < 0.85);

    if (!this.initialized || isCutJump) {
      for (const p of this.particles) {
        this.resetParticle(p, true, cameraState);
      }
      this.initialized = true;
      this.tmpCamDelta.set(0, 0, 0);
    } else {
      this.tmpCamDelta.subVectors(this.tmpCamPos, this.prevCamPos);
    }

    this.prevCamPos.copy(this.tmpCamPos);
    this.prevCamForward.copy(this.tmpCamForward);

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!isCutJump) {
        p.location.addScaledVector(this.tmpCamDelta, -CAMERA_MOVE_PARALLAX);
      }
      p.lifeTime -= dtFrames;
      if (p.lifeTime <= 0 || p.location.z < -30.0) {
        p.fadeOut = true;
      }

      p.fadeTime = Math.min(FADE_TIME_MAX, p.fadeTime + dtFrames);
      if (p.fadeOut) {
        p.fadeOutTime = Math.min(FADE_OUT_TIME_MAX, p.fadeOutTime + dtFrames);
      }

      if (p.fadeOut && p.fadeOutTime >= FADE_OUT_TIME_MAX) {
        this.resetParticle(p, false, cameraState);
      }

      const localTime = 1.0 - p.lifeTime / LIFE_TIME_MAX;
      p.location.x += Math.cos(localTime * 5.0) * 0.03 * dtFrames;
      p.location.y += Math.sin(localTime * 5.0) * 0.03 * dtFrames;
      p.location.z -= 0.1 * dtFrames;

      const fadeInVis = timeLerp(0.0, 0.0, FADE_TIME_MAX, 1.0, p.fadeTime);
      const fadeOutVis = timeLerp(
        0.0,
        1.0,
        FADE_OUT_TIME_MAX,
        0.0,
        p.fadeOutTime
      );
      this.alphaArray[i] = 1.0 - fadeInVis * fadeOutVis;

      this.tmpTrans.makeTranslation(p.location.x, p.location.y, p.location.z);
      this.tmpMat
        .copy(cameraState.cameraTranslationMatrix)
        .multiply(this.tmpTrans)
        .multiply(cameraState.cameraViewRotationMatrix)
        .multiply(this.tmpRotY)
        .multiply(this.tmpScale);
      this.mesh.setMatrixAt(i, this.tmpMat);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }
}
