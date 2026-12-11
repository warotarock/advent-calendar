import {
  FrameBufferRenderer,
  FamiCommander,
  FontGlyphCache,
  NES_PALETTE_RGBA,
  COLOR,
  renderSingleLine,
} from '../../lib';

export type BenchmarkCategoryId = 'flush' | 'putImageData' | 'commander' | 'text';

export interface BenchmarkRow {
  categoryId: BenchmarkCategoryId;
  categoryTitle: string;
  scenario: string;
  method: string;
  isBaseline: boolean;
  avgUs: number;
  fps: number;
  speedup: number;
  dirtyBlocks: number | null;
  iterations: number;
}

export interface BenchmarkProgress {
  current: number;
  total: number;
  label: string;
}

export interface BenchmarkRunOptions {
  categories: readonly BenchmarkCategoryId[];
  iterations: number;
  warmupIterations?: number;
  isCancelled: () => boolean;
  onProgress?: (progress: BenchmarkProgress) => void;
  onRowComplete?: (row: BenchmarkRow) => void;
}

interface BenchmarkCaseDef {
  categoryId: BenchmarkCategoryId;
  categoryTitle: string;
  scenario: string;
  method: string;
  isBaseline: boolean;
  run: (
    iterations: number,
    warmup: number
  ) => { totalMs: number; dirtyBlocks: number | null; actualIterations?: number };
}

function createOffscreenContext(width = 256, height = 240): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create offscreen 2D context for benchmark');
  }
  return { canvas, ctx };
}

/**
 * 指定ブロック矩形領域のVRAMに色を書き込む（ベンチマーク用共通ミューテーション）
 */
function writeBlockRectToVram(
  vram: Uint8Array,
  width: number,
  startBx: number,
  startBy: number,
  wBlocks: number,
  hBlocks: number,
  colorIndex: number
): void {
  const startX = startBx * 8;
  const endX = (startBx + wBlocks) * 8;
  const startY = startBy * 8;
  const endY = (startBy + hBlocks) * 8;
  const col = colorIndex & 0x3f;
  for (let y = startY; y < endY; y++) {
    const rowOffset = y * width;
    vram.fill(col, rowOffset + startX, rowOffset + endX);
  }
}

/**
 * ナイーブ全画面変換（差分スキップなし・毎回61,440px全変換）
 */
function naiveFullConvert(vram: Uint8Array, out: Uint32Array): number {
  const pal = NES_PALETTE_RGBA;
  const len = vram.length;
  for (let i = 0; i < len; i++) {
    out[i] = pal[vram[i]];
  }
  return 960;
}

/**
 * 8x8ブロック差分（1byteずつ比較）
 */
function byteDiffFlush(
  vram: Uint8Array,
  prev: Uint8Array,
  out: Uint32Array,
  width: number,
  blocksX: number,
  blocksY: number
): number {
  const pal = NES_PALETTE_RGBA;
  let dirtyCount = 0;

  for (let by = 0; by < blocksY; by++) {
    const startY = by * 8;
    for (let bx = 0; bx < blocksX; bx++) {
      const startX = bx * 8;
      let isDirty = false;

      for (let dy = 0; dy < 8; dy++) {
        const rowOffset = (startY + dy) * width + startX;
        for (let dx = 0; dx < 8; dx++) {
          if (vram[rowOffset + dx] !== prev[rowOffset + dx]) {
            isDirty = true;
            break;
          }
        }
        if (isDirty) break;
      }

      if (isDirty) {
        dirtyCount++;
        for (let dy = 0; dy < 8; dy++) {
          const rowOffset = (startY + dy) * width + startX;
          for (let dx = 0; dx < 8; dx++) {
            const pIdx = rowOffset + dx;
            const c = vram[pIdx];
            prev[pIdx] = c;
            out[pIdx] = pal[c];
          }
        }
      }
    }
  }
  return dirtyCount;
}

