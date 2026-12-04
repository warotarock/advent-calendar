import { Mat4 } from './math.js';
import { billboardFsSource, billboardVsSource, createProgram, roadDecalFsSource, roadDecalVsSource, terrainFsSource, terrainVsSource, } from './shaders.js';
import { INSTANCE_STRIDE_FLOATS, createInstancedBillboardVao, createRoadDecalVao, createTerrainGrainTexture, createTerrainVao, } from './webgl.js';
import { buildPixelArtRegistry } from './pixel-art.js';
import { Heightmap } from './heightmap.js';
import { RoadNetwork } from './road-decal.js';
import { buildBillboardsFromScene } from './scene-data.js';
async function fetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) {
        throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
    }
    return (await res.json());
}
window.addEventListener('DOMContentLoaded', () => {
    void initApp().catch((err) => {
        const banner = document.getElementById('loading-banner');
        if (banner) {
            banner.textContent = `エラー: ${err instanceof Error ? err.message : String(err)}`;
            banner.classList.remove('hidden');
        }
        console.error(err);
    });
});
async function initApp() {
    const canvas = document.getElementById('glcanvas');
    if (!canvas) {
        throw new Error('Canvas element #glcanvas not found');
    }
    const gl = canvas.getContext('webgl2');
    if (!gl) {
        throw new Error('WebGL 2 is not supported in this browser');
    }
    // カテゴリ別ピクセルアートマニフェストとシーン定義を並列読み込み
    const [manifestJson, sceneJson] = await Promise.all([
        fetchJson('./data/arts/manifest.json'),
        fetchJson('./data/scene.json'),
    ]);
    const categoryCatalogs = await Promise.all(manifestJson.files.map((file) => fetchJson(`./data/arts/${file}`)));
    const catalogJson = {
        arts: categoryCatalogs.flatMap((c) => c.arts),
    };
    // シェーダープログラム生成
    const billboardProgram = createProgram(gl, billboardVsSource, billboardFsSource);
    const terrainProgram = createProgram(gl, terrainVsSource, terrainFsSource);
    const roadDecalProgram = createProgram(gl, roadDecalVsSource, roadDecalFsSource);
    // ピクセルアートレジストリ（サイズ別 TEXTURE_2D_ARRAY 構築）
    const registry = buildPixelArtRegistry(gl, catalogJson);
    // ハイトマップ地形とメッシュ構築
    const heightmap = new Heightmap(sceneJson.heightmap);
    const terrainMesh = heightmap.buildTerrainMesh(112, 112);
    const terrainVao = createTerrainVao(gl, terrainMesh);
    const terrainGrainTex = createTerrainGrainTexture(gl);
    // ハイトマップ追従の道・広場デカール構築
    const roadNetwork = new RoadNetwork(sceneJson.roads, sceneJson.plazas);
    const roadDecalVao = roadNetwork.hasGeometry
        ? createRoadDecalVao(gl, roadNetwork.buildDecalMesh(heightmap))
        : null;
    // JSON 配置セットから全ビルボードインスタンスを生成（道上の草木を自動回避）
    const allBillboards = buildBillboardsFromScene(sceneJson, registry, heightmap, roadNetwork);
    const billboardBuffers = createInstancedBillboardVao(gl, Math.max(1, allBillboards.length));
    const instanceData = new Float32Array(Math.max(1, allBillboards.length) * INSTANCE_STRIDE_FLOATS);
    const visibleBillboards = [];
    // ローディング表示を終了
    const loadingBanner = document.getElementById('loading-banner');
    loadingBanner?.classList.add('hidden');
    // --- Uniform ロケーション取得 ---
    const bLoc = {
        view: gl.getUniformLocation(billboardProgram, 'uViewMatrix'),
        proj: gl.getUniformLocation(billboardProgram, 'uProjectionMatrix'),
        camRight: gl.getUniformLocation(billboardProgram, 'uCamRight'),
        tex16x8: gl.getUniformLocation(billboardProgram, 'uTex16x8'),
        tex16x16: gl.getUniformLocation(billboardProgram, 'uTex16x16'),
        tex16x32: gl.getUniformLocation(billboardProgram, 'uTex16x32'),
        tex32x32: gl.getUniformLocation(billboardProgram, 'uTex32x32'),
        nearMaxBlur: gl.getUniformLocation(billboardProgram, 'uNearMaxBlur'),
        nearFocus: gl.getUniformLocation(billboardProgram, 'uNearFocus'),
        farFocus: gl.getUniformLocation(billboardProgram, 'uFarFocus'),
        farMaxBlur: gl.getUniformLocation(billboardProgram, 'uFarMaxBlur'),
        maxLod: gl.getUniformLocation(billboardProgram, 'uMaxLod'),
        bilinearMode: gl.getUniformLocation(billboardProgram, 'uBilinearMode'),
        pixelProtect: gl.getUniformLocation(billboardProgram, 'uShaderPixelProtect'),
        fogColor: gl.getUniformLocation(billboardProgram, 'uFogColor'),
        fogStart: gl.getUniformLocation(billboardProgram, 'uFogStart'),
        fogEnd: gl.getUniformLocation(billboardProgram, 'uFogEnd'),
    };
    const tLoc = {
        view: gl.getUniformLocation(terrainProgram, 'uViewMatrix'),
        proj: gl.getUniformLocation(terrainProgram, 'uProjectionMatrix'),
        grainTex: gl.getUniformLocation(terrainProgram, 'uGrainTex'),
        fogColor: gl.getUniformLocation(terrainProgram, 'uFogColor'),
        fogStart: gl.getUniformLocation(terrainProgram, 'uFogStart'),
        fogEnd: gl.getUniformLocation(terrainProgram, 'uFogEnd'),
    };
    const rLoc = {
        view: gl.getUniformLocation(roadDecalProgram, 'uViewMatrix'),
        proj: gl.getUniformLocation(roadDecalProgram, 'uProjectionMatrix'),
        fogColor: gl.getUniformLocation(roadDecalProgram, 'uFogColor'),
        fogStart: gl.getUniformLocation(roadDecalProgram, 'uFogStart'),
        fogEnd: gl.getUniformLocation(roadDecalProgram, 'uFogEnd'),
    };
    // サンプラーユニットの初期バインド
    gl.useProgram(billboardProgram);
    gl.uniform1i(bLoc.tex16x8, 0);
    gl.uniform1i(bLoc.tex16x16, 1);
    gl.uniform1i(bLoc.tex16x32, 2);
    gl.uniform1i(bLoc.tex32x32, 3);
    gl.useProgram(terrainProgram);
    gl.uniform1i(tLoc.grainTex, 4);
    // テクスチャユニット 0..3 に 4 サイズの TEXTURE_2D_ARRAY を常時バインド
    for (let i = 0; i < 4; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, registry.bucketTextures[i]);
    }
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, terrainGrainTex);
    const viewMatrix = new Float32Array(16);
    const projMatrix = new Float32Array(16);
    // --- DoF パラメータと UI バインディング ---
    const params = {
        nearMaxBlur: 0.1,
        nearFocus: 5.0,
        farFocus: 38.5,
        farMaxBlur: 220.0,
        maxLod: 3,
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
            params[id] = parseFloat(target.value);
            if (id === 'nearMaxBlur') {
                if (params.nearFocus < params.nearMaxBlur)
                    params.nearFocus = params.nearMaxBlur;
                if (params.farFocus < params.nearFocus)
                    params.farFocus = params.nearFocus;
                if (params.farMaxBlur < params.farFocus)
                    params.farMaxBlur = params.farFocus;
            }
            else if (id === 'nearFocus') {
                if (params.nearMaxBlur > params.nearFocus)
                    params.nearMaxBlur = params.nearFocus;
                if (params.farFocus < params.nearFocus)
                    params.farFocus = params.nearFocus;
                if (params.farMaxBlur < params.farFocus)
                    params.farMaxBlur = params.farFocus;
            }
            else if (id === 'farFocus') {
                if (params.farMaxBlur < params.farFocus)
                    params.farMaxBlur = params.farFocus;
                if (params.nearFocus > params.farFocus)
                    params.nearFocus = params.farFocus;
                if (params.nearMaxBlur > params.nearFocus)
                    params.nearMaxBlur = params.nearFocus;
            }
            else if (id === 'farMaxBlur') {
                if (params.farFocus > params.farMaxBlur)
                    params.farFocus = params.farMaxBlur;
                if (params.nearFocus > params.farFocus)
                    params.nearFocus = params.farFocus;
                if (params.nearMaxBlur > params.nearFocus)
                    params.nearMaxBlur = params.nearFocus;
            }
            syncUiFromParams();
        });
    });
    syncUiFromParams();
    // --- カメラ管理 & 視点プリセット ---
    const presets = sceneJson.cameraPresets;
    let activePresetIndex = 0;
    let cameraForwardVelocity = 0;
    const camera = {
        pos: [0, 3, 18],
        yaw: 0,
        pitch: -0.05,
        heightAboveGround: 1.35,
    };
    const cameraBar = document.getElementById('camera-bar');
    const presetButtons = [];
    function applyPreset(index) {
        const preset = presets[index] ?? presets[0];
        if (!preset)
            return;
        activePresetIndex = index;
        cameraForwardVelocity = 0;
        const groundY = heightmap.getHeight(preset.pos[0], preset.pos[2]);
        const heightOffset = preset.heightOffset ?? Math.max(1.2, preset.pos[1] - groundY);
        camera.pos = [preset.pos[0], groundY + heightOffset, preset.pos[2]];
        camera.heightAboveGround = heightOffset;
        camera.yaw = preset.yaw;
        camera.pitch = preset.pitch;
        presetButtons.forEach((btn, i) => {
            btn.classList.toggle('active', i === index);
        });
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    }
    presets.forEach((preset, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-btn';
        btn.textContent = preset.label;
        btn.addEventListener('click', () => applyPreset(idx));
        cameraBar?.appendChild(btn);
        presetButtons.push(btn);
    });
    applyPreset(0);
    document.getElementById('btnResetCamera')?.addEventListener('click', () => {
        applyPreset(activePresetIndex);
    });
    // ボケ保護モード切替 (0: 広いボケ, 1: ピクセル保護)
    let pixelProtectMode = 0;
    const pixelProtectLabels = ['ボケ: 広い', 'ボケ: ピクセル保護'];
    const btnTogglePixelProtect = document.getElementById('btnTogglePixelProtect');
    const syncPixelProtectButton = () => {
        if (!btnTogglePixelProtect)
            return;
        btnTogglePixelProtect.textContent = pixelProtectLabels[pixelProtectMode];
        btnTogglePixelProtect.classList.toggle('active', pixelProtectMode === 1);
    };
    syncPixelProtectButton();
    btnTogglePixelProtect?.addEventListener('click', () => {
        pixelProtectMode = (pixelProtectMode + 1) % 2;
        syncPixelProtectButton();
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    });
    // バイリニア補間モード切替
    let bilinearMode = 1;
    const bilinearLabels = ['補間: OFF', '補間: 近くのみ', '補間: 全体ON'];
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
    // パネル折りたたみ切替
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
    // 静的統計の初期反映
    const statArts = document.getElementById('stat_arts');
    const statTotal = document.getElementById('stat_total');
    const statVisible = document.getElementById('stat_visible');
    const statDraws = document.getElementById('stat_draws');
    const statFps = document.getElementById('stat_fps');
    const statCamY = document.getElementById('stat_camY');
    if (statArts)
        statArts.textContent = `${registry.assetList.length}種`;
    if (statTotal)
        statTotal.textContent = String(allBillboards.length);
    // --- キーボード操作 ---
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
        const radPerPx = pointerRadPerViewportHeight / Math.max(1, canvas.clientHeight);
        camera.yaw -= dx * radPerPx;
        camera.pitch = Math.max(-maxPitch, Math.min(maxPitch, camera.pitch + dy * radPerPx));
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
    // --- ホイール操作（前後慣性移動） ---
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        let delta = e.deltaY;
        if (e.deltaMode === 1)
            delta *= 33.3;
        else if (e.deltaMode === 2)
            delta *= 400;
        cameraForwardVelocity += -delta * 0.045;
        const maxSpeed = 40.0;
        cameraForwardVelocity = Math.max(-maxSpeed, Math.min(maxSpeed, cameraForwardVelocity));
    }, { passive: false });
    const minX = heightmap.originX + 4;
    const maxX = heightmap.originX + heightmap.sizeX - 4;
    const minZ = heightmap.originZ + 4;
    const maxZ = heightmap.originZ + heightmap.sizeZ - 4;
    function updateCamera(dt) {
        const moveSpeed = 12.0;
        const rotSpeed = 1.45;
        const verticalSpeed = 8.0;
        if (pressedKeys.has('a'))
            camera.yaw -= rotSpeed * dt;
        if (pressedKeys.has('d'))
            camera.yaw += rotSpeed * dt;
        if (pressedKeys.has('w'))
            camera.pitch += rotSpeed * dt;
        if (pressedKeys.has('s'))
            camera.pitch -= rotSpeed * dt;
        camera.pitch = Math.max(-maxPitch, Math.min(maxPitch, camera.pitch));
        if (pressedKeys.has('e')) {
            camera.heightAboveGround = Math.min(35.0, camera.heightAboveGround + verticalSpeed * dt);
        }
        if (pressedKeys.has('q')) {
            camera.heightAboveGround = Math.max(0.8, camera.heightAboveGround - verticalSpeed * dt);
        }
        const forwardX = Math.sin(camera.yaw);
        const forwardZ = -Math.cos(camera.yaw);
        const rightX = Math.cos(camera.yaw);
        const rightZ = Math.sin(camera.yaw);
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
            camera.pos[0] += (forwardX * nf + rightX * nr) * moveSpeed * dt;
            camera.pos[2] += (forwardZ * nf + rightZ * nr) * moveSpeed * dt;
        }
        if (cameraForwardVelocity !== 0) {
            camera.pos[0] += forwardX * cameraForwardVelocity * dt;
            camera.pos[2] += forwardZ * cameraForwardVelocity * dt;
            cameraForwardVelocity *= Math.exp(-4.0 * dt);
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
                    camera.yaw += sx * rotSpeed * dt;
                }
                if (sy !== 0) {
                    const touchFwdX = Math.sin(camera.yaw);
                    const touchFwdZ = -Math.cos(camera.yaw);
                    const speed = -sy * moveSpeed; // 上(-Y)で前進、下(+Y)で後退
                    camera.pos[0] += touchFwdX * speed * dt;
                    camera.pos[2] += touchFwdZ * speed * dt;
                }
            }
        }
        else if (activeTouches.size >= 2 && twoFingerStartMid) {
            const mid = getTwoFingerMidpoint();
            if (mid) {
                const [sx, sy] = computeStickInput(mid.x - twoFingerStartMid.x, mid.y - twoFingerStartMid.y, getStickMaxRadius());
                camera.yaw += sx * rotSpeed * dt;
                camera.pitch = Math.max(-maxPitch, Math.min(maxPitch, camera.pitch - sy * rotSpeed * dt));
            }
        }
        // マップ範囲内にクランプし、地形高さに滑らかに追従
        camera.pos[0] = Math.max(minX, Math.min(maxX, camera.pos[0]));
        camera.pos[2] = Math.max(minZ, Math.min(maxZ, camera.pos[2]));
        const targetY = heightmap.getHeight(camera.pos[0], camera.pos[2]) + camera.heightAboveGround;
        camera.pos[1] += (targetY - camera.pos[1]) * Math.min(1.0, dt * 10.0);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const canvasEl = canvas;
    const glCtx = gl;
    const [skyR, skyG, skyB] = sceneJson.skyColor;
    const [fogR, fogG, fogB] = sceneJson.fogColor;
    const [cloudMinX, cloudMaxX] = sceneJson.cloudWrapBounds;
    const fovY = (46 * Math.PI) / 180;
    const maxDrawDist = 240.0;
    let lastTime = performance.now();
    let fpsAccumulator = 0;
    let fpsFrames = 0;
    let lastStatsUpdate = lastTime;
    function render(now) {
        const dt = Math.max(0, Math.min(0.1, (now - lastTime) * 0.001));
        lastTime = now;
        fpsAccumulator += dt;
        fpsFrames++;
        updateCamera(dt);
        // 雲など漂うビルボードの移動更新、および汎用アニメーション更新
        for (let i = 0; i < allBillboards.length; i++) {
            const b = allBillboards[i];
            if (b.driftSpeed !== 0) {
                b.pos[0] += b.driftSpeed * dt;
                if (b.pos[0] > cloudMaxX)
                    b.pos[0] = cloudMinX;
                else if (b.pos[0] < cloudMinX)
                    b.pos[0] = cloudMaxX;
            }
            if (b.animFrames && b.animFrames.length > 1 && b.frameDuration) {
                const nextTime = Math.max(0, (b.animTime ?? 0) + dt);
                b.animTime = nextTime;
                const rawIdx = Math.floor(nextTime / b.frameDuration);
                const len = b.animFrames.length;
                const frameIdx = ((rawIdx % len) + len) % len;
                const frame = b.animFrames[frameIdx];
                if (frame) {
                    b.bucketIndex = frame.bucketIndex;
                    b.layerIndex = frame.layerIndex;
                }
            }
        }
        if (canvasEl.width !== window.innerWidth ||
            canvasEl.height !== window.innerHeight) {
            canvasEl.width = window.innerWidth;
            canvasEl.height = window.innerHeight;
            glCtx.viewport(0, 0, canvasEl.width, canvasEl.height);
        }
        glCtx.clearColor(skyR, skyG, skyB, 1.0);
        glCtx.clear(glCtx.COLOR_BUFFER_BIT | glCtx.DEPTH_BUFFER_BIT);
        const dirX = Math.sin(camera.yaw) * Math.cos(camera.pitch);
        const dirY = Math.sin(camera.pitch);
        const dirZ = -Math.cos(camera.yaw) * Math.cos(camera.pitch);
        const camRightX = Math.cos(camera.yaw);
        const camRightZ = Math.sin(camera.yaw);
        const target = [
            camera.pos[0] + dirX,
            camera.pos[1] + dirY,
            camera.pos[2] + dirZ,
        ];
        const aspect = canvasEl.width / Math.max(1, canvasEl.height);
        Mat4.perspective(projMatrix, fovY, aspect, 0.2, 320.0);
        Mat4.lookAt(viewMatrix, camera.pos, target, [0.0, 1.0, 0.0]);
        // 1. ハイトマップ地形の描画 (Draw Call #1)
        glCtx.disable(glCtx.BLEND);
        glCtx.useProgram(terrainProgram);
        glCtx.uniformMatrix4fv(tLoc.view, false, viewMatrix);
        glCtx.uniformMatrix4fv(tLoc.proj, false, projMatrix);
        glCtx.uniform3f(tLoc.fogColor, fogR, fogG, fogB);
        glCtx.uniform1f(tLoc.fogStart, sceneJson.fogStart);
        glCtx.uniform1f(tLoc.fogEnd, sceneJson.fogEnd);
        glCtx.bindVertexArray(terrainVao.vao);
        glCtx.drawElements(glCtx.TRIANGLES, terrainVao.indexCount, glCtx.UNSIGNED_INT, 0);
        let drawCalls = 1;
        // 1.5. ハイトマップ追従の道・広場デカール描画 (Draw Call #2)
        if (roadDecalVao && roadDecalVao.indexCount > 0) {
            glCtx.enable(glCtx.POLYGON_OFFSET_FILL);
            glCtx.polygonOffset(-1.5, -2.0);
            glCtx.useProgram(roadDecalProgram);
            glCtx.uniformMatrix4fv(rLoc.view, false, viewMatrix);
            glCtx.uniformMatrix4fv(rLoc.proj, false, projMatrix);
            glCtx.uniform3f(rLoc.fogColor, fogR, fogG, fogB);
            glCtx.uniform1f(rLoc.fogStart, sceneJson.fogStart);
            glCtx.uniform1f(rLoc.fogEnd, sceneJson.fogEnd);
            glCtx.bindVertexArray(roadDecalVao.vao);
            glCtx.drawElements(glCtx.TRIANGLES, roadDecalVao.indexCount, glCtx.UNSIGNED_INT, 0);
            glCtx.disable(glCtx.POLYGON_OFFSET_FILL);
            drawCalls++;
        }
        // 2. ビュー空間での正確なフラスタムカリング＆奥行きソート
        const halfFovV = fovY * 0.5;
        const tanHalfV = Math.tan(halfFovV);
        const invCosHalfV = 1.0 / Math.cos(halfFovV);
        const tanHalfH = tanHalfV * aspect;
        const invCosHalfH = Math.hypot(1.0, tanHalfH);
        const m00 = viewMatrix[0], m01 = viewMatrix[4], m02 = viewMatrix[8], m03 = viewMatrix[12];
        const m10 = viewMatrix[1], m11 = viewMatrix[5], m12 = viewMatrix[9], m13 = viewMatrix[13];
        const m20 = viewMatrix[2], m21 = viewMatrix[6], m22 = viewMatrix[10], m23 = viewMatrix[14];
        visibleBillboards.length = 0;
        for (let i = 0; i < allBillboards.length; i++) {
            const b = allBillboards[i];
            const bx = b.pos[0];
            const by = b.pos[1] + b.scaleY * 0.5;
            const bz = b.pos[2];
            const viewX = m00 * bx + m01 * by + m02 * bz + m03;
            const viewY = m10 * bx + m11 * by + m12 * bz + m13;
            const depth = -(m20 * bx + m21 * by + m22 * bz + m23);
            const radius = Math.hypot(b.scaleX * 0.5, b.scaleY * 0.5);
            if (depth + radius < 0.2 || depth - radius > maxDrawDist) {
                continue;
            }
            const maxXBound = Math.max(0.0, depth) * tanHalfH + radius * invCosHalfH;
            if (Math.abs(viewX) > maxXBound) {
                continue;
            }
            const maxYBound = Math.max(0.0, depth) * tanHalfV + radius * invCosHalfV;
            if (Math.abs(viewY) > maxYBound) {
                continue;
            }
            b.depth = depth;
            visibleBillboards.push(b);
        }
        // Back-to-Front ソート（半透明バイリニア境界を正しく合成）
        visibleBillboards.sort((a, b) => b.depth - a.depth);
        const visibleCount = visibleBillboards.length;
        // 3. 全可視ビルボードを 1 回の drawArraysInstanced で一括描画
        if (visibleCount > 0) {
            let ptr = 0;
            for (let i = 0; i < visibleCount; i++) {
                const b = visibleBillboards[i];
                instanceData[ptr++] = b.pos[0];
                instanceData[ptr++] = b.pos[1];
                instanceData[ptr++] = b.pos[2];
                instanceData[ptr++] = b.scaleX;
                instanceData[ptr++] = b.scaleY;
                instanceData[ptr++] = b.bucketIndex;
                instanceData[ptr++] = b.layerIndex;
            }
            glCtx.enable(glCtx.BLEND);
            glCtx.useProgram(billboardProgram);
            glCtx.uniformMatrix4fv(bLoc.view, false, viewMatrix);
            glCtx.uniformMatrix4fv(bLoc.proj, false, projMatrix);
            glCtx.uniform3f(bLoc.camRight, camRightX, 0.0, camRightZ);
            glCtx.uniform1f(bLoc.nearMaxBlur, params.nearMaxBlur);
            glCtx.uniform1f(bLoc.nearFocus, params.nearFocus);
            glCtx.uniform1f(bLoc.farFocus, params.farFocus);
            glCtx.uniform1f(bLoc.farMaxBlur, params.farMaxBlur);
            glCtx.uniform1f(bLoc.maxLod, params.maxLod);
            glCtx.uniform1i(bLoc.bilinearMode, bilinearMode);
            glCtx.uniform1i(bLoc.pixelProtect, pixelProtectMode);
            glCtx.uniform3f(bLoc.fogColor, fogR, fogG, fogB);
            glCtx.uniform1f(bLoc.fogStart, sceneJson.fogStart);
            glCtx.uniform1f(bLoc.fogEnd, sceneJson.fogEnd);
            glCtx.bindVertexArray(billboardBuffers.vao);
            glCtx.bindBuffer(glCtx.ARRAY_BUFFER, billboardBuffers.instanceBuffer);
            glCtx.bufferSubData(glCtx.ARRAY_BUFFER, 0, instanceData.subarray(0, visibleCount * INSTANCE_STRIDE_FLOATS));
            glCtx.drawArraysInstanced(glCtx.TRIANGLES, 0, 6, visibleCount);
            drawCalls++;
        }
        // 統計 UI を約 250ms 間隔で更新
        if (now - lastStatsUpdate >= 250) {
            const fps = fpsAccumulator > 0 ? Math.round(fpsFrames / fpsAccumulator) : 0;
            if (statFps)
                statFps.textContent = String(fps);
            if (statVisible)
                statVisible.textContent = String(visibleCount);
            if (statDraws)
                statDraws.textContent = String(drawCalls);
            if (statCamY)
                statCamY.textContent = `${camera.pos[1].toFixed(1)}m`;
            fpsAccumulator = 0;
            fpsFrames = 0;
            lastStatsUpdate = now;
        }
        requestAnimationFrame(render);
    }
    requestAnimationFrame(render);
}
