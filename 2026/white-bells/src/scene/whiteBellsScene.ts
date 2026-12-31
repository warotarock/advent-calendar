import * as THREE from 'three';
import {
  applyCameraMatrixOverride,
  CameraState,
  clamp,
  evalIPOCurve,
  timeLerp,
  updateCameraState,
  type CameraPointerOffset,
} from '../animation/ipoEvaluator';
import { SoundController } from '../audio/soundController';
import {
  instantiateSkinnedObject,
  type LoadedModelAsset,
  type LoadedSceneAssets,
  type SkinnedInstance,
} from '../loaders/sceneLoader';
import {
  createFoggedSpecularMaterial,
  createPlainMaterial,
  createScreenTransitionMaterial,
  type FoggedSpecularSkinnedUniforms,
  type FoggedSpecularUniforms,
  type PlainMaterialUniforms,
  type ScreenTransitionUniforms,
} from '../materials/legacyMaterial';
import type {
  IPOBoneAnimation,
  ObjectAnimationData,
  ObjectLayoutData,
} from '../types/sceneData';
import {
  CHIMNEY_LOCAL_OFFSETS,
  ChimneySmokeSystem,
  type ChimneyHouseSource,
} from './chimneySmoke';
import { SnowPetalSystem } from './snowPetals';

const enum LayerID {
  BackGround = -1,
  Geometry = 0,
  ForeGround = 1,
  NearGround = 2,
  Screen = 3,
}

const LAYER_BASE_ORDER: Record<LayerID, number> = {
  [LayerID.BackGround]: 20000,
  [LayerID.Geometry]: 30000,
  [LayerID.ForeGround]: 40000,
  [LayerID.NearGround]: 50000,
  [LayerID.Screen]: 70000,
};

const SKY_RENDER_ORDER = 0;
const TRANSITION_RENDER_ORDER = 60000;
const BACK_OBJECT_CLIPPING_DISTANCE = 3000.0;
const BASE_FOV_DEG = 32.0;
const MIN_ASPECT_FOR_FOV = 1.0; // aspect=1.0 のとき水平画角 30° を確保
const MAX_FOV_DEG = 75.0;

function computeVerticalFov(aspect: number): number {
  if (aspect >= MIN_ASPECT_FOR_FOV) {
    return BASE_FOV_DEG;
  }
  const safeAspect = Math.max(aspect, 0.25);
  const halfFovRad = Math.atan(
    (Math.tan(THREE.MathUtils.degToRad(BASE_FOV_DEG * 0.5)) *
      MIN_ASPECT_FOR_FOV) /
      safeAspect
  );
  return Math.min(MAX_FOV_DEG, THREE.MathUtils.radToDeg(halfFovRad * 2));
}

const FOG_COLOR = new THREE.Vector4(0.759345, 0.762534, 0.841712, 1.0);
const FOG_DEPTH_NEAR = 5.0 * 0.01;
const FOG_DEPTH_FAR = 2000.0 * 0.01;

interface ProcedureStyle {
  shader: 'plain' | 'fogged' | 'skinned';
  layer: LayerID;
  dir: [number, number, number];
  amb: [number, number, number];
  specCol: [number, number, number];
  spec: number;
  culling: boolean;
  depthTest: boolean;
  depthWrite: boolean;
  depthOffset: number;
  sortZOffset: number;
  isStatic: boolean;
}

const DEFAULT_TREE_STYLE: ProcedureStyle = {
  shader: 'fogged',
  layer: LayerID.Geometry,
  dir: [0.2, 0.2, 0.2],
  amb: [0.87, 0.87, 0.88],
  specCol: [0.2, 0.2, 0.2],
  spec: 4.0,
  culling: true,
  depthTest: true,
  depthWrite: true,
  depthOffset: 0.0,
  sortZOffset: 0.0,
  isStatic: true,
};

const ROOF_SNOW_STYLE: ProcedureStyle = {
  shader: 'fogged',
  layer: LayerID.Geometry,
  dir: [0.2, 0.2, 0.2],
  amb: [0.95, 0.95, 0.95],
  specCol: [0.0, 0.0, 0.0],
  spec: 1.0,
  culling: true,
  depthTest: true,
  depthWrite: true,
  depthOffset: 0.0,
  sortZOffset: 0.0,
  isStatic: true,
};