function buildFlushCases(): BenchmarkCaseDef[] {
  const categoryId: BenchmarkCategoryId = 'flush';
  const categoryTitle = '1. flush() 差分検出・パレット変換';
  const cases: BenchmarkCaseDef[] = [];

  const scenarios = [
    { label: '静止 (0%)', bx: 0, by: 0, w: 0, h: 0 },
    { label: '局所更新 (約2% / 20blk)', bx: 2, by: 2, w: 5, h: 4 },
    { label: '中規模更新 (約20% / 192blk)', bx: 2, by: 16, w: 24, h: 8 },
    { label: '全画面更新 (100% / 960blk)', bx: 0, by: 0, w: 32, h: 30 },
  ];

  for (const sc of scenarios) {
    // 基準: ナイーブ全画面変換
    cases.push({
      categoryId,
      categoryTitle,
      scenario: sc.label,
      method: 'ナイーブ全画面変換 (基準)',
      isBaseline: true,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const vram = new Uint8Array(256 * 240);
        const imageData = ctx.createImageData(256, 240);
        const out = new Uint32Array(imageData.data.buffer);
        vram.fill(COLOR.BLACK);
        let sink = 0;

        const step = (i: number) => {
          if (sc.w > 0 && sc.h > 0) {
            writeBlockRectToVram(vram, 256, sc.bx, sc.by, sc.w, sc.h, (i & 1) === 0 ? COLOR.BLUE : COLOR.RED);
          }
          sink += naiveFullConvert(vram, out);
        };

        for (let i = 0; i < warmup; i++) step(i);
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) step(i);
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: Math.round(sink / Math.max(1, iterations + warmup)) };
      },
    });

    // 8x8 1byte比較
    cases.push({
      categoryId,
      categoryTitle,
      scenario: sc.label,
      method: '8x8差分 (1byte比較)',
      isBaseline: false,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const vram = new Uint8Array(256 * 240);
        const prev = new Uint8Array(256 * 240);
        const imageData = ctx.createImageData(256, 240);
        const out = new Uint32Array(imageData.data.buffer);
        vram.fill(COLOR.BLACK);
        prev.fill(COLOR.BLACK);
        let lastDirty = 0;

        const step = (i: number) => {
          if (sc.w > 0 && sc.h > 0) {
            writeBlockRectToVram(vram, 256, sc.bx, sc.by, sc.w, sc.h, (i & 1) === 0 ? COLOR.BLUE : COLOR.RED);
          }
          lastDirty = byteDiffFlush(vram, prev, out, 256, 32, 30);
        };

        for (let i = 0; i < warmup; i++) step(i);
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) step(i);
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: lastDirty };
      },
    });

    // 現行 FrameBufferRenderer.flush() (32bitワード比較)
    cases.push({
      categoryId,
      categoryTitle,
      scenario: sc.label,
      method:
        sc.w === 0
          ? '現行32bit比較 (同値書込走査)'
          : '現行32bit比較 (Uint32Array)',
      isBaseline: false,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const renderer = new FrameBufferRenderer(ctx, 256, 240);
        renderer.clear(COLOR.BLACK);
        renderer.flush(false);
        const vram = renderer.getVram();
        let lastDirty = 0;

        const step = (i: number) => {
          if (sc.w > 0 && sc.h > 0) {
            writeBlockRectToVram(vram, 256, sc.bx, sc.by, sc.w, sc.h, (i & 1) === 0 ? COLOR.BLUE : COLOR.RED);
            renderer.setPixel(sc.bx * 8, sc.by * 8, (i & 1) === 0 ? COLOR.BLUE : COLOR.RED);
          } else {
            // 同値書き込みで hasPendingWrites のみ立て、差分走査の純粋コストを計測
            renderer.setPixel(0, 0, vram[0]);
          }
          lastDirty = renderer.flush(false).dirtyBlocks;
        };

        for (let i = 0; i < warmup; i++) step(i);
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) step(i);
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: lastDirty };
      },
    });

    // 静止シナリオのみ: hasPendingWrites 早期リターン
    if (sc.w === 0) {
      cases.push({
        categoryId,
        categoryTitle,
        scenario: sc.label,
        method: '現行・未書込早期リターン',
        isBaseline: false,
        run: (iterations, warmup) => {
          const { ctx } = createOffscreenContext();
          const renderer = new FrameBufferRenderer(ctx, 256, 240);
          renderer.clear(COLOR.BLACK);
          renderer.flush(false);
          let lastDirty = 0;

          for (let i = 0; i < warmup; i++) {
            lastDirty = renderer.flush(false).dirtyBlocks;
          }
          const t0 = performance.now();
          for (let i = 0; i < iterations; i++) {
            lastDirty = renderer.flush(false).dirtyBlocks;
          }
          const totalMs = performance.now() - t0;
          return { totalMs, dirtyBlocks: lastDirty };
        },
      });
    }
  }

  return cases;
}

