import {
  FrameBufferRenderer,
  FamiCommander,
  UiNode,
  COLOR,
  type UiState,
} from '../../lib';
import { BasePlaygroundPage } from './page-interface';
import {
  runBenchmarkSuite,
  formatBenchmarkMarkdown,
  type BenchmarkCategoryId,
  type BenchmarkRow,
} from './benchmark-runner';

/**
 * 256x240画面上に進捗バーを描画する軽量カスタムノード
 */
class ProgressBarNode extends UiNode {
  private ratio = 0;

  constructor(id: string, x: number, y: number, width: number) {
    super(id, x, y, width, 1);
  }

  setRatio(ratio: number): void {
    const next = Math.max(0, Math.min(1, ratio));
    if (this.ratio !== next) {
      this.ratio = next;
      this.markDirty();
    }
  }

  render(renderer: FrameBufferRenderer): void {
    const pos = this.getAbsolutePos();
    const x = pos.x * 8;
    const y = pos.y * 8;
    const w = this.width * 8;
    const h = 8;

    renderer.fillRectPx(x, y, w, h, COLOR.DARK_GRAY);
    const fillW = Math.round((w - 2) * this.ratio);
    if (fillW > 0) {
      renderer.fillRectPx(x + 1, y + 1, fillW, h - 2, COLOR.BRIGHT_GREEN);
    }
    renderer.strokeRectPx(x, y, w, h, COLOR.WHITE);
  }
}

interface BenchmarkView {
  statusText: UiState<string>;
  progressLabel: UiState<string>;
  summaryLines: UiState<string>;
  progressBar: ProgressBarNode;
}

export class BenchmarkPage extends BasePlaygroundPage {
  private isRunning = false;
  private cancelled = false;
  private latestRows: BenchmarkRow[] = [];
  private cleanups: Array<() => void> = [];

  mount(renderer: FrameBufferRenderer): void {
    this.commander = new FamiCommander(renderer, {
      screenBgColor: COLOR.BLACK
    });

    const view: BenchmarkView = {
      statusText: this.commander.state('右パネルから実行してください'),
      progressLabel: this.commander.state('待機中'),
      summaryLines: this.commander.state(
        '計測結果がここに要約表示されます。\n詳細テーブルは下部に表示されます。'
      ),
      progressBar: new ProgressBarNode('benchBar', 2, 5, 26),
    };

    this.commander.mount([
      {
        type: 'frame', x: 1, y: 1, width: 30, height: 4, style: 'double',
        children: [
          { type: 'text', x: 2, y: 1, text: '描画ベンチマーク (256x240)', color: COLOR.YELLOW },
        ],
      },
      {
        type: 'frame', x: 1, y: 6, width: 30, height: 8, style: 'rounded',
        children: [
          { type: 'text', x: 2, y: 1, text: view.statusText, color: COLOR.SKY_BLUE, maxWidth: 26 },
          { type: 'text', x: 2, y: 3, text: view.progressLabel, color: COLOR.WHITE, maxWidth: 26 },
          { nodeof: view.progressBar },
        ],
      },
      {
        type: 'frame', x: 1, y: 15, width: 30, height: 14, style: 'rounded',
        children: [
          { type: 'text', x: 2, y: 1, text: 'ハイライト (基準比)', color: COLOR.YELLOW },
          { type: 'text', x: 2, y: 4, text: view.summaryLines, color: COLOR.WHITE, maxWidth: 26, maxHeight: 8 },
        ],
      },
    ] as const);

    this.commander.clearScreen();
    this.bindDomControls(view);
    this.renderTable();
  }

  override unmount(): void {
    this.cancelled = true;
    this.isRunning = false;
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
    super.unmount();
  }

