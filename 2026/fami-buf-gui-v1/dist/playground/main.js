import { FrameBufferRenderer } from '../lib/index.js';
import { RpgDemoPage } from './pages/rpg-demo-page.js';
import { TestPage } from './pages/test-page.js';
window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('screen-canvas');
    if (!canvas)
        return;
    const rawCtx = canvas.getContext('2d');
    if (!rawCtx)
        return;
    const ctx = rawCtx;
    canvas.width = 256;
    canvas.height = 240;
    const renderer = new FrameBufferRenderer(ctx, 256, 240);
    const tabDemoBtn = document.getElementById('tab-demo');
    const tabTestBtn = document.getElementById('tab-test');
    const demoControls = document.getElementById('demo-controls');
    const testControls = document.getElementById('test-controls');
    const toggleGridBtn = document.getElementById('toggle-grid');
    const toggleHighlightBtn = document.getElementById('toggle-highlight');
    const statsEl = document.getElementById('stats');
    let showGrid = true;
    let showHighlight = false;
    let activePage = null;
    let activePageName = 'demo';
    function switchPage(pageName) {
        if (activePage) {
            activePage.unmount();
        }
        activePageName = pageName;
        if (pageName === 'demo') {
            activePage = new RpgDemoPage();
            tabDemoBtn?.classList.add('active');
            tabTestBtn?.classList.remove('active');
            demoControls?.classList.remove('hidden');
            testControls?.classList.add('hidden');
        }
        else {
            activePage = new TestPage();
            tabDemoBtn?.classList.remove('active');
            tabTestBtn?.classList.add('active');
            demoControls?.classList.add('hidden');
            testControls?.classList.remove('hidden');
        }
        activePage.mount(renderer);
        renderer.markAllDirty();
    }
    tabDemoBtn?.addEventListener('click', () => {
        if (activePageName !== 'demo')
            switchPage('demo');
    });
    tabTestBtn?.addEventListener('click', () => {
        if (activePageName !== 'test')
            switchPage('test');
    });
    toggleGridBtn?.addEventListener('click', () => {
        showGrid = !showGrid;
    });
    toggleHighlightBtn?.addEventListener('click', () => {
        showHighlight = !showHighlight;
    });
    // キーボード入力のルーティング
    window.addEventListener('keydown', (e) => {
        const tag = e.target?.tagName;
        if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') {
            return;
        }
        activePage?.onKeyDown?.(e);
    });
    // ポインター入力のルーティング（8x8ブロック座標に変換）
    canvas.addEventListener('pointermove', (e) => {
        const coord = renderer.clientToBlock(canvas, e.clientX, e.clientY);
        if (coord) {
            activePage?.onPointerMove?.(coord.bx, coord.by);
        }
    });
    canvas.addEventListener('pointerdown', (e) => {
        canvas.focus();
        const coord = renderer.clientToBlock(canvas, e.clientX, e.clientY);
        if (coord) {
            activePage?.onPointerDown?.(coord.bx, coord.by, e.button);
        }
    });
    canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
    });
    // 初期ページを起動
    switchPage('demo');
    let lastTime = performance.now();
    let frameCount = 0;
    let fps = 0;
    let fpsTimer = 0;
    function renderLoop(now) {
        const dt = (now - lastTime) / 1000;
        lastTime = now;
        fpsTimer += dt;
        frameCount++;
        if (fpsTimer >= 1.0) {
            fps = Math.round(frameCount / fpsTimer);
            frameCount = 0;
            fpsTimer = 0;
        }
        activePage?.update(dt);
        const stats = renderer.flush(showHighlight);
        ctx.putImageData(renderer.imageData, 0, 0);
        if (showGrid) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let x = 0; x <= renderer.width; x += 8) {
                ctx.moveTo(x + 0.5, 0);
                ctx.lineTo(x + 0.5, renderer.height);
            }
            for (let y = 0; y <= renderer.height; y += 8) {
                ctx.moveTo(0, y + 0.5);
                ctx.lineTo(renderer.width, y + 0.5);
            }
            ctx.stroke();
        }
        if (statsEl) {
            statsEl.innerHTML = `
        <strong>更新ブロック数:</strong> ${stats.dirtyBlocks} / ${stats.totalBlocks} (${((stats.dirtyBlocks / stats.totalBlocks) *
                100).toFixed(1)}%)<br/>
        <strong>スキップ率:</strong> ${stats.skipRatePercent.toFixed(1)}%<br/>
        <strong>差分同期時間:</strong> ${stats.flushTimeMs.toFixed(3)} ms<br/>
        <strong>FPS:</strong> ${fps}
      `;
        }
        requestAnimationFrame(renderLoop);
    }
    requestAnimationFrame(renderLoop);
});
