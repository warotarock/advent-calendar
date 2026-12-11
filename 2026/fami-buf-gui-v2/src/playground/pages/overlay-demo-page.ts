import {
  COLOR,
  FamiCommander,
  type FrameBufferRenderer,
} from '../../lib';
import { BasePlaygroundPage } from './page-interface';

type FrameStyleKey = 'rounded' | 'square' | 'double';
const FRAME_STYLES: readonly FrameStyleKey[] = ['rounded', 'square', 'double'];
const HUD_BASE_COLORS: readonly { label: string; color: number }[] = [
  { label: 'くろ', color: COLOR.BLACK },
  { label: 'こん', color: COLOR.DARK_BLUE },
  { label: 'みどり', color: COLOR.GREEN },
];

/**
 * 透明・半透明パレットを用いたゲーム画面上オーバーレイ UI デモページ
 */
export class OverlayDemoPage extends BasePlaygroundPage {
  private renderer: FrameBufferRenderer | null = null;
  private bgRafId = 0;
  private bgTime = 0;

  mount(renderer: FrameBufferRenderer): void {
    this.renderer = renderer;
    this.commander = new FamiCommander(renderer, {
      screenBgColor: COLOR.TRANSPARENT,
    });

    const alphaPercent = this.commander.state(70);
    const styleIdx = this.commander.state(0);
    const hudColorIdx = this.commander.state(0);

    const hudBgColor = this.commander.state(
      renderer.registerColor(HUD_BASE_COLORS[hudColorIdx()].color, alphaPercent() / 100)
    );
    const menuBgColorIndex = renderer.registerColor(
      COLOR.DARK_BLUE,
      Math.max(0.15, (alphaPercent() - 15) / 100)
    );

    const frameStyle = () => FRAME_STYLES[styleIdx()];

    const applyAlpha = () => {
      const a = alphaPercent() / 100;
      renderer.updateColorAlpha(hudBgColor(), a);
      renderer.updateColorAlpha(menuBgColorIndex, Math.max(0, a - 0.15));
    };

    const cycleFrameStyle = () => {
      styleIdx.update((prev) => (prev + 1) % FRAME_STYLES.length);
    };

    const cycleHudColor = () => {
      hudColorIdx.update((prev) => (prev + 1) % HUD_BASE_COLORS.length);
      const nextColor = renderer.registerColor(
        HUD_BASE_COLORS[hudColorIdx()].color,
        alphaPercent() / 100
      );
      const prevColor = hudBgColor();
      hudBgColor.set(nextColor);
      renderer.unregisterColor(prevColor);
    };

    this.commander.mount([
      // 左上: 角丸＋半透明黒背景の HUD ウィンドウ
      {
        type: 'frame', id: 'hudFrame', x: 1, y: 1, width: 15, height: 7,
        style: frameStyle, color: COLOR.WHITE, background: hudBgColor,
        children: [
          { type: 'text', x: 1, y: 1, color: COLOR.YELLOW, text: 'ゆうしゃ LV12' },
          { type: 'text', x: 1, y: 3, color: COLOR.WHITE, text: () => `HP 128/140` },
          {
            type: 'text', x: 1, y: 5, color: COLOR.SKY_BLUE,
            text: () => `α:${alphaPercent()}% ${HUD_BASE_COLORS[hudColorIdx()].label}`,
          },
        ],
      },
      // 右上: 不透明度スライダー
      {
        type: 'frame', id: 'alphaFrame', x: 16, y: 1, width: 15, height: 7,
        style: frameStyle, color: COLOR.WHITE, background: hudBgColor,
        children: [
          { type: 'text', x: 1, y: 1, color: COLOR.WHITE, text: 'ふとうめいど' },
          {
            type: 'slider', id: 'alphaSlider', x: 1, y: 3,
            value: alphaPercent,
            onChange: (val) => {
              alphaPercent.set(val);
              applyAlpha();
            },
            options: { min: 0, max: 100, step: 5, trackWidth: 8, showValue: true },
          },
          { type: 'text', x: 1, y: 5, color: COLOR.LIGHT_GRAY, text: () => `わく:${frameStyle()}` },
        ],
      },
      // 左下: 半透明紺背景のメニュー
      {
        type: 'frame', id: 'menuFrame', x: 1, y: 20, width: 18, height: 9,
        style: frameStyle, color: COLOR.WHITE, background: menuBgColorIndex,
        children: [
          {
            type: 'menu', id: 'mainMenu', x: 1, y: 1, focused: true,
            items: [
              { id: 'popup', label: 'ポップアップ', onSelect: () => this.openOverlayPopup() },
              { id: 'style', label: 'わくスタイル', onSelect: cycleFrameStyle },
              { id: 'color', label: 'はいけい色', onSelect: cycleHudColor },
            ],
            options: { columns: 1, columnWidth: 16, rowSpacing: 2 },
          },
        ],
      },
    ]);

    this.commander.clearScreen(COLOR.TRANSPARENT);
    this.startBackgroundLoop();
  }