  private bindDomControls(view: BenchmarkView): void {
    const runBtn = document.getElementById('bench-run') as HTMLButtonElement | null;
    const stopBtn = document.getElementById('bench-stop') as HTMLButtonElement | null;
    const copyBtn = document.getElementById('bench-copy') as HTMLButtonElement | null;

    const addListener = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | null,
      type: K,
      handler: (ev: HTMLElementEventMap[K]) => void
    ) => {
      if (!el) return;
      el.addEventListener(type, handler);
      this.cleanups.push(() => el.removeEventListener(type, handler));
    };

    addListener(runBtn, 'click', () => {
      void this.startBenchmark(view);
    });

    addListener(stopBtn, 'click', () => {
      if (this.isRunning) {
        this.cancelled = true;
        view.statusText.set('中断しています...');
      }
    });

    addListener(copyBtn, 'click', () => {
      const md = formatBenchmarkMarkdown(this.latestRows);
      if (!md) return;
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(md).then(() => {
          const orig = copyBtn?.textContent ?? 'Markdownコピー';
          if (copyBtn) {
            copyBtn.textContent = 'コピーしました！';
            setTimeout(() => {
              if (copyBtn) copyBtn.textContent = orig;
            }, 1500);
          }
        });
      }
    });

    this.updateButtonStates();
  }

  private getSelectedCategories(): BenchmarkCategoryId[] {
    const categories: BenchmarkCategoryId[] = [];
    const map: Array<[string, BenchmarkCategoryId]> = [
      ['bench-cat-flush', 'flush'],
      ['bench-cat-putimage', 'putImageData'],
      ['bench-cat-commander', 'commander'],
      ['bench-cat-text', 'text'],
    ];
    for (const [id, cat] of map) {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el || el.checked) {
        categories.push(cat);
      }
    }
    return categories;
  }

  private getIterations(): number {
    const sel = document.getElementById('bench-iterations') as HTMLSelectElement | null;
    const val = Number(sel?.value ?? 3000);
    return Number.isFinite(val) && val > 0 ? val : 3000;
  }

  private updateButtonStates(): void {
    const runBtn = document.getElementById('bench-run') as HTMLButtonElement | null;
    const stopBtn = document.getElementById('bench-stop') as HTMLButtonElement | null;
    const copyBtn = document.getElementById('bench-copy') as HTMLButtonElement | null;
    if (runBtn) runBtn.disabled = this.isRunning;
    if (stopBtn) stopBtn.disabled = !this.isRunning;
    if (copyBtn) copyBtn.disabled = this.isRunning || this.latestRows.length === 0;
  }

  private async startBenchmark(view: BenchmarkView): Promise<void> {
    if (this.isRunning) return;
    const categories = this.getSelectedCategories();
    if (categories.length === 0) {
      view.statusText.set('カテゴリを1つ以上選択してください');
      return;
    }

    const iterations = this.getIterations();
    this.isRunning = true;
    this.cancelled = false;
    this.latestRows = [];
    view.progressBar.setRatio(0);
    view.statusText.set(`計測中 (${iterations.toLocaleString()}回/項目)...`);
    view.progressLabel.set('準備中...');
    view.summaryLines.set('計測完了後に要約を表示します...');
    this.updateButtonStates();
    this.renderTable();

    const progressEl = document.getElementById('bench-progress');
    if (progressEl) progressEl.textContent = '計測開始...';

    try {
      await runBenchmarkSuite({
        categories,
        iterations,
        isCancelled: () => this.cancelled,
        onProgress: ({ current, total, label }) => {
          view.progressBar.setRatio((current - 1) / Math.max(1, total));
          view.progressLabel.set(`${current}/${total}: ${label}`);
          if (progressEl) progressEl.textContent = `${current}/${total} : ${label}`;
        },
        onRowComplete: (row) => {
          this.latestRows.push(row);
          this.renderTable();
        },
      });
    } finally {
      const wasCancelled = this.cancelled;
      this.isRunning = false;
      view.progressBar.setRatio(wasCancelled ? 0 : 1);
      view.statusText.set(wasCancelled ? '計測を中断しました' : `計測完了 (${this.latestRows.length}項目)`);
      view.progressLabel.set(wasCancelled ? '中断' : '完了');
      view.summaryLines.set(this.buildCanvasSummary());
      if (progressEl) {
        progressEl.textContent = wasCancelled
          ? '中断しました'
          : `完了 (${this.latestRows.length}項目 / ${iterations.toLocaleString()}回平均)`;
      }
      this.updateButtonStates();
    }
  }

  private buildCanvasSummary(): string {
    if (this.latestRows.length === 0) {
      return '結果がありません。';
    }
    const lines: string[] = [];

    const flushLocal = this.latestRows.find(
      (r) => r.categoryId === 'flush' && r.scenario.includes('2%') && r.method.includes('32bit')
    );
    if (flushLocal) {
      lines.push(`flush 2%更新 : ${flushLocal.speedup.toFixed(1)}x (${flushLocal.avgUs.toFixed(1)}us)`);
    }

    const flushIdle = this.latestRows.find(
      (r) => r.categoryId === 'flush' && r.method.includes('早期リターン')
    );
    if (flushIdle) {
      lines.push(`flush 静止時 : ${flushIdle.avgUs.toFixed(2)}us`);
    }

    const putLocal = this.latestRows.find(
      (r) => r.categoryId === 'putImageData' && r.scenario.includes('20blk') && !r.isBaseline
    );
    if (putLocal) {
      lines.push(`矩形putImage : ${putLocal.speedup.toFixed(1)}x (${putLocal.avgUs.toFixed(1)}us)`);
    }

    const cmdRow = this.latestRows.find((r) => r.categoryId === 'commander' && !r.isBaseline);
    if (cmdRow) {
      lines.push(`UIツリー差分 : ${cmdRow.speedup.toFixed(1)}x (${cmdRow.avgUs.toFixed(1)}us)`);
    }

    const textRow = this.latestRows.find((r) => r.categoryId === 'text' && !r.isBaseline);
    if (textRow) {
      lines.push(`文字ｷｬｯｼｭ    : ${textRow.speedup.toFixed(1)}x (${textRow.avgUs.toFixed(1)}us)`);
    }

    return lines.length > 0 ? lines.join('\n') : '下部の詳細テーブルを確認してください。';
  }

  private renderTable(): void {
    const tbody = document.getElementById('bench-results-body');
    const emptyMsg = document.getElementById('bench-empty-msg');
    if (!tbody) return;

    if (this.latestRows.length === 0) {
      tbody.innerHTML = '';
      emptyMsg?.classList.remove('hidden');
      return;
    }

    emptyMsg?.classList.add('hidden');
    let lastCategory = '';
    const html: string[] = [];

    for (const r of this.latestRows) {
      if (r.categoryTitle !== lastCategory) {
        lastCategory = r.categoryTitle;
        html.push(
          `<tr class="bench-cat-row"><td colspan="6">${escapeHtml(r.categoryTitle)}</td></tr>`
        );
      }
      const fpsText = Number.isFinite(r.fps) ? Math.round(r.fps).toLocaleString() : '∞';
      const speedupText = r.isBaseline
        ? '1.00x (基準)'
        : Number.isFinite(r.speedup)
        ? `${r.speedup.toFixed(2)}x`
        : '∞';
      const speedupClass =
        !r.isBaseline && r.speedup >= 1.5
          ? 'bench-fast'
          : !r.isBaseline && r.speedup < 0.95
          ? 'bench-slow'
          : '';
      const dirtyText = r.dirtyBlocks !== null ? String(r.dirtyBlocks) : '-';

      html.push(`
        <tr>
          <td>${escapeHtml(r.scenario)}</td>
          <td>${escapeHtml(r.method)}</td>
          <td class="num">${r.avgUs.toFixed(2)}</td>
          <td class="num">${fpsText}</td>
          <td class="num ${speedupClass}">${speedupText}</td>
          <td class="num">${dirtyText}</td>
        </tr>
      `);
    }

    tbody.innerHTML = html.join('');
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
