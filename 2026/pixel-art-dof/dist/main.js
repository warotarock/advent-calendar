import { Mat4 } from './math.js';
import { vsSource, fsSource, createProgram } from './shaders.js';
import { createSimpleQuadVao, createBottomBillboardVao, createGroundVao, buildMipmapTextureFromData, } from './webgl.js';
import { createPixelFlowerTexture, createStemFlowerData, createGrassTuftData, createBushData, createBroadleafTreeData, createPineTreeData, createCloudData, createGrassTileData, } from './pixel-art.js';
import { generateNatureSceneData, simpleFlowerPositions, } from './scene-data.js';
window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('glcanvas');
    if (!canvas) {
        throw new Error('Canvas element #glcanvas not found');
    }
    const gl = canvas.getContext('webgl2');
    if (!gl) {
        alert('WebGL 2 is not supported');
        return;
    }
    // シェーダープログラムの生成
    const program = createProgram(gl, vsSource, fsSource);
    // VAOの初期化
    const simpleQuadVao = createSimpleQuadVao(gl);
    const bottomBillboardVao = createBottomBillboardVao(gl);
    const groundVao = createGroundVao(gl);
    // --- テクスチャの生成 ---
    // 1. 実験用シンプルシーンの花テクスチャ
    const simpleFlowerTex = buildMipmapTextureFromData(gl, 64, createPixelFlowerTexture(64));
    // 2. 自然シーン用の各種ピクセルアートテクスチャ
    const flowerTextures = [
        // 赤い花
        buildMipmapTextureFromData(gl, 64, createStemFlowerData(64, {
            petalDark: '#b81d2a',
            petalMain: '#e63946',
            petalLight: '#ff6b78',
            coreMain: '#ffb703',
            coreDot: '#fb8500',
        })),
        // 黄色い花
        buildMipmapTextureFromData(gl, 64, createStemFlowerData(64, {
            petalDark: '#e09f00',
            petalMain: '#ffd100',
            petalLight: '#fff07c',
            coreMain: '#8c4a17',
            coreDot: '#5c2e09',
        })),
        // 白いデイジー
        buildMipmapTextureFromData(gl, 64, createStemFlowerData(64, {
            petalDark: '#b8c4d0',
            petalMain: '#f1f5f9',
            petalLight: '#ffffff',
            coreMain: '#ffb703',
            coreDot: '#fb8500',
        })),
        // 青い花
        buildMipmapTextureFromData(gl, 64, createStemFlowerData(64, {
            petalDark: '#1d4ed8',
            petalMain: '#3b82f6',
            petalLight: '#7dd3fc',
            coreMain: '#fde047',
            coreDot: '#eab308',
        })),
        // ピンクの花
        buildMipmapTextureFromData(gl, 64, createStemFlowerData(64, {
            petalDark: '#be185d',
            petalMain: '#ec4899',
            petalLight: '#f9a8d4',
            coreMain: '#ffd166',
            coreDot: '#f77f00',
        })),
    ];
    const grassShortTex = buildMipmapTextureFromData(gl, 64, createGrassTuftData(64, false));
    const grassTallTex = buildMipmapTextureFromData(gl, 64, createGrassTuftData(64, true));
    const bushPlainTex = buildMipmapTextureFromData(gl, 64, createBushData(64, false));
    const bushBerryTex = buildMipmapTextureFromData(gl, 64, createBushData(64, true));
    const treeBroadTex = buildMipmapTextureFromData(gl, 128, createBroadleafTreeData(128));
    const treePineTex = buildMipmapTextureFromData(gl, 128, createPineTreeData(128));
    const cloudTextures = [
        buildMipmapTextureFromData(gl, 64, createCloudData(64, 0)),
        buildMipmapTextureFromData(gl, 64, createCloudData(64, 1)),
        buildMipmapTextureFromData(gl, 64, createCloudData(64, 2)),
    ];
    const groundGrassTex = buildMipmapTextureFromData(gl, 64, createGrassTileData(64), gl.REPEAT);
    // 自然シーンのテクスチャセット
    const natureTextures = {
        flowerTextures,
        grassShortTex,
        grassTallTex,
        bushPlainTex,
        bushBerryTex,
        treeBroadTex,
        treePineTex,
        cloudTextures,
    };
    // 自然シーンのオブジェクトデータ（木・茂み・花・草・雲）の生成
    const { natureObjects, cloudObjects } = generateNatureSceneData(natureTextures);
    // --- Uniform ロケーション ---
    const uModelLoc = gl.getUniformLocation(program, 'uModelMatrix');
    const uViewLoc = gl.getUniformLocation(program, 'uViewMatrix');
    const uProjLoc = gl.getUniformLocation(program, 'uProjectionMatrix');
    const uNearMaxBlurLoc = gl.getUniformLocation(program, 'uNearMaxBlur');
    const uNearFocusLoc = gl.getUniformLocation(program, 'uNearFocus');
    const uFarFocusLoc = gl.getUniformLocation(program, 'uFarFocus');
    const uFarMaxBlurLoc = gl.getUniformLocation(program, 'uFarMaxBlur');
    const uMaxLodLoc = gl.getUniformLocation(program, 'uMaxLod');
    const uBilinearModeLoc = gl.getUniformLocation(program, 'uBilinearMode');
    const uMosaicModeLoc = gl.getUniformLocation(program, 'uMosaicMode');
    const uShaderPixelProtectLoc = gl.getUniformLocation(program, 'uShaderPixelProtect');
    const viewMatrix = new Float32Array(16);
    const projMatrix = new Float32Array(16);
    const modelMatrix = new Float32Array(16);
    // --- DoF パラメータとUIバインディング ---
    const params = {
        nearMaxBlur: 0.1,
        nearFocus: 3.75,
        farFocus: 8.5,
        farMaxBlur: 70.0,
        maxLod: 3.00,
    };
    const paramKeys = [
        'nearMaxBlur',
        'nearFocus',
        'farFocus',
        'farMaxBlur',
        'maxLod',
    ];
    const syncUiFromParams = () => {
        for (const key of paramKeys) {
            const input = document.getElementById(key);
            const label = document.getElementById('val_' + key);
            if (input) {
                input.value = String(params[key]);
            }
            if (label) {
                label.textContent =
                    key === 'maxLod' ? String(params[key]) : params[key].toFixed(2);
            }
        }
    };
    paramKeys.forEach((id) => {
        const input = document.getElementById(id);
        if (!input)
            return;
        input.addEventListener('input', (e) => {
            const target = e.target;
            const val = parseFloat(target.value);
            params[id] = val;
            // 距離の順序整合性 (nearMaxBlur <= nearFocus <= farFocus <= farMaxBlur) を維持
            if (id === 'nearMaxBlur') {
                if (params.nearFocus < params.nearMaxBlur) {
                    params.nearFocus = params.nearMaxBlur;
                }
                if (params.farFocus < params.nearFocus) {
                    params.farFocus = params.nearFocus;
                }
                if (params.farMaxBlur < params.farFocus) {
                    params.farMaxBlur = params.farFocus;
                }
            }
            else if (id === 'nearFocus') {
                if (params.nearMaxBlur > params.nearFocus) {
                    params.nearMaxBlur = params.nearFocus;
                }
                if (params.farFocus < params.nearFocus) {
                    params.farFocus = params.nearFocus;
                }
                if (params.farMaxBlur < params.farFocus) {
                    params.farMaxBlur = params.farFocus;
                }
            }
            else if (id === 'farFocus') {
                if (params.farMaxBlur < params.farFocus) {
                    params.farMaxBlur = params.farFocus;
                }
                if (params.nearFocus > params.farFocus) {
                    params.nearFocus = params.farFocus;
                }
                if (params.nearMaxBlur > params.nearFocus) {
                    params.nearMaxBlur = params.nearFocus;
                }
            }
            else if (id === 'farMaxBlur') {
                if (params.farFocus > params.farMaxBlur) {
                    params.farFocus = params.farMaxBlur;
                }
                if (params.nearFocus > params.farFocus) {
                    params.nearFocus = params.farFocus;
                }
                if (params.nearMaxBlur > params.nearFocus) {
                    params.nearMaxBlur = params.nearFocus;
                }
            }
            syncUiFromParams();
        });
    });
    syncUiFromParams();
    // --- シーン状態とカメラ管理 ---
    let currentScene = 'nature';
    let cameraForwardVelocity = 0; // ホイール操作による前後の慣性速度 (units/sec)
    const defaultCameras = {
        nature: { pos: [0.0, 0.25, 0.0], yaw: 0.0, pitch: 0.0 },
        simple: { pos: [0.0, 0.0, 0.0], yaw: 0.0, pitch: 0.0 },
    };
    const cameras = {
        nature: {
            pos: [...defaultCameras.nature.pos],
            yaw: defaultCameras.nature.yaw,
            pitch: defaultCameras.nature.pitch,
        },
        simple: {
            pos: [...defaultCameras.simple.pos],
            yaw: defaultCameras.simple.yaw,
            pitch: defaultCameras.simple.pitch,
        },
    };
    function resetCurrentCamera() {
        cameraForwardVelocity = 0;
        const def = defaultCameras[currentScene];
        cameras[currentScene].pos = [...def.pos];
        cameras[currentScene].yaw = def.yaw;
        cameras[currentScene].pitch = def.pitch;
    }
    // シーン切り替えボタン
    const btnSceneNature = document.getElementById('btnSceneNature');
    const btnSceneSimple = document.getElementById('btnSceneSimple');
    const btnResetCamera = document.getElementById('btnResetCamera');
    function setScene(scene) {
        currentScene = scene;
        cameraForwardVelocity = 0;
        if (btnSceneNature && btnSceneSimple) {
            btnSceneNature.classList.toggle('active', scene === 'nature');
            btnSceneSimple.classList.toggle('active', scene === 'simple');
        }
        // ボタンにフォーカスが残って矢印キー操作と干渉するのを防ぐ
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    }
    btnSceneNature?.addEventListener('click', () => setScene('nature'));
    btnSceneSimple?.addEventListener('click', () => setScene('simple'));
    btnResetCamera?.addEventListener('click', () => {
        resetCurrentCamera();
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    });
    // ボケ方式の切り替え (0: ミップマップ, 1: シェーダ, 2: シェーダ(ピクセル保護))
    let mosaicMode = 0;
    const mosaicLabels = [
        '方式: ミップマップ',
        '方式: シェーダ',
        '方式: シェーダ(ピクセル保護)',
    ];
    const btnToggleMosaic = document.getElementById('btnToggleMosaic');
    const syncMosaicButton = () => {
        if (!btnToggleMosaic)
            return;
        btnToggleMosaic.textContent = mosaicLabels[mosaicMode];
        btnToggleMosaic.classList.toggle('active', mosaicMode !== 0);
    };
    syncMosaicButton();
    btnToggleMosaic?.addEventListener('click', () => {
        mosaicMode = (mosaicMode + 1) % 3;
        syncMosaicButton();
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    });
    // バイリニア補間モードの切り替え (0: OFF, 1: 近くのみ, 2: 全体ON)
    let bilinearMode = 1;
    const bilinearLabels = [
        '補間: OFF',
        '補間: 近くのみ',
        '補間: 全体ON',
    ];
    const btnToggleBilinear = document.getElementById('btnToggleBilinear');
    const syncBilinearButton = () => {
        if (!btnToggleBilinear)
            return;
        btnToggleBilinear.textContent = bilinearLabels[bilinearMode];
        btnToggleBilinear.classList.toggle('active', bilinearMode !== 0);
    };
    syncBilinearButton();
    btnToggleBilinear?.addEventListener('click', () => {
        bilinearMode = (bilinearMode + 1) % 3;
        syncBilinearButton();
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    });
    // 設定パネルの折りたたみ切り替え
    const uiPanel = document.getElementById('ui');
    const btnTogglePanel = document.getElementById('btnTogglePanel');
    btnTogglePanel?.addEventListener('click', () => {
        if (!uiPanel)
            return;
        const isCollapsed = uiPanel.classList.toggle('collapsed');
        btnTogglePanel.textContent = isCollapsed ? '＋' : '−';
        btnTogglePanel.title = isCollapsed ? 'パネルを展開する' : 'パネルを折りたたむ';
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    });
    // --- キーボード操作（方向キーで移動、WASDでカメラの向き変更） ---
    const pressedKeys = new Set();
    window.addEventListener('keydown', (e) => {
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        if (key === 'ArrowUp' ||
            key === 'ArrowDown' ||
            key === 'ArrowLeft' ||
            key === 'ArrowRight') {
            if (!(document.activeElement instanceof HTMLInputElement)) {
                e.preventDefault();
            }
        }
        pressedKeys.add(key);
    });
    window.addEventListener('keyup', (e) => {
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        pressedKeys.delete(key);
    });
    window.addEventListener('blur', () => {
        pressedKeys.clear();
    });
    // --- ポインター操作（マウスドラッグ＆タッチ仮想アナログスティック） ---
    let activeMousePointerId = null;
    let lastPointerX = 0;
    let lastPointerY = 0;
    // 画面高さ分のドラッグに対する回転角 (rad)。750px高さ時に 0.003 rad/px（従来の0.75倍）
    const pointerRadPerViewportHeight = 2.25;
    const maxPitch = (75 * Math.PI) / 180;
    const activeTouches = new Map();
    let twoFingerStartMid = null;
    const touchStickEl = document.getElementById('touch-stick');
    const touchStickKnobEl = document.getElementById('touch-stick-knob');
    const getStickMaxRadius = () => Math.max(48, Math.min(110, Math.min(canvas.clientWidth, canvas.clientHeight) * 0.14));
    const getTwoFingerMidpoint = () => {
        if (activeTouches.size < 2)
            return null;
        const iter = activeTouches.values();
        const p1 = iter.next().value;
        const p2 = iter.next().value;
        if (!p1 || !p2)
            return null;
        return { x: (p1.curX + p2.curX) * 0.5, y: (p1.curY + p2.curY) * 0.5 };
    };
    const computeStickInput = (dx, dy, maxRadius) => {
        const dist = Math.hypot(dx, dy);
        const deadzonePx = maxRadius * 0.12;
        if (dist <= deadzonePx)
            return [0, 0];
        const clamped = Math.min(dist, maxRadius);
        const mag = (clamped - deadzonePx) / (maxRadius - deadzonePx);
        return [(dx / dist) * mag, (dy / dist) * mag];
    };
    const syncTouchStickUi = () => {
        if (!touchStickEl || !touchStickKnobEl)
            return;
        if (activeTouches.size === 0) {
            touchStickEl.classList.remove('visible', 'look-mode');
            return;
        }
        const maxRadius = getStickMaxRadius();
        const diameter = maxRadius * 2;
        touchStickEl.style.width = `${diameter}px`;
        touchStickEl.style.height = `${diameter}px`;
        touchStickEl.style.marginLeft = `${-maxRadius}px`;
        touchStickEl.style.marginTop = `${-maxRadius}px`;
        let originX = 0;
        let originY = 0;
        let dx = 0;
        let dy = 0;
        if (activeTouches.size === 1) {
            const t = activeTouches.values().next().value;
            if (!t)
                return;
            originX = t.startX;
            originY = t.startY;
            dx = t.curX - t.startX;
            dy = t.curY - t.startY;
            touchStickEl.classList.remove('look-mode');
        }
        else {
            const mid = getTwoFingerMidpoint();
            if (!mid || !twoFingerStartMid)
                return;
            originX = twoFingerStartMid.x;
            originY = twoFingerStartMid.y;
            dx = mid.x - twoFingerStartMid.x;
            dy = mid.y - twoFingerStartMid.y;
            touchStickEl.classList.add('look-mode');
        }
        const dist = Math.hypot(dx, dy);
        const clampedDist = Math.min(dist, maxRadius);
        const kx = dist > 0 ? (dx / dist) * clampedDist : 0;
        const ky = dist > 0 ? (dy / dist) * clampedDist : 0;
        touchStickEl.style.transform = `translate(${originX}px, ${originY}px)`;
        touchStickKnobEl.style.transform = `translate(${kx}px, ${ky}px)`;
        touchStickEl.classList.add('visible');
    };
    canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') {
            activeTouches.set(e.pointerId, {
                startX: e.clientX,
                startY: e.clientY,
                curX: e.clientX,
                curY: e.clientY,
            });
            if (activeTouches.size >= 2) {
                twoFingerStartMid = getTwoFingerMidpoint();
            }
            syncTouchStickUi();
            canvas.classList.add('dragging');
            canvas.setPointerCapture(e.pointerId);
            return;
        }
        if (e.button !== 0 && e.pointerType === 'mouse')
            return;
        activeMousePointerId = e.pointerId;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        canvas.classList.add('dragging');
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') {
            const state = activeTouches.get(e.pointerId);
            if (!state)
                return;
            state.curX = e.clientX;
            state.curY = e.clientY;
            syncTouchStickUi();
            return;
        }
        if (activeMousePointerId !== e.pointerId)
            return;
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        const cam = cameras[currentScene];
        const radPerPx = pointerRadPerViewportHeight / Math.max(1, canvas.clientHeight);
        cam.yaw -= dx * radPerPx;
        cam.pitch = Math.max(-maxPitch, Math.min(maxPitch, cam.pitch + dy * radPerPx));
    });
    const endTouchPointer = (pointerId) => {
        activeTouches.delete(pointerId);
        if (activeTouches.size >= 2) {
            twoFingerStartMid = getTwoFingerMidpoint();
        }
        else {
            twoFingerStartMid = null;
            // 2本指→1本指へ戻った瞬間に意図しない急移動が起きないよう原点を現在位置に再設定
            if (activeTouches.size === 1) {
                const remaining = activeTouches.values().next().value;
                if (remaining) {
                    remaining.startX = remaining.curX;
                    remaining.startY = remaining.curY;
                }
            }
        }
        syncTouchStickUi();
        if (activeTouches.size === 0 && activeMousePointerId === null) {
            canvas.classList.remove('dragging');
        }
    };
    const endPointerDrag = (e) => {
        if (e.pointerType === 'touch') {
            endTouchPointer(e.pointerId);
            if (canvas.hasPointerCapture(e.pointerId)) {
                canvas.releasePointerCapture(e.pointerId);
            }
            return;
        }
        if (activeMousePointerId !== e.pointerId)
            return;
        activeMousePointerId = null;
        if (activeTouches.size === 0) {
            canvas.classList.remove('dragging');
        }
        if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
    };
    canvas.addEventListener('pointerup', endPointerDrag);
    canvas.addEventListener('pointercancel', endPointerDrag);
    canvas.addEventListener('lostpointercapture', (e) => {
        if (e.pointerType === 'touch') {
            endTouchPointer(e.pointerId);
        }
        else if (activeMousePointerId === e.pointerId) {
            activeMousePointerId = null;
            if (activeTouches.size === 0) {
                canvas.classList.remove('dragging');
            }
        }
    });
    // --- ホイール操作（前後の慣性移動） ---
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        let delta = e.deltaY;
        if (e.deltaMode === 1)
            delta *= 33.3;
        else if (e.deltaMode === 2)
            delta *= 400;
        // 奥回し(delta < 0)で前進、手前回し(delta > 0)で後退
        const impulse = -delta * 0.04;
        cameraForwardVelocity += impulse;
        const maxSpeed = 35.0;
        cameraForwardVelocity = Math.max(-maxSpeed, Math.min(maxSpeed, cameraForwardVelocity));
    }, { passive: false });
    function updateCamera(dt) {
        const cam = cameras[currentScene];
        const moveSpeed = 7.5; // 移動速度 (units/sec)
        const rotSpeed = 1.4; // 回転速度 (rad/sec)
        // WASD: カメラの向き（W/S: ピッチ上下、A/D: ヨー左右）
        if (pressedKeys.has('a')) {
            cam.yaw -= rotSpeed * dt;
        }
        if (pressedKeys.has('d')) {
            cam.yaw += rotSpeed * dt;
        }
        if (pressedKeys.has('w')) {
            cam.pitch += rotSpeed * dt;
        }
        if (pressedKeys.has('s')) {
            cam.pitch -= rotSpeed * dt;
        }
        // ピッチ角の制限（真上・真下でのジンバルロック防止）
        cam.pitch = Math.max(-maxPitch, Math.min(maxPitch, cam.pitch));
        // 方向キー: カメラの水平向きを基準に前後左右へ移動
        const forwardX = Math.sin(cam.yaw);
        const forwardZ = -Math.cos(cam.yaw);
        const rightX = Math.cos(cam.yaw);
        const rightZ = Math.sin(cam.yaw);
        let moveForward = 0;
        let moveRight = 0;
        if (pressedKeys.has('ArrowUp'))
            moveForward += 1;
        if (pressedKeys.has('ArrowDown'))
            moveForward -= 1;
        if (pressedKeys.has('ArrowRight'))
            moveRight += 1;
        if (pressedKeys.has('ArrowLeft'))
            moveRight -= 1;
        if (moveForward !== 0 || moveRight !== 0) {
            const len = Math.hypot(moveForward, moveRight);
            const nf = moveForward / len;
            const nr = moveRight / len;
            cam.pos[0] += (forwardX * nf + rightX * nr) * moveSpeed * dt;
            cam.pos[2] += (forwardZ * nf + rightZ * nr) * moveSpeed * dt;
        }
        // ホイールによる慣性移動の適用と減衰
        if (cameraForwardVelocity !== 0) {
            cam.pos[0] += forwardX * cameraForwardVelocity * dt;
            cam.pos[2] += forwardZ * cameraForwardVelocity * dt;
            // 摩擦・減衰（指数減衰）
            const friction = 4.0;
            cameraForwardVelocity *= Math.exp(-friction * dt);
            // 微小な速度になったら完全に停止
            if (Math.abs(cameraForwardVelocity) < 0.02) {
                cameraForwardVelocity = 0;
            }
        }
        // タッチ仮想アナログスティック入力の連続適用
        if (activeTouches.size === 1) {
            const t = activeTouches.values().next().value;
            if (t) {
                const [sx, sy] = computeStickInput(t.curX - t.startX, t.curY - t.startY, getStickMaxRadius());
                if (sx !== 0) {
                    cam.yaw += sx * rotSpeed * dt;
                }
                if (sy !== 0) {
                    const touchFwdX = Math.sin(cam.yaw);
                    const touchFwdZ = -Math.cos(cam.yaw);
                    const speed = -sy * moveSpeed; // 上(-Y)で前進、下(+Y)で後退
                    cam.pos[0] += touchFwdX * speed * dt;
                    cam.pos[2] += touchFwdZ * speed * dt;
                }
            }
        }
        else if (activeTouches.size >= 2 && twoFingerStartMid) {
            const mid = getTwoFingerMidpoint();
            if (mid) {
                const [sx, sy] = computeStickInput(mid.x - twoFingerStartMid.x, mid.y - twoFingerStartMid.y, getStickMaxRadius());
                cam.yaw += sx * rotSpeed * dt;
                cam.pitch = Math.max(-maxPitch, Math.min(maxPitch, cam.pitch - sy * rotSpeed * dt));
            }
        }
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    // 乗算済みアルファ（Premultiplied Alpha）用のブレンド設定
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // 奥行きソート用の作業配列（毎フレームのGC発生を抑えるため事前確保）
    const allNatureBillboards = [
        ...cloudObjects,
        ...natureObjects,
    ];
    const simpleDrawOrder = [...simpleFlowerPositions];
    const canvasEl = canvas;
    const glCtx = gl;
    let lastTime = performance.now();
    function render(now) {
        const dt = Math.min(0.1, (now - lastTime) * 0.001);
        lastTime = now;
        updateCamera(dt);
        if (canvasEl.width !== window.innerWidth ||
            canvasEl.height !== window.innerHeight) {
            canvasEl.width = window.innerWidth;
            canvasEl.height = window.innerHeight;
            glCtx.viewport(0, 0, canvasEl.width, canvasEl.height);
        }
        // シーンに応じた背景色（自然シーン：昼の青空、実験シーン：ダークトーン）
        if (currentScene === 'nature') {
            glCtx.clearColor(0.42, 0.73, 0.96, 1.0);
        }
        else {
            glCtx.clearColor(0.12, 0.14, 0.18, 1.0);
        }
        glCtx.clear(glCtx.COLOR_BUFFER_BIT | glCtx.DEPTH_BUFFER_BIT);
        const cam = cameras[currentScene];
        const dirX = Math.sin(cam.yaw) * Math.cos(cam.pitch);
        const dirY = Math.sin(cam.pitch);
        const dirZ = -Math.cos(cam.yaw) * Math.cos(cam.pitch);
        const target = [
            cam.pos[0] + dirX,
            cam.pos[1] + dirY,
            cam.pos[2] + dirZ,
        ];
        const aspect = canvasEl.width / canvasEl.height;
        Mat4.perspective(projMatrix, (45 * Math.PI) / 180, aspect, 0.1, 250.0);
        Mat4.lookAt(viewMatrix, cam.pos, target, [0.0, 1.0, 0.0]);
        glCtx.useProgram(program);
        glCtx.uniformMatrix4fv(uViewLoc, false, viewMatrix);
        glCtx.uniformMatrix4fv(uProjLoc, false, projMatrix);
        glCtx.uniform1f(uNearMaxBlurLoc, params.nearMaxBlur);
        glCtx.uniform1f(uNearFocusLoc, params.nearFocus);
        glCtx.uniform1f(uFarFocusLoc, params.farFocus);
        glCtx.uniform1f(uFarMaxBlurLoc, params.farMaxBlur);
        glCtx.uniform1f(uMaxLodLoc, params.maxLod);
        glCtx.uniform1i(uBilinearModeLoc, bilinearMode);
        glCtx.uniform1i(uMosaicModeLoc, mosaicMode === 0 ? 0 : 1);
        glCtx.uniform1i(uShaderPixelProtectLoc, mosaicMode === 2 ? 1 : 0);
        glCtx.activeTexture(glCtx.TEXTURE0);
        if (currentScene === 'nature') {
            // 雲の移動更新
            for (let i = 0; i < cloudObjects.length; i++) {
                const cloud = cloudObjects[i];
                if (cloud.driftSpeed) {
                    cloud.pos[0] += cloud.driftSpeed * dt;
                    if (cloud.pos[0] > 75.0) {
                        cloud.pos[0] = -75.0;
                    }
                }
            }
            // 1. 地面の草原を先に描画
            glCtx.bindVertexArray(groundVao);
            glCtx.bindTexture(glCtx.TEXTURE_2D, groundGrassTex);
            Mat4.translation(modelMatrix, [0.0, 0.0, 0.0]);
            glCtx.uniformMatrix4fv(uModelLoc, false, modelMatrix);
            glCtx.drawArrays(glCtx.TRIANGLES, 0, 6);
            // 2. 全ビルボード（雲・木・茂み・草・花）をカメラからの奥行き順（奥→手前）にソートして描画
            const camX = cam.pos[0];
            const camY = cam.pos[1];
            const camZ = cam.pos[2];
            allNatureBillboards.sort((a, b) => {
                const depthA = (a.pos[0] - camX) * dirX +
                    (a.pos[1] - camY) * dirY +
                    (a.pos[2] - camZ) * dirZ;
                const depthB = (b.pos[0] - camX) * dirX +
                    (b.pos[1] - camY) * dirY +
                    (b.pos[2] - camZ) * dirZ;
                return depthB - depthA;
            });
            glCtx.bindVertexArray(bottomBillboardVao);
            for (let i = 0; i < allNatureBillboards.length; i++) {
                const obj = allNatureBillboards[i];
                glCtx.bindTexture(glCtx.TEXTURE_2D, obj.texture);
                Mat4.billboardY(modelMatrix, obj.pos, obj.scaleX, obj.scaleY, cam.yaw);
                glCtx.uniformMatrix4fv(uModelLoc, false, modelMatrix);
                glCtx.drawArrays(glCtx.TRIANGLES, 0, 6);
            }
        }
        else {
            // 実験用シンプルシーン（既存の6つの花のシーン）も奥→手前にソートして描画
            const camX = cam.pos[0];
            const camY = cam.pos[1];
            const camZ = cam.pos[2];
            simpleDrawOrder.sort((a, b) => {
                const depthA = (a[0] - camX) * dirX + (a[1] - camY) * dirY + (a[2] - camZ) * dirZ;
                const depthB = (b[0] - camX) * dirX + (b[1] - camY) * dirY + (b[2] - camZ) * dirZ;
                return depthB - depthA;
            });
            glCtx.bindVertexArray(simpleQuadVao);
            glCtx.bindTexture(glCtx.TEXTURE_2D, simpleFlowerTex);
            for (let i = 0; i < simpleDrawOrder.length; i++) {
                Mat4.billboardY(modelMatrix, simpleDrawOrder[i], 1.0, 1.0, cam.yaw);
                glCtx.uniformMatrix4fv(uModelLoc, false, modelMatrix);
                glCtx.drawArrays(glCtx.TRIANGLES, 0, 6);
            }
        }
        requestAnimationFrame(render);
    }
    requestAnimationFrame(render);
});
