import { FrameBufferRenderer, type DirtyStats } from '../lib';
import type { PlaygroundPage } from './pages/page-interface';
import { RpgDemoPage } from './pages/rpg-demo-page';
import { OverlayDemoPage } from './pages/overlay-demo-page';
import { ComponentsPage } from './pages/components-page';
import { CustomPage } from './pages/custom-page';
import { TestPage } from './pages/test-page';
import { BenchmarkPage } from './pages/benchmark-page';

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('screen-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  const rawCtx = canvas.getContext('2d');
  if (!rawCtx) return;
  const ctx: CanvasRenderingContext2D = rawCtx;

  canvas.width = 256;
  canvas.height = 240;

  const renderer = new FrameBufferRenderer(ctx, 256, 240);

  const bgCanvas = document.getElementById('bg-canvas') as HTMLCanvasElement | null;
  const tabDemoBtn = document.getElementById('tab-demo');
  const tabOverlayBtn = document.getElementById('tab-overlay');
  const tabComponentsBtn = document.getElementById('tab-components');
  const tabCustomBtn = document.getElementById('tab-custom');
  const tabTestBtn = document.getElementById('tab-test');
  const tabBenchBtn = document.getElementById('tab-bench');
  const demoControls = document.getElementById('demo-controls');
  const overlayControls = document.getElementById('overlay-controls');
  const componentsControls = document.getElementById('components-controls');
  const customControls = document.getElementById('custom-controls');
  const testControls = document.getElementById('test-controls');
  const benchControls = document.getElementById('bench-controls');
  const benchResultsPanel = document.getElementById('bench-results-panel');
  const toggleGridBtn = document.getElementById('toggle-grid');
  const toggleHighlightBtn = document.getElementById('toggle-highlight');
  const statsEl = document.getElementById('stats');

  let showGrid = true;
  let showHighlight = false;

  type PageName = 'demo' | 'overlay' | 'components' | 'custom' | 'test' | 'bench';
  const VALID_PAGES: readonly PageName[] = ['demo', 'overlay', 'components', 'custom', 'test', 'bench'];

  function resolvePageFromUrl(): PageName {
    const hash = window.location.hash.replace(/^#\/?/, '') as PageName;
    if (VALID_PAGES.includes(hash)) return hash;
    const query = new URLSearchParams(window.location.search).get('page') as PageName | null;
    if (query && VALID_PAGES.includes(query)) return query;
    return 'demo';
  }

  let activePage: PlaygroundPage | null = null;
  let activePageName: PageName = 'demo';

  function switchPage(pageName: PageName, updateHash = true): void {
    if (activePage) {
      activePage.unmount();
    }

    activePageName = pageName;
    if (updateHash && window.location.hash !== `#${pageName}`) {
      window.location.hash = `#${pageName}`;
    }
    tabDemoBtn?.classList.toggle('active', pageName === 'demo');
    tabOverlayBtn?.classList.toggle('active', pageName === 'overlay');
    tabComponentsBtn?.classList.toggle('active', pageName === 'components');
    tabCustomBtn?.classList.toggle('active', pageName === 'custom');
    tabTestBtn?.classList.toggle('active', pageName === 'test');
    tabBenchBtn?.classList.toggle('active', pageName === 'bench');
    demoControls?.classList.toggle('hidden', pageName !== 'demo');
    overlayControls?.classList.toggle('hidden', pageName !== 'overlay');
    componentsControls?.classList.toggle('hidden', pageName !== 'components');
    customControls?.classList.toggle('hidden', pageName !== 'custom');
    testControls?.classList.toggle('hidden', pageName !== 'test');
    benchControls?.classList.toggle('hidden', pageName !== 'bench');
    benchResultsPanel?.classList.toggle('hidden', pageName !== 'bench');

    const isOverlay = pageName === 'overlay';
    bgCanvas?.classList.toggle('hidden', !isOverlay);
    canvas?.classList.toggle('transparent-bg', isOverlay);

    if (pageName === 'demo') {
      activePage = new RpgDemoPage();
    } else if (pageName === 'overlay') {
      activePage = new OverlayDemoPage();
    } else if (pageName === 'components') {
      activePage = new ComponentsPage();
    } else if (pageName === 'custom') {
      activePage = new CustomPage();
    } else if (pageName === 'bench') {
      activePage = new BenchmarkPage();
    } else {
      activePage = new TestPage();
    }

    activePage.mount(renderer);
    renderer.markAllDirty();
  }

  tabDemoBtn?.addEventListener('click', () => {
    if (activePageName !== 'demo') switchPage('demo');
  });

  tabOverlayBtn?.addEventListener('click', () => {
    if (activePageName !== 'overlay') switchPage('overlay');
  });

  tabComponentsBtn?.addEventListener('click', () => {
    if (activePageName !== 'components') switchPage('components');
  });

  tabCustomBtn?.addEventListener('click', () => {
    if (activePageName !== 'custom') switchPage('custom');
  });

  tabTestBtn?.addEventListener('click', () => {
    if (activePageName !== 'test') switchPage('test');
  });

  tabBenchBtn?.addEventListener('click', () => {
    if (activePageName !== 'bench') switchPage('bench');
  });

  toggleGridBtn?.addEventListener('click', () => {
    showGrid = !showGrid;
    scheduleRender(true);
  });

  toggleHighlightBtn?.addEventListener('click', () => {
    showHighlight = !showHighlight;
    if (!showHighlight) {
      renderer.markAllDirty();
    }
    scheduleRender(true);
  });

  // キーボード入力のルーティング
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') {
      return;
    }
    activePage?.onKeyDown?.(e);
  });

  // ポインター入力のルーティング（ピクセル座標＆8x8ブロック座標に変換）
  let isPointerDragging = false;

  window.addEventListener('pointermove', (e: PointerEvent) => {
    const coord = renderer.clientToPixel(canvas, e.clientX, e.clientY, isPointerDragging);
    if (coord) {
      activePage?.onPointerMove?.(coord.bx, coord.by, e.buttons, coord.px, coord.py);
    }
  });

  canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    canvas.focus();
    const coord = renderer.clientToPixel(canvas, e.clientX, e.clientY, false);
    if (coord) {
      if (e.button === 0) isPointerDragging = true;
      activePage?.onPointerDown?.(coord.bx, coord.by, e.button, coord.px, coord.py);
    }
  });

  window.addEventListener('pointerup', (e: PointerEvent) => {
    if (!isPointerDragging) return;
    isPointerDragging = false;
    const coord = renderer.clientToPixel(canvas, e.clientX, e.clientY, true);
    if (coord) {
      activePage?.onPointerUp?.(coord.bx, coord.by, e.button);
    }
  });

  canvas.addEventListener('contextmenu', (e: MouseEvent) => {
    e.preventDefault();
  });

  // イベント駆動のオンデマンド描画スケジューラ
  let pendingRafId = 0;
  let pendingForcePresent = false;
  let drawCount = 0;

  function present(forcePresent: boolean): void {
    const stats: DirtyStats = renderer.flush(showHighlight);
    if (stats.dirtyBlocks === 0 && !forcePresent) {
      return;
    }

    drawCount++;
    const presentedRect = renderer.present(forcePresent ? undefined : stats.dirtyRect);
    if (!presentedRect) return;

    if (showGrid) {
      const gx0 = presentedRect.x;
      const gy0 = presentedRect.y;
      const gx1 = presentedRect.x + presentedRect.width;
      const gy1 = presentedRect.y + presentedRect.height;

      ctx.save();
      ctx.beginPath();
      ctx.rect(gx0, gy0, presentedRect.width, presentedRect.height);
      ctx.clip();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = gx0; x < gx1; x += 8) {
        ctx.moveTo(x + 0.5, gy0);
        ctx.lineTo(x + 0.5, gy1);
      }
      for (let y = gy0; y < gy1; y += 8) {
        ctx.moveTo(gx0, y + 0.5);
        ctx.lineTo(gx1, y + 0.5);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (statsEl) {
      const isFullTransfer =
        presentedRect.width === renderer.width && presentedRect.height === renderer.height;
      const transferLabel = isFullTransfer
        ? `全画面 (${renderer.width}x${renderer.height}px)`
        : `部分 (${presentedRect.width}x${presentedRect.height}px)`;
      statsEl.innerHTML = `
        <strong>更新ブロック数:</strong> ${stats.dirtyBlocks} / ${stats.totalBlocks} (${(
        (stats.dirtyBlocks / stats.totalBlocks) *
        100
      ).toFixed(1)}%)<br/>
        <strong>スキップ率:</strong> ${stats.skipRatePercent.toFixed(1)}%<br/>
        <strong>Canvas転送:</strong> ${transferLabel}<br/>
        <strong>差分同期時間:</strong> ${stats.flushTimeMs.toFixed(3)} ms<br/>
        <strong>累計描画回数:</strong> ${drawCount} 回
      `;
    }
  }

  function scheduleRender(forcePresent = false): void {
    if (forcePresent) {
      pendingForcePresent = true;
    }
    if (pendingRafId !== 0) return;
    pendingRafId = requestAnimationFrame(() => {
      pendingRafId = 0;
      const force = pendingForcePresent;
      pendingForcePresent = false;
      present(force);
    });
  }

  // VRAMへの書き込みを検知して自動で描画をスケジュール
  renderer.onDirty = () => scheduleRender(false);

  // URLハッシュ変更（ブラウザの戻る／進む）に対応
  window.addEventListener('hashchange', () => {
    const next = resolvePageFromUrl();
    if (next !== activePageName) {
      switchPage(next, false);
    }
  });

  // URLから初期ページを判定して起動
  switchPage(resolvePageFromUrl(), false);
});