  /**
   * pushLayer 内で ctx.registerColor を使い、閉じると自動で色スロットが解放されるモーダル例
   */
  private openOverlayPopup(): void {
    if (!this.commander) return;

    const layer = this.commander.pushLayer({
      type: 'frame', x: 5, y: 9, width: 22, height: 10,
      style: 'rounded', color: COLOR.YELLOW, background: COLOR.BLACK,
      onMount: (ctx) => {
        // レイヤー専用の 80% 半透明紺色を登録（閉じると自動解放）
        const popupBg = ctx.registerColor(COLOR.DARK_BLUE, 0.8);
        ctx.node.setColors(COLOR.YELLOW, popupBg);
      },
      children: [
        { type: 'text', x: 1, y: 1, color: COLOR.WHITE, text: `せんよう色です` },
        {
          type: 'text', x: 1, y: 3, color: COLOR.SKY_BLUE,
          text: 'とじると色スロットをかいほうします',
          maxWidth: 20, lineHeight: 2,
        },
        {
          type: 'menu', x: 1, y: 7,
          items: [{ id: 'close', label: 'とじる (Esc/Enter)', onSelect: () => layer.close() }],
          options: { columns: 1, columnWidth: 20, rowSpacing: 1 },
        },
      ],
    });
  }

  private startBackgroundLoop(): void {
    const bgCanvas = document.getElementById('bg-canvas') as HTMLCanvasElement | null;
    if (!bgCanvas) return;
    const bgCtx = bgCanvas.getContext('2d');
    if (!bgCtx) return;

    bgCanvas.width = 256;
    bgCanvas.height = 240;

    const renderBg = () => {
      this.bgTime += 0.02;
      const t = this.bgTime;

      // 空グラデーション
      bgCtx.fillStyle = '#1e3a8a';
      bgCtx.fillRect(0, 0, 256, 120);
      bgCtx.fillStyle = '#2563eb';
      bgCtx.fillRect(0, 60, 256, 60);

      // 流れる雲
      bgCtx.fillStyle = '#dbeafe';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 78 + t * 24) % 300) - 40;
        const cy = 22 + (i % 2) * 26;
        bgCtx.fillRect(Math.floor(cx), cy, 34, 10);
        bgCtx.fillRect(Math.floor(cx) + 6, cy - 6, 20, 8);
      }

      // 遠景の山
      bgCtx.fillStyle = '#166534';
      for (let i = 0; i < 6; i++) {
        const mx = ((i * 64 - t * 12) % 384 + 384) % 384 - 64;
        bgCtx.beginPath();
        bgCtx.moveTo(mx, 120);
        bgCtx.lineTo(mx + 32, 76);
        bgCtx.lineTo(mx + 64, 120);
        bgCtx.closePath();
        bgCtx.fill();
      }

      // スクロールする地面タイル
      const scrollX = Math.floor(t * 40) % 16;
      for (let y = 120; y < 240; y += 16) {
        for (let x = -16; x < 272; x += 16) {
          const isEven = (((x + 16) / 16 + (y - 120) / 16) & 1) === 0;
          bgCtx.fillStyle = y >= 152 && y < 184 ? (isEven ? '#b45309' : '#92400e') : isEven ? '#15803d' : '#166534';
          bgCtx.fillRect(x - scrollX, y, 16, 16);
        }
      }

      // 画面中央を歩くドット風キャラクター
      const heroX = 128 + Math.floor(Math.sin(t * 1.4) * 56);
      const heroY = 148 + (Math.floor(t * 8) % 2 === 0 ? 0 : -2);
      bgCtx.fillStyle = '#0f172a';
      bgCtx.fillRect(heroX - 1, heroY + 14, 14, 4);
      bgCtx.fillStyle = '#facc15';
      bgCtx.fillRect(heroX, heroY, 12, 14);
      bgCtx.fillStyle = '#ef4444';
      bgCtx.fillRect(heroX + 2, heroY + 2, 8, 5);
      bgCtx.fillStyle = '#ffffff';
      bgCtx.fillRect(heroX + 3, heroY + 4, 2, 2);
      bgCtx.fillRect(heroX + 7, heroY + 4, 2, 2);

      this.bgRafId = requestAnimationFrame(renderBg);
    };

    this.bgRafId = requestAnimationFrame(renderBg);
  }

  unmount(): void {
    if (this.bgRafId !== 0) {
      cancelAnimationFrame(this.bgRafId);
      this.bgRafId = 0;
    }
    super.unmount();
    this.renderer?.resetCustomColors();
    this.renderer = null;
  }
}