function buildPutImageDataCases(): BenchmarkCaseDef[] {
  const categoryId: BenchmarkCategoryId = 'putImageData';
  const categoryTitle = '2. Canvas転送 (putImageData)';
  const cases: BenchmarkCaseDef[] = [];

  const scenarios = [
    { label: '局所更新 (40x32px / 20blk)', x: 16, y: 16, w: 40, h: 32, blocks: 20 },
    { label: '中規模更新 (192x64px / 192blk)', x: 16, y: 128, w: 192, h: 64, blocks: 192 },
    { label: '全画面更新 (256x240px / 960blk)', x: 0, y: 0, w: 256, h: 240, blocks: 960 },
  ];

  for (const sc of scenarios) {
    cases.push({
      categoryId,
      categoryTitle,
      scenario: sc.label,
      method: '全画面 putImageData (現行)',
      isBaseline: true,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const imageData = ctx.createImageData(256, 240);
        const buf = new Uint32Array(imageData.data.buffer);
        buf.fill(NES_PALETTE_RGBA[COLOR.DARK_BLUE]);

        for (let i = 0; i < warmup; i++) {
          ctx.putImageData(imageData, 0, 0);
        }
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) {
          ctx.putImageData(imageData, 0, 0);
        }
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: sc.blocks };
      },
    });

    cases.push({
      categoryId,
      categoryTitle,
      scenario: sc.label,
      method: 'ダーティ矩形のみ putImageData',
      isBaseline: false,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const imageData = ctx.createImageData(256, 240);
        const buf = new Uint32Array(imageData.data.buffer);
        buf.fill(NES_PALETTE_RGBA[COLOR.DARK_BLUE]);

        for (let i = 0; i < warmup; i++) {
          ctx.putImageData(imageData, 0, 0, sc.x, sc.y, sc.w, sc.h);
        }
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) {
          ctx.putImageData(imageData, 0, 0, sc.x, sc.y, sc.w, sc.h);
        }
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: sc.blocks };
      },
    });
  }

  return cases;
}

function buildCommanderCases(): BenchmarkCaseDef[] {
  const categoryId: BenchmarkCategoryId = 'commander';
  const categoryTitle = '3. FamiCommander UIツリー更新';
  const scenario = 'RPG風画面でカーソル1段移動';

  const setupCommander = () => {
    const { ctx } = createOffscreenContext();
    const renderer = new FrameBufferRenderer(ctx, 256, 240);
    const commander = new FamiCommander(renderer, { screenBgColor: COLOR.BLACK });
    const mounted = commander.mount([
      {
        type: 'frame',
        x: 1,
        y: 1,
        width: 14,
        height: 12,
        style: 'rounded',
        children: [
          {
            type: 'menu',
            id: 'cmdMenu',
            x: 2,
            y: 2,
            items: [
              { id: 'talk', label: 'はなす' },
              { id: 'spell', label: 'じゅもん' },
              { id: 'status', label: 'つよさ' },
              { id: 'item', label: 'どうぐ' },
            ],
          },
        ],
      },
      {
        type: 'frame',
        x: 16,
        y: 1,
        width: 15,
        height: 12,
        style: 'double',
        children: [
          { type: 'text', x: 2, y: 2, text: 'ゆうしゃ Lv.12' },
          { type: 'text', x: 2, y: 5, text: 'HP  120 / 120' },
          { type: 'text', x: 2, y: 8, text: 'MP   48 /  50' },
        ],
      },
      {
        type: 'frame',
        x: 1,
        y: 15,
        width: 30,
        height: 14,
        style: 'rounded',
        children: [
          {
            type: 'text',
            x: 2,
            y: 2,
            maxWidth: 26,
            text: 'コマンドをえらんでください。\nダーティノードのみ再描画します。',
          },
        ],
      },
    ] as const);
    commander.update();
    renderer.flush(false);
    return { renderer, commander, menu: mounted.cmdMenu };
  };

  return [
    {
      categoryId,
      categoryTitle,
      scenario,
      method: '毎回全ノード再描画 (基準)',
      isBaseline: true,
      run: (iterations, warmup) => {
        const { renderer, commander, menu } = setupCommander();
        let lastDirty = 0;
        const step = () => {
          menu.moveCursor(0, 1);
          commander.markAllDirty();
          commander.update();
          lastDirty = renderer.flush(false).dirtyBlocks;
        };
        for (let i = 0; i < warmup; i++) step();
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) step();
        const totalMs = performance.now() - t0;
        commander.dispose();
        return { totalMs, dirtyBlocks: lastDirty };
      },
    },
    {
      categoryId,
      categoryTitle,
      scenario,
      method: 'ダーティノードのみ更新 (現行)',
      isBaseline: false,
      run: (iterations, warmup) => {
        const { renderer, commander, menu } = setupCommander();
        let lastDirty = 0;
        const step = () => {
          menu.moveCursor(0, 1);
          commander.update();
          lastDirty = renderer.flush(false).dirtyBlocks;
        };
        for (let i = 0; i < warmup; i++) step();
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) step();
        const totalMs = performance.now() - t0;
        commander.dispose();
        return { totalMs, dirtyBlocks: lastDirty };
      },
    },
  ];
}

