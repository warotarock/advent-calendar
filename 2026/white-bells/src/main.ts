import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SoundController } from './audio/soundController';
import { CameraPointerController } from './input/cameraPointerController';
import { FlightCameraController } from './input/flightCameraController';
import { loadSceneAssets } from './loaders/sceneLoader';
import {
  createWatercolorPass,
  type WatercolorPassUniforms,
} from './postprocessing/watercolorPass';
import { WhiteBellsScene } from './scene/whiteBellsScene';

const TARGET_FPS = 30;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const ANIMATION_FPS = 24;
const DEFAULT_MAX_DPR = 1.5;
const PAPER_ROT_PAN_FACTOR = 1.0;
const PAPER_TRANS_PAN_FACTOR = 1.0;
const PAPER_REF_DIST_RATIO = 0.75;
const PAPER_MIN_REF_DIST = 40.0;
const CUT_JUMP_DIST_THRESHOLD = 15.0;
const CUT_JUMP_UV_THRESHOLD = 0.15;
const FINAL_CUT_START_TIME = 2008.0;
const FINAL_CUT_PAPER_ZOOM_SPEED = 0.0012;
const FINAL_CUT_PAPER_DRIFT_Y = 0.00045;

const INTRO_HTML =
  '-*-*-*-*-*-*-*-*-*-*-*-*-<br><br>' +
  '雪の日の朝<br>' +
  '小さな兄妹は手をつないで町へ向かいます<br><br>' +
  'クリスマスにみんなで交換するプレゼントを<br>' +
  'モミの木の下に届けたとき、教会の鐘がなり...<br><br>' +
  '-*-*-*-*-*-*-*-*-*-*-*-*-<br><br>' +
  '<p>タップすると開始します<br>※音楽がなります</p>';