const BALOON_STYLE: ProcedureStyle = {
  shader: 'fogged',
  layer: LayerID.Geometry,
  dir: [0.3, 0.3, 0.35],
  amb: [0.75, 0.75, 0.85],
  specCol: [0.3, 0.3, 0.35],
  spec: 2.0,
  culling: true,
  depthTest: true,
  depthWrite: true,
  depthOffset: 0.0,
  sortZOffset: 0.0,
  isStatic: false,
};

const TREE_DEC_BALLS_STYLE: ProcedureStyle = {
  shader: 'fogged',
  layer: LayerID.Geometry,
  dir: [0.6, 0.6, 0.9],
  amb: [0.75, 0.75, 0.75],
  specCol: [0.5, 0.5, 0.85],
  spec: 12.0,
  culling: true,
  depthTest: true,
  depthWrite: true,
  depthOffset: 0.0,
  sortZOffset: 0.0,
  isStatic: true,
};

const PROCEDURE_STYLES: Record<string, ProcedureStyle> = {
  Title: {
    shader: 'plain',
    layer: LayerID.Screen,
    dir: [0.0, 0.0, 0.0],
    amb: [1.0, 1.0, 1.0],
    specCol: [0.0, 0.0, 0.0],
    spec: 1.0,
    culling: false,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: false,
  },
  SnowGround: {
    shader: 'fogged',
    layer: LayerID.BackGround,
    dir: [0.31, 0.3, 0.33],
    amb: [0.67, 0.67, 0.63],
    specCol: [0.25, 0.23, 0.25],
    spec: 1.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 10000.0,
    isStatic: true,
  },
  CookieLand: {
    shader: 'fogged',
    layer: LayerID.BackGround,
    dir: [0.31, 0.3, 0.33],
    amb: [0.67, 0.67, 0.63],
    specCol: [0.25, 0.23, 0.25],
    spec: 1.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 10000.0,
    isStatic: true,
  },
  Shadow01: {
    shader: 'fogged',
    layer: LayerID.BackGround,
    dir: [0.0, 0.0, 0.0],
    amb: [1.0, 1.0, 1.0],
    specCol: [0.0, 0.0, 0.0],
    spec: 1.0,
    culling: true,
    depthTest: true,
    depthWrite: false,
    depthOffset: -0.1,
    sortZOffset: 1000.0,
    isStatic: true,
  },
  Tree: DEFAULT_TREE_STYLE,
  TreeBoard01: {
    shader: 'fogged',
    layer: LayerID.BackGround,
    dir: [0.0, 0.0, 0.0],
    amb: [0.9, 0.9, 0.9],
    specCol: [0.0, 0.0, 0.0],
    spec: 1.0,
    culling: false,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: true,
  },
  RoofSnow: ROOF_SNOW_STYLE,
  SnowPit: ROOF_SNOW_STYLE,
  House01: ROOF_SNOW_STYLE,
  TowerRoofSnow: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.4, 0.4, 0.4],
    amb: [0.95, 0.95, 0.98],
    specCol: [0.0, 0.0, 0.0],
    spec: 1.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: true,
  },
  TownHouse01: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.9, 0.9, 0.9],
    amb: [0.95, 0.95, 0.98],
    specCol: [0.0, 0.0, 0.0],
    spec: 1.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: true,
  },
  HouseDecos01: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.9, 0.9, 0.9],
    amb: [0.95, 0.95, 0.98],
    specCol: [0.5, 0.5, 0.85],
    spec: 12.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: true,
  },
  TreeDecs01: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.6, 0.6, 0.9],
    amb: [0.75, 0.75, 0.75],
    specCol: [0.7, 0.2, 0.2],
    spec: 7.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: true,
  },
  TreeDecs02: TREE_DEC_BALLS_STYLE,
  TreeDecs03: TREE_DEC_BALLS_STYLE,
  TreeDecsStar: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.6, 0.6, 0.9],
    amb: [0.85, 0.85, 0.85],
    specCol: [0.7, 0.7, 0.9],
    spec: 25.0,
    culling: false,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: true,
  },
  Present: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.6, 0.6, 0.9],
    amb: [0.75, 0.75, 0.75],
    specCol: [0.0, 0.0, 0.0],
    spec: 12.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: true,
  },
  MyPresent: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.6, 0.6, 0.9],
    amb: [0.75, 0.75, 0.75],
    specCol: [0.0, 0.0, 0.0],
    spec: 12.0,
    culling: true,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: false,
  },
  Baloon01: BALOON_STYLE,
  Baloon03: BALOON_STYLE,
  BaloonBasket: {
    shader: 'fogged',
    layer: LayerID.Geometry,
    dir: [0.2, 0.2, 0.2],
    amb: [0.75, 0.75, 0.85],
    specCol: [0.0, 0.0, 0.0],
    spec: 2.0,
    culling: false,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: false,
  },
  Boy: {
    shader: 'skinned',
    layer: LayerID.ForeGround,
    dir: [0.2, 0.2, 0.2],
    amb: [0.75, 0.75, 0.85],
    specCol: [0.0, 0.0, 0.0],
    spec: 2.0,
    culling: false,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: false,
  },
  Girl: {
    shader: 'skinned',
    layer: LayerID.ForeGround,
    dir: [0.2, 0.2, 0.2],
    amb: [0.75, 0.75, 0.85],
    specCol: [0.0, 0.0, 0.0],
    spec: 2.0,
    culling: false,
    depthTest: true,
    depthWrite: true,
    depthOffset: 0.0,
    sortZOffset: 0.0,
    isStatic: false,
  },
};