/**
 * キャッシュを使わずに1文字ずつオフスクリーンCanvasでラスタライズし、直接VRAMへ書き込む（比較用ベースライン）
 */
function renderSingleLineUncached(
  renderer: FrameBufferRenderer,
  offscreenCtx: CanvasRenderingContext2D,
  startBx: number,
  startBy: number,
  text: string,
  fgColor: number,
  bgColor: number | null,
  maxWidthBlocks: number
): number {
  const vram = renderer.getVram();
  const vramWidth = renderer.width;
  const fg = fgColor & 0x3f;
  const bg = bgColor !== null ? bgColor & 0x3f : null;
  let curBx = startBx;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\n') break;
    const isFullWidth = char.charCodeAt(0) > 0x7f;
    const widthBlocks = isFullWidth ? 2 : 1;
    const width = isFullWidth ? 16 : 8;
    const height = 16;

    if (curBx - startBx + widthBlocks > maxWidthBlocks) break;

    offscreenCtx.fillStyle = '#000000';
    offscreenCtx.fillRect(0, 0, width, height);
    offscreenCtx.fillStyle = '#ffffff';
    offscreenCtx.font = isFullWidth ? '16px "MS Gothic", monospace' : '15px "MS Gothic", monospace';
    offscreenCtx.textBaseline = 'middle';
    offscreenCtx.textAlign = 'center';
    offscreenCtx.fillText(char, width / 2, height / 2);

    const data = offscreenCtx.getImageData(0, 0, width, height).data;
    const basePx = curBx * 8;
    const basePy = startBy * 8;
    for (let py = 0; py < height; py++) {
      const vramRow = (basePy + py) * vramWidth + basePx;
      const dataRow = py * width;
      for (let px = 0; px < width; px++) {
        if (data[(dataRow + px) * 4] > 100) {
          vram[vramRow + px] = fg;
        } else if (bg !== null) {
          vram[vramRow + px] = bg;
        }
      }
    }
    curBx += widthBlocks;
  }
  return curBx - startBx;
}