function getTimeOffsetFromQuery(): number {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('time');
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isWatercolorEnabledFromQuery(): boolean {
  const params = new URLSearchParams(window.location.search);
  const wc = params.get('watercolor');
  const eff = params.get('effect');
  return wc !== '0' && eff !== 'off';
}

function getPixelRatioFromQuery(): number {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('dpr');
  if (raw === 'native' || raw === 'full') {
    return window.devicePixelRatio;
  }
  if (raw !== null) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(parsed, 4.0);
    }
  }
  return Math.min(window.devicePixelRatio, DEFAULT_MAX_DPR);
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('MainCanvas') as HTMLCanvasElement;
  const messageDiv = document.getElementById('loading-message');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(
    new THREE.Color().setRGB(
      0.759345,
      0.762534,
      0.841712,
      THREE.LinearSRGBColorSpace
    ),
    1.0
  );
  renderer.sortObjects = true;
  const pixelRatio = getPixelRatioFromQuery();
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const timeOffset = getTimeOffsetFromQuery();
  const soundController = new SoundController('.');

  const [assets] = await Promise.all([
    loadSceneAssets('.'),
    soundController.load(),
  ]);

  const watercolorEnabled = isWatercolorEnabledFromQuery();

  const demoScene = new WhiteBellsScene(
    assets,
    window.innerWidth / Math.max(window.innerHeight, 1),
    watercolorEnabled
  );
  const cameraPointerController = new CameraPointerController(canvas);
  const flightCameraController = new FlightCameraController(canvas);
  const rtWidth = Math.max(1, Math.floor(window.innerWidth * pixelRatio));
  const rtHeight = Math.max(1, Math.floor(window.innerHeight * pixelRatio));

  const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  renderTarget.texture.colorSpace = THREE.NoColorSpace;

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);

  const renderPass = new RenderPass(demoScene.threeScene, demoScene.camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(rtWidth, rtHeight),
    0.30,
    0.75,
    0.82
  );
  (
    bloomPass.highPassUniforms as Record<string, THREE.IUniform<number>>
  )['smoothWidth'].value = 0.15;
  for (const tint of bloomPass.bloomTintColors) {
    tint.set(1.0, 0.985, 0.955);
  }
  bloomPass.enabled = watercolorEnabled;
  composer.addPass(bloomPass);

  const watercolorPass = createWatercolorPass(rtWidth, rtHeight);
  watercolorPass.enabled = watercolorEnabled;
  composer.addPass(watercolorPass);

  window.addEventListener('resize', () => {
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, 1);
    const pr = getPixelRatioFromQuery();
    renderer.setPixelRatio(pr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pr);
    composer.setSize(width, height);
    (watercolorPass.uniforms as WatercolorPassUniforms).uResolution.value.set(
      Math.max(1, Math.floor(width * pr)),
      Math.max(1, Math.floor(height * pr))
    );
    demoScene.resize(width / height);
  });

  // イントロ表示前に初回フレームを描画してシェーダーコンパイルを完了させておく
  // （クリック開始直後のコンパイル待ちでタイトルフェードインがスキップされるのを防ぐ）
  if (timeOffset === 0) {
    demoScene.update(0, 0, soundController);
    if (watercolorEnabled) {
      composer.render();
    } else {
      renderer.render(demoScene.threeScene, demoScene.camera);
    }
  }

  if (messageDiv) {
    messageDiv.innerHTML = INTRO_HTML;
  }

  let started = false;
  let demoStartTimeMs = 0;
  let lastRenderTimeMs = 0;
  let prevAnimTime = timeOffset;
  let firstDemoFrame = true;

  let hasPrevCamera = false;
  const prevForward = new THREE.Vector3();
  const prevEye = new THREE.Vector3();
  const currentForward = new THREE.Vector3();
  const relForward = new THREE.Vector3();
  const deltaEye = new THREE.Vector3();
  const paperOffset = new THREE.Vector2(0, 0);
  let paperScale = 1.0;

  const startDemo = () => {
    if (started) {
      soundController.resumeIfNeeded();
      return;
    }
    started = true;
    cameraPointerController.setEnabled(true);
    flightCameraController.setEnabled(true);
    if (messageDiv) {
      messageDiv.innerHTML = '';
    }
    const seekSec = timeOffset > 0 ? timeOffset / ANIMATION_FPS : 0;
    soundController.play(seekSec);
    demoStartTimeMs = performance.now();
    lastRenderTimeMs = demoStartTimeMs - FRAME_INTERVAL_MS;
  };

  // Android Chrome 等では touchstart がユーザージェスチャーとみなされず音声再生がブロックされるため click を使用
  window.addEventListener('click', startDemo);
  window.addEventListener('touchend', () => {
    if (started) {
      soundController.resumeIfNeeded();
    }
  });

  const tick = (now: number) => {
    if (demoScene.exited) {
      return;
    }

    requestAnimationFrame(tick);

    if (!started) {
      return;
    }

    const elapsed = now - lastRenderTimeMs;
    if (elapsed < FRAME_INTERVAL_MS) {
      return;
    }
    lastRenderTimeMs = now - (elapsed % FRAME_INTERVAL_MS);

    let animTime: number;
    let dtFrames: number;
    let justRenderedFirstFrame = false;

    if (firstDemoFrame) {
      firstDemoFrame = false;
      justRenderedFirstFrame = true;
      animTime = timeOffset;
      dtFrames = 0;
      prevAnimTime = animTime;
    } else {
      animTime =
        1.0 +
        timeOffset +
        ((now - demoStartTimeMs) * ANIMATION_FPS) / 1000.0;
      dtFrames = animTime - prevAnimTime;
      prevAnimTime = animTime;
    }

    const flightMatrix = flightCameraController.update(
      demoScene.cameraState.cameraViewWorldMatrix
    );
    const isFlightActive = flightMatrix !== undefined;
    cameraPointerController.setEnabled(!isFlightActive);

    const pointerOffset = isFlightActive
      ? undefined
      : cameraPointerController.update(dtFrames);
    demoScene.update(
      animTime,
      dtFrames,
      soundController,
      pointerOffset,
      flightMatrix
    );

    // カメラの回転および並進（クレーン上下・トラック左右）に応じて紙目・ゆらぎを追従させる
    const m = demoScene.cameraState.cameraViewWorldMatrix.elements;
    currentForward.set(-m[8], -m[9], -m[10]).normalize();
    const currEye = demoScene.cameraState.eyeLocation;
    const currLookAt = demoScene.cameraState.lookAtLocation;

    if (hasPrevCamera) {
      deltaEye.subVectors(currEye, prevEye);
      const moveDist = deltaEye.length();

      relForward
        .copy(prevForward)
        .applyMatrix4(demoScene.cameraState.cameraViewRotationInvMatrix);

      // カット切り替え（カメラ位置や向きの瞬間ジャンプ）ではオフセットを動かさない
      if (moveDist < CUT_JUMP_DIST_THRESHOLD && relForward.z < -0.5) {
        const tanHalfFovY = Math.tan((demoScene.camera.fov * Math.PI) / 360);
        const aspect = demoScene.camera.aspect;
        const halfSpanY = 2 * tanHalfFovY;
        const halfSpanX = halfSpanY * aspect;

        // 1. カメラ回転（チルト・パン）による画面UV移動量
        const duRot = relForward.x / -relForward.z / halfSpanX;
        const dvRot = relForward.y / -relForward.z / halfSpanY;

        // 2. カメラ並進（クレーン上下・トラック左右）による画面UV移動量（前後ドリーは除外）
        deltaEye.applyMatrix4(demoScene.cameraState.cameraViewRotationInvMatrix);
        const lookAtDist = currEye.distanceTo(currLookAt);
        const refDist = Math.max(
          PAPER_MIN_REF_DIST,
          lookAtDist * PAPER_REF_DIST_RATIO
        );
        const duTrans = -deltaEye.x / (refDist * halfSpanX);
        const dvTrans = -deltaEye.y / (refDist * halfSpanY);

        const du =
          duRot * PAPER_ROT_PAN_FACTOR + duTrans * PAPER_TRANS_PAN_FACTOR;
        const dv =
          dvRot * PAPER_ROT_PAN_FACTOR + dvTrans * PAPER_TRANS_PAN_FACTOR;

        if (Math.hypot(du, dv) < CUT_JUMP_UV_THRESHOLD) {
          paperOffset.x -= du;
          paperOffset.y -= dv;
        }
      }
    } else {
      hasPrevCamera = true;
    }

    if (animTime >= FINAL_CUT_START_TIME && dtFrames > 0) {
      paperScale += dtFrames * FINAL_CUT_PAPER_ZOOM_SPEED;
      paperOffset.y += dtFrames * FINAL_CUT_PAPER_DRIFT_Y;
    }

    prevForward.copy(currentForward);
    prevEye.copy(currEye);
    const wcUniforms = watercolorPass.uniforms as WatercolorPassUniforms;
    wcUniforms.uPaperOffset.value.copy(paperOffset);
    wcUniforms.uPaperScale.value = paperScale;

    if (watercolorEnabled) {
      composer.render();
    } else {
      renderer.render(demoScene.threeScene, demoScene.camera);
    }

    if (justRenderedFirstFrame) {
      demoStartTimeMs = performance.now();
      lastRenderTimeMs = demoStartTimeMs;
    }
  };

  requestAnimationFrame(tick);
}

bootstrap().catch((err) => {
  console.error('Failed to initialize White Bells:', err);
});