class ScreenTransitionController {
  private startTime = 0.0;
  private duration = 0.0;
  private readonly fromColor = new THREE.Vector4(0, 0, 0, 0);
  private readonly toColor = new THREE.Vector4(0, 0, 0, 0);
  readonly currentColor = new THREE.Vector4(0, 0, 0, 0);
  finished = true;

  setTransition(
    currentTime: number,
    duration: number,
    from: [number, number, number, number],
    to: [number, number, number, number]
  ): void {
    this.startTime = currentTime;
    this.duration = duration;
    this.fromColor.set(from[0], from[1], from[2], from[3]);
    this.toColor.set(to[0], to[1], to[2], to[3]);
    this.finished = false;
    this.update(currentTime);
  }

  update(currentTime: number): void {
    if (this.finished) return;
    let rate =
      this.duration > 0 ? (currentTime - this.startTime) / this.duration : 1.0;
    if (rate >= 1.0) {
      rate = 1.0;
      this.finished = true;
    } else if (rate < 0.0) {
      rate = 0.0;
    }
    this.currentColor.lerpVectors(this.fromColor, this.toColor, rate);
  }

  isVisible(): boolean {
    return !(this.currentColor.w === 0.0 && this.finished);
  }
}

interface SceneObjectInstance {
  layout: ObjectLayoutData;
  style: ProcedureStyle;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  objectAnim: ObjectAnimationData | null;
  boneAnim: IPOBoneAnimation | null;
  skinnedInstance?: SkinnedInstance;
  staticUpdated: boolean;
  sortZ: number;
  viewZ: number;
}

export class WhiteBellsScene {
  readonly threeScene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly cameraState = new CameraState();

  exited = false;

  private readonly instances: SceneObjectInstance[] = [];
  private readonly skyMesh: THREE.Mesh | null = null;
  private readonly snowSystem: SnowPetalSystem | null = null;
  private readonly chimneySmokeSystem: ChimneySmokeSystem;
  private readonly transitionMesh: THREE.Mesh;
  private readonly transitionMaterial: THREE.ShaderMaterial;
  private readonly screenTransition = new ScreenTransitionController();

  private sceneProgressCount = 0;
  private controllerInitialized = false;

  private readonly globalLightDir = new THREE.Vector3(-0.1, 0.05, 0.9);
  private readonly viewLightDir = new THREE.Vector3();