function buildTextCases(): BenchmarkCaseDef[] {
  const categoryId: BenchmarkCategoryId = 'text';
  const categoryTitle = '4. 文字描画 (キャッシュなし vs FontGlyphCache)';
  const scenario = '日英混在テキスト (22文字)';
  const sampleA = '勇者は剣をふりおろした！ HP:120';
  const sampleB = 'まものが現れた！       HP:098';

  return [
    {
      categoryId,
      categoryTitle,
      scenario,
      method: 'キャッシュなし (毎回fillText+getImageData / 基準)',
      isBaseline: true,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const renderer = new FrameBufferRenderer(ctx, 256, 240);
        const glyphCanvas = document.createElement('canvas');
        glyphCanvas.width = 32;
        glyphCanvas.height = 32;
        const glyphCtx = glyphCanvas.getContext('2d', { willReadFrequently: true });
        if (!glyphCtx) throw new Error('Failed to create glyph 2D context');

        renderer.clear(COLOR.BLACK);
        renderer.flush(false);

        // キャッシュなしは1回あたり数百μs〜数msかかるため、UIブロック防止のため上限500回で平均計測
        const effWarmup = Math.min(warmup, 20);
        const effIterations = Math.min(iterations, 500);
        let sink = 0;

        const step = (i: number) => {
          sink += renderSingleLineUncached(
            renderer,
            glyphCtx,
            1,
            2,
            (i & 1) === 0 ? sampleA : sampleB,
            COLOR.WHITE,
            COLOR.BLACK,
            30
          );
        };

        for (let i = 0; i < effWarmup; i++) step(i);
        const t0 = performance.now();
        for (let i = 0; i < effIterations; i++) step(i);
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: sink > 0 ? 57 : 0, actualIterations: effIterations };
      },
    },
    {
      categoryId,
      categoryTitle,
      scenario,
      method: 'FontGlyphCache (VRAM転送のみ)',
      isBaseline: false,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const renderer = new FrameBufferRenderer(ctx, 256, 240);
        const fontCache = new FontGlyphCache();
        renderer.clear(COLOR.BLACK);
        renderer.flush(false);
        let sink = 0;

        const step = (i: number) => {
          sink += renderSingleLine(
            renderer,
            fontCache,
            1,
            2,
            (i & 1) === 0 ? sampleA : sampleB,
            COLOR.WHITE,
            COLOR.BLACK,
            30
          );
        };

        for (let i = 0; i < warmup; i++) step(i);
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) step(i);
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: sink > 0 ? 57 : 0 };
      },
    },
    {
      categoryId,
      categoryTitle,
      scenario,
      method: 'FontGlyphCache (VRAM転送+flush)',
      isBaseline: false,
      run: (iterations, warmup) => {
        const { ctx } = createOffscreenContext();
        const renderer = new FrameBufferRenderer(ctx, 256, 240);
        const fontCache = new FontGlyphCache();
        renderer.clear(COLOR.BLACK);
        renderer.flush(false);
        let lastDirty = 0;

        const step = (i: number) => {
          renderSingleLine(
            renderer,
            fontCache,
            1,
            2,
            (i & 1) === 0 ? sampleA : sampleB,
            COLOR.WHITE,
            COLOR.BLACK,
            30
          );
          lastDirty = renderer.flush(false).dirtyBlocks;
        };

        for (let i = 0; i < warmup; i++) step(i);
        const t0 = performance.now();
        for (let i = 0; i < iterations; i++) step(i);
        const totalMs = performance.now() - t0;
        return { totalMs, dirtyBlocks: lastDirty };
      },
    },
  ];
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function runBenchmarkSuite(options: BenchmarkRunOptions): Promise<BenchmarkRow[]> {
  const { categories, iterations, warmupIterations = 200, isCancelled, onProgress, onRowComplete } = options;

  const allCases: BenchmarkCaseDef[] = [];
  if (categories.includes('flush')) allCases.push(...buildFlushCases());
  if (categories.includes('putImageData')) allCases.push(...buildPutImageDataCases());
  if (categories.includes('commander')) allCases.push(...buildCommanderCases());
  if (categories.includes('text')) allCases.push(...buildTextCases());

  const results: BenchmarkRow[] = [];
  const baselineByKey = new Map<string, number>();

  for (let i = 0; i < allCases.length; i++) {
    if (isCancelled()) break;

    const c = allCases[i];
    onProgress?.({
      current: i + 1,
      total: allCases.length,
      label: `${c.scenario} / ${c.method}`,
    });
    await yieldToUi();
    if (isCancelled()) break;

    const { totalMs, dirtyBlocks, actualIterations } = c.run(iterations, warmupIterations);
    const usedIterations = actualIterations ?? iterations;
    const avgUs = (totalMs * 1000) / Math.max(1, usedIterations);
    const fps = avgUs > 0 ? 1_000_000 / avgUs : Infinity;
    const key = `${c.categoryId}::${c.scenario}`;

    if (c.isBaseline) {
      baselineByKey.set(key, avgUs);
    }
    const baseUs = baselineByKey.get(key) ?? avgUs;
    const speedup = avgUs > 0 ? baseUs / avgUs : Infinity;

    const row: BenchmarkRow = {
      categoryId: c.categoryId,
      categoryTitle: c.categoryTitle,
      scenario: c.scenario,
      method: c.method,
      isBaseline: c.isBaseline,
      avgUs,
      fps,
      speedup,
      dirtyBlocks,
      iterations,
    };
    results.push(row);
    onRowComplete?.(row);
  }

  return results;
}

export function formatBenchmarkMarkdown(rows: readonly BenchmarkRow[]): string {
  if (rows.length === 0) return '';
  const lines: string[] = [
    `# Fami 描画ベンチマーク結果 (${rows[0].iterations.toLocaleString()} 回平均)`,
    '',
    '| カテゴリ | シナリオ | 方式 | 平均 (μs/frame) | FPS換算 | 基準比 | ダーティblk |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
  ];

  for (const r of rows) {
    const fpsText = Number.isFinite(r.fps) ? Math.round(r.fps).toLocaleString() : '∞';
    const speedupText = r.isBaseline
      ? '1.00x (基準)'
      : Number.isFinite(r.speedup)
      ? `${r.speedup.toFixed(2)}x`
      : '∞';
    const dirtyText = r.dirtyBlocks !== null ? String(r.dirtyBlocks) : '-';
    lines.push(
      `| ${r.categoryTitle} | ${r.scenario} | ${r.method} | ${r.avgUs.toFixed(2)} | ${fpsText} | ${speedupText} | ${dirtyText} |`
    );
  }

  return lines.join('\n');
}