  private readonly tmpLoc = new THREE.Vector3();
  private readonly tmpRot = new THREE.Vector3();
  private readonly tmpScl = new THREE.Vector3();
  private readonly tmpViewPos = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpRotX = new THREE.Matrix4();
  private readonly tmpRotY = new THREE.Matrix4();
  private readonly tmpRotZ = new THREE.Matrix4();
  private readonly tmpScaleMat = new THREE.Matrix4();

  constructor(
    private readonly assets: LoadedSceneAssets,
    aspect: number,
    storybookShading = true
  ) {
    this.camera = new THREE.PerspectiveCamera(
      computeVerticalFov(aspect),
      aspect,
      1.0,
      200000.0
    );
    this.camera.matrixAutoUpdate = false;
    this.threeScene.background = new THREE.Color().setRGB(
      FOG_COLOR.x,
      FOG_COLOR.y,
      FOG_COLOR.z,
      THREE.LinearSRGBColorSpace
    );

    // 背景スカイスフィア
    const skyModel = assets.models['scene01_SkySphere01'];
    if (skyModel?.geometry) {
      const skyTex = assets.textures[skyModel.imageName];
      const skyMat = createPlainMaterial({
        texture: skyTex,
        culling: true,
        depthTest: false,
        depthWrite: false,
      });
      this.skyMesh = new THREE.Mesh(skyModel.geometry, skyMat);
      this.skyMesh.matrixAutoUpdate = false;
      this.skyMesh.frustumCulled = false;
      this.skyMesh.renderOrder = SKY_RENDER_ORDER;
      this.threeScene.add(this.skyMesh);
    }

    // 降る雪 300個
    const snowModel = assets.models['scene01_SnowPetal'];
    if (snowModel?.geometry) {
      const snowTex = assets.textures[snowModel.imageName];
      this.snowSystem = new SnowPetalSystem(
        this.threeScene,
        snowModel.geometry,
        snowTex,
        FOG_COLOR,
        FOG_DEPTH_NEAR,
        FOG_DEPTH_FAR,
        300
      );
    }

    // 全オブジェクトの事前インスタンス化 (ShowTime/HideTime で表示切替)
    for (const layout of assets.sceneData.objects.objectList) {
      if (layout.ProcedureName === 'SceneController') {
        continue;
      }

      const modelAsset: LoadedModelAsset | undefined =
        assets.models[layout.ModelName];
      if (!modelAsset) continue;

      const style = PROCEDURE_STYLES[layout.ProcedureName] ?? DEFAULT_TREE_STYLE;
      const texture = assets.textures[modelAsset.imageName];

      let material: THREE.ShaderMaterial;
      let mesh: THREE.Mesh;
      let skinnedInstance: SkinnedInstance | undefined;

      if (style.shader === 'plain') {
        material = createPlainMaterial({
          texture,
          culling: style.culling,
          depthTest: style.depthTest,
          depthWrite: style.depthWrite,
          depthOffset: style.depthOffset,
        });
        mesh = new THREE.Mesh(modelAsset.geometry!, material);
      } else if (
        style.shader === 'skinned' &&
        modelAsset.skinnedTemplate !== undefined
      ) {
        material = createFoggedSpecularMaterial({
          texture,
          ambientLightColor: new THREE.Vector3(...style.amb),
          directionalLightColor: new THREE.Vector3(...style.dir),
          specular: style.spec,
          specularColor: new THREE.Vector3(...style.specCol),
          fogColor: FOG_COLOR,
          fogDepthNear: FOG_DEPTH_NEAR,
          fogDepthFar: FOG_DEPTH_FAR,
          culling: style.culling,
          depthTest: style.depthTest,
          depthWrite: style.depthWrite,
          depthOffset: style.depthOffset,
          skinned: true,
          maxBones: 16,
          storybookShading,
        });
        skinnedInstance = instantiateSkinnedObject(
          modelAsset.skinnedTemplate,
          material
        );
        mesh = skinnedInstance.mesh;
      } else {
        material = createFoggedSpecularMaterial({
          texture,
          ambientLightColor: new THREE.Vector3(...style.amb),
          directionalLightColor: new THREE.Vector3(...style.dir),
          specular: style.spec,
          specularColor: new THREE.Vector3(...style.specCol),
          fogColor: FOG_COLOR,
          fogDepthNear: FOG_DEPTH_NEAR,
          fogDepthFar: FOG_DEPTH_FAR,
          culling: style.culling,
          depthTest: style.depthTest,
          depthWrite: style.depthWrite,
          depthOffset: style.depthOffset,
          skinned: false,
          storybookShading,
        });
        mesh = new THREE.Mesh(modelAsset.geometry!, material);
      }

      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.visible = false;

      // Title の初期位置調整（旧 Title.OnCreateExt に合わせる）
      if (layout.ProcedureName === 'Title') {
        layout.Location[0] = 20.0;
        layout.Location[1] = 0.0;
        layout.Location[2] = 0.0;
      }

      const objectAnim =
        layout.Animation?.ObjectAnimationName != null
          ? assets.sceneData.ipos[layout.Animation.ObjectAnimationName] ?? null
          : null;
      const boneAnim =
        layout.Animation?.BoneAnimationName != null
          ? assets.sceneData.bone_animations[
              layout.Animation.BoneAnimationName
            ] ?? null
          : null;

      this.threeScene.add(mesh);
      this.instances.push({
        layout,
        style,
        mesh,
        material,
        objectAnim,
        boneAnim,
        skinnedInstance,
        staticUpdated: false,
        sortZ: 0,
        viewZ: 0,
      });
    }

    // 煙突から立ち上る煙（対象モデル全14軒・18本）
    const houseSources: ChimneyHouseSource[] = [];
    for (const inst of this.instances) {
      if (inst.layout.ModelName in CHIMNEY_LOCAL_OFFSETS) {
        houseSources.push({ layout: inst.layout, mesh: inst.mesh });
      }
    }
    this.chimneySmokeSystem = new ChimneySmokeSystem(
      this.threeScene,
      houseSources,
      FOG_COLOR,
      FOG_DEPTH_NEAR,
      FOG_DEPTH_FAR
    );

    // スクリーントランジション（暗転フェード用クワッド）
    this.transitionMaterial = createScreenTransitionMaterial();
    this.transitionMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      this.transitionMaterial
    );
    this.transitionMesh.frustumCulled = false;
    this.transitionMesh.renderOrder = TRANSITION_RENDER_ORDER;
    this.transitionMesh.visible = false;
    this.threeScene.add(this.transitionMesh);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.fov = computeVerticalFov(aspect);
    this.camera.updateProjectionMatrix();
  }

  update(
    animTime: number,
    dtFrames: number,
    soundController: SoundController,
    pointerOffset?: CameraPointerOffset,
    flightCameraMatrix?: THREE.Matrix4
  ): void {
    this.updateSceneController(animTime, soundController);

    // カメラ更新
    const camData = this.assets.sceneData.cameras['Cam01'];
    updateCameraState(camData, animTime, this.cameraState, pointerOffset);
    const isFlightMode = flightCameraMatrix !== undefined;
    if (flightCameraMatrix) {
      applyCameraMatrixOverride(this.cameraState, flightCameraMatrix);
    }
    this.camera.matrix.copy(this.cameraState.cameraViewWorldMatrix);
    this.camera.matrixWorld.copy(this.cameraState.cameraViewWorldMatrix);
    this.camera.matrixWorldInverse.copy(
      this.cameraState.cameraViewInvWorldMatrix
    );

    // ビュー空間ライトベクトル更新
    this.viewLightDir
      .copy(this.globalLightDir)
      .applyMatrix4(this.cameraState.cameraViewRotationInvMatrix)
      .normalize();

    // 背景スカイスフィア更新
    if (this.skyMesh) {
      this.skyMesh.matrix.makeTranslation(
        this.cameraState.cameraViewMatrix.elements[12],
        this.cameraState.cameraViewMatrix.elements[13],
        0.0
      );
      this.tmpRotZ.makeRotationZ(animTime * 0.001);
      this.skyMesh.matrix.multiply(this.tmpRotZ);
      this.skyMesh.matrixWorld.copy(this.skyMesh.matrix);
    }

    // 降雪更新
    if (this.snowSystem) {
      this.snowSystem.update(dtFrames, this.cameraState);
    }

    // レイヤー別ソートリスト構築
    const layerBuckets: Record<
      LayerID,
      Array<{
        mesh: THREE.Mesh;
        sortKey: number;
      }>
    > = {
      [LayerID.BackGround]: [],
      [LayerID.Geometry]: [],
      [LayerID.ForeGround]: [],
      [LayerID.NearGround]: [],
      [LayerID.Screen]: [],
    };

    for (const inst of this.instances) {
      const { layout, style, mesh } = inst;

      if (layout.ProcedureName === 'CookieLand' && !isFlightMode) {
        mesh.visible = false;
        continue;
      }

      if (animTime < layout.ShowTime || animTime >= layout.HideTime) {
        mesh.visible = false;
        continue;
      }

      const objAnimTime = layout.Animation
        ? animTime - layout.Animation.AnimationStartTime
        : animTime - layout.ShowTime;

      // 行列の計算
      if (!style.isStatic || !inst.staticUpdated) {
        this.updateInstanceMatrix(inst, objAnimTime);
        inst.staticUpdated = true;
      }

      // ボーンアニメーション計算
      if (inst.skinnedInstance && inst.boneAnim) {
        const uniforms = inst.material
          .uniforms as FoggedSpecularSkinnedUniforms;
        inst.skinnedInstance.updatePose(
          inst.boneAnim,
          objAnimTime,
          uniforms.uBoneMatrices.value
        );
      }

      // ライト方向更新
      if (style.shader !== 'plain') {
        const uniforms = inst.material.uniforms as FoggedSpecularUniforms;
        uniforms.uDirectionalLightVector.value.copy(this.viewLightDir);
      }

      // Title 固有の表示/フェード制御
      if (layout.ProcedureName === 'Title') {
        const uniforms = inst.material.uniforms as PlainMaterialUniforms;
        uniforms.uObjectColor.value.set(0.0, 0.0, 0.0, 0.0);
        let infA = 0.0;
        let titleVisible = true;

        if (animTime < 50.0) {
          infA = timeLerp(0.0, 1.0, 50.0, 0.0, animTime);
        } else if (animTime < 240.0) {
          infA = timeLerp(120.0, 0.0, 240.0, 1.0, animTime);
        } else if (animTime < 2219.0) {
          titleVisible = false;
        } else {
          infA = timeLerp(2219.0, 1.0, 2319.0, 0.0, animTime);
        }

        uniforms.uObjectColorInfluence.value.set(0.0, 0.0, 0.0, infA);
        if (!titleVisible) {
          mesh.visible = false;
          continue;
        }
      }

      // カメラ空間でのZ位置計算・クリッピング
      this.tmpViewPos
        .set(
          mesh.matrix.elements[12],
          mesh.matrix.elements[13],
          mesh.matrix.elements[14]
        )
        .applyMatrix4(this.cameraState.cameraViewInvMatrix);

      inst.viewZ = -this.tmpViewPos.z;
      if (
        layout.ProcedureName !== 'Title' &&
        inst.viewZ < -BACK_OBJECT_CLIPPING_DISTANCE
      ) {
        mesh.visible = false;
        continue;
      }

      inst.sortZ = this.tmpViewPos.length();
      mesh.visible = true;
      layerBuckets[style.layer].push({
        mesh,
        sortKey: inst.sortZ + style.sortZOffset,
      });
    }

    // 煙突の煙更新と Geometry レイヤーへのソート登録
    this.chimneySmokeSystem.update(animTime);
    for (const smoke of this.chimneySmokeSystem.items) {
      if (!smoke.active) continue;
      this.tmpViewPos
        .set(
          smoke.mesh.matrix.elements[12],
          smoke.mesh.matrix.elements[13],
          smoke.mesh.matrix.elements[14]
        )
        .applyMatrix4(this.cameraState.cameraViewInvMatrix);

      const viewZ = -this.tmpViewPos.z;
      if (viewZ < -BACK_OBJECT_CLIPPING_DISTANCE) {
        smoke.mesh.visible = false;
        continue;
      }
      smoke.mesh.visible = true;
      layerBuckets[LayerID.Geometry].push({
        mesh: smoke.mesh,
        sortKey: this.tmpViewPos.length(),
      });
    }

    // 降雪 InstancedMesh を NearGround に登録（1ドローコール）
    if (this.snowSystem) {
      layerBuckets[LayerID.NearGround].push({
        mesh: this.snowSystem.mesh,
        sortKey: 0,
      });
    }

    // 各レイヤー内で奥から手前へソートして renderOrder を付与
    for (const layerKey of [
      LayerID.BackGround,
      LayerID.Geometry,
      LayerID.ForeGround,
      LayerID.NearGround,
      LayerID.Screen,
    ]) {
      const bucket = layerBuckets[layerKey];
      bucket.sort((a, b) => b.sortKey - a.sortKey);
      const baseOrder = LAYER_BASE_ORDER[layerKey];
      for (let i = 0; i < bucket.length; i++) {
        bucket[i].mesh.renderOrder = baseOrder + i;
      }
    }

    // スクリーントランジション更新
    this.screenTransition.update(animTime);
    if (this.screenTransition.isVisible()) {
      this.transitionMesh.visible = true;
      const uniforms = this.transitionMaterial
        .uniforms as ScreenTransitionUniforms;
      uniforms.uTransitionColor.value.copy(this.screenTransition.currentColor);
    } else {
      this.transitionMesh.visible = false;
    }

    // Run() の最後にグローバルライト方向を更新（初回フレーム後 -0.2, 0.05, 0.9）
    this.globalLightDir.set(-0.2, 0.05, 0.9);
  }

  private updateSceneController(
    animTime: number,
    soundController: SoundController
  ): void {
    if (!this.controllerInitialized) {
      this.controllerInitialized = true;
      if (animTime <= 120.0) {
        this.screenTransition.setTransition(
          animTime,
          1.0,
          [0.0, 0.0, 0.0, 1.0],
          [0.0, 0.0, 0.0, 1.0]
        );
      }
    }

    // 最初に画面が明るくなっていく
    if (
      this.sceneProgressCount === 0 &&
      animTime >= 50.0 &&
      animTime <= 100.0
    ) {
      this.screenTransition.setTransition(
        animTime,
        120.0,
        [0.0, 0.0, 0.0, 1.0],
        [0.0, 0.0, 0.0, 0.0]
      );
      this.sceneProgressCount = 10;
    }

    // 最後に暗くなる
    if (this.sceneProgressCount <= 10 && animTime >= 2219.0) {
      this.screenTransition.setTransition(
        animTime,
        120.0,
        [0.0, 0.0, 0.0, 0.0],
        [0.0, 0.0, 0.0, 0.8]
      );
      this.sceneProgressCount = 20;
    }

    // BGMのフェードアウト
    const bgmFadeOutTime = 400.0;
    if (this.sceneProgressCount <= 20 && animTime >= 2222.0) {
      soundController.startFadeOut(animTime, bgmFadeOutTime, 1.0, 0.0);
      this.sceneProgressCount = 30;
    }

    // 終了前の完全暗転
    if (
      this.sceneProgressCount <= 30 &&
      animTime >= 2222.0 + bgmFadeOutTime - 20.0
    ) {
      this.screenTransition.setTransition(
        animTime,
        20.0,
        [0.0, 0.0, 0.0, 0.8],
        [0.0, 0.0, 0.0, 1.0]
      );
      this.sceneProgressCount = 31;
    }

    if (this.sceneProgressCount <= 31 && animTime >= 2222.0 + bgmFadeOutTime) {
      this.exited = true;
      this.sceneProgressCount = 40;
    }

    soundController.update(animTime);
  }

  private updateInstanceMatrix(
    inst: SceneObjectInstance,
    objAnimTime: number
  ): void {
    const { layout, objectAnim, mesh } = inst;

    if (objectAnim) {
      const dLoc = layout.dLocation;
      const dRot = layout.dRotation;

      this.tmpLoc.set(
        (objectAnim.PositionX
          ? evalIPOCurve(objectAnim.PositionX, objAnimTime)
          : layout.Location[0]) + (dLoc ? dLoc[0] : 0),
        (objectAnim.PositionY
          ? evalIPOCurve(objectAnim.PositionY, objAnimTime)
          : layout.Location[1]) + (dLoc ? dLoc[1] : 0),
        (objectAnim.PositionZ
          ? evalIPOCurve(objectAnim.PositionZ, objAnimTime)
          : layout.Location[2]) + (dLoc ? dLoc[2] : 0)
      );

      this.tmpRot.set(
        (objectAnim.RotationX
          ? evalIPOCurve(objectAnim.RotationX, objAnimTime)
          : layout.YawPitchRoll[0]) + (dRot ? dRot[0] : 0),
        (objectAnim.RotationY
          ? evalIPOCurve(objectAnim.RotationY, objAnimTime)
          : layout.YawPitchRoll[1]) + (dRot ? dRot[1] : 0),
        (objectAnim.RotationZ
          ? evalIPOCurve(objectAnim.RotationZ, objAnimTime)
          : layout.YawPitchRoll[2]) + (dRot ? dRot[2] : 0)
      );

      this.tmpScl.set(
        objectAnim.ScaleX
          ? evalIPOCurve(objectAnim.ScaleX, objAnimTime)
          : layout.Scaling[0],
        objectAnim.ScaleY
          ? evalIPOCurve(objectAnim.ScaleY, objAnimTime)
          : layout.Scaling[1],
        objectAnim.ScaleZ
          ? evalIPOCurve(objectAnim.ScaleZ, objAnimTime)
          : layout.Scaling[2]
      );

      if (layout.IsCameraLocal) {
        this.tmpMat.makeTranslation(
          this.tmpLoc.x,
          this.tmpLoc.y,
          this.tmpLoc.z
        );
        mesh.matrix.multiplyMatrices(
          this.cameraState.cameraViewMatrix,
          this.tmpMat
        );
      } else {
        mesh.matrix.makeTranslation(
          this.tmpLoc.x,
          this.tmpLoc.y,
          this.tmpLoc.z
        );
      }

      this.tmpRotZ.makeRotationZ(this.tmpRot.z);
      this.tmpRotY.makeRotationY(this.tmpRot.y);
      this.tmpRotX.makeRotationX(this.tmpRot.x);
      this.tmpScaleMat.makeScale(this.tmpScl.x, this.tmpScl.y, this.tmpScl.z);

      mesh.matrix
        .multiply(this.tmpRotZ)
        .multiply(this.tmpRotY)
        .multiply(this.tmpRotX)
        .multiply(this.tmpScaleMat);
    } else {
      if (layout.IsCameraLocal) {
        this.tmpMat.makeTranslation(
          layout.Location[0],
          layout.Location[1],
          layout.Location[2]
        );
        mesh.matrix.multiplyMatrices(this.cameraState.cameraMatrix, this.tmpMat);
      } else {
        mesh.matrix.makeTranslation(
          layout.Location[0],
          layout.Location[1],
          layout.Location[2]
        );
      }

      // 静的オブジェクトおよび Title は YawPitchRoll[0], [1], [2] を Z, Y, X 順に適用
      this.tmpRotZ.makeRotationZ(layout.YawPitchRoll[0]);
      this.tmpRotY.makeRotationY(layout.YawPitchRoll[1]);
      this.tmpRotX.makeRotationX(layout.YawPitchRoll[2]);
      this.tmpScaleMat.makeScale(
        layout.Scaling[0],
        layout.Scaling[1],
        layout.Scaling[2]
      );

      mesh.matrix
        .multiply(this.tmpRotZ)
        .multiply(this.tmpRotY)
        .multiply(this.tmpRotX)
        .multiply(this.tmpScaleMat);
    }

    mesh.matrixWorld.copy(mesh.matrix);
  }
}

export { clamp };
