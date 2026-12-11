import {
  FrameBufferRenderer,
  FamiCommander,
  FRAME_PRESETS,
  COLOR,
} from '../../lib';
import { BasePlaygroundPage } from './page-interface';

/**
 * 既存の枠・フォント・リアルタイムテキスト入力のテスト用画面
 */
export class TestPage extends BasePlaygroundPage {
  private cleanups: Array<() => void> = [];

  mount(renderer: FrameBufferRenderer): void {
    this.commander = new FamiCommander(renderer, {
      font: {
        halfWidthFont: "bold 14px 'Courier New', monospace",
        fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
      },
      screenBgColor: COLOR.DARK_BLUE,
      frameDefaultBgColor: COLOR.BLACK,
      defaultFgColor: COLOR.WHITE,
    });

    const ui = this.commander.mount([
      {
        type: 'frame', id: 'dialog', x: 2, y: 2, width: 28, height: 9, style: 'rounded',
        children: [
          {
            type: 'text', id: 'dialogText', x: 2, y: 1, maxWidth: 24, lineHeight: 2,
            text: '勇者は伝説の剣を手に入れた。まばゆい光があたりをつつみこむ！', color: COLOR.YELLOW
          },
        ],
      },
      {
        type: 'frame', id: 'statusLeft', x: 2, y: 12, width: 13, height: 14, style: 'square',
        children: [
          { type: 'text', x: 2, y: 2, text: 'LV 25\nHP 128\nMP  45', color: COLOR.WHITE },
        ],
      },
      {
        type: 'frame', x: 16, y: 12, width: 14, height: 14, style: 'double',
        children: [
          { type: 'text', x: 2, y: 1, text: '攻撃 98\n防御 74\n速さ 52', color: COLOR.BRIGHT_GREEN },
          {
            type: 'text', x: 1, y: 8, text: '>', color: COLOR.BRIGHT_RED,
            onMount: (ctx) => {
              // 2秒ループで「>」の位置を左右に動かす
              const leftX = 2;
              const rightX = 7;
              let x = leftX;
              let dir = 1;
              ctx.addTicker(200, () => {
                x += dir;
                if (x >= rightX || x <= leftX) dir = -dir;
                ctx.node.setPosition(x, ctx.node.y);
              });
            },
          },
        ],
      },
    ]);

    // UIイベントの接続
    const toggleLeftFrameBtn = document.getElementById('toggle-left-frame');
    if (toggleLeftFrameBtn) {
      const onClick = () => {
        ui.statusLeft.setVisible(!ui.statusLeft.visible);
      };
      toggleLeftFrameBtn.addEventListener('click', onClick);
      this.cleanups.push(() => toggleLeftFrameBtn.removeEventListener('click', onClick));
    }

    const frameSelect = document.getElementById('frame-style') as HTMLSelectElement | null;
    if (frameSelect) {
      const onChange = () => {
        const style = frameSelect.value;
        const pattern =
          style === 'square'
            ? FRAME_PRESETS.square
            : style === 'double'
            ? FRAME_PRESETS.double
            : FRAME_PRESETS.rounded;
        ui.dialog.setPattern(pattern);
      };
      frameSelect.addEventListener('change', onChange);
      this.cleanups.push(() => frameSelect.removeEventListener('change', onChange));
    }

    const fontSelect = document.getElementById('font-select') as HTMLSelectElement | null;
    if (fontSelect) {
      const onChange = () => {
        const val = fontSelect.value;
        if (val === 'mincho') {
          this.commander.setDefaultFont({
            halfWidthFont: "bold 14px 'Times New Roman', serif",
            fullWidthFont: "bold 13px 'MS Mincho', 'Yu Mincho', serif",
          });
        } else if (val === 'meiryo') {
          this.commander.setDefaultFont({
            halfWidthFont: "bold 14px Arial, sans-serif",
            fullWidthFont: "bold 13px 'Meiryo', sans-serif",
          });
        } else {
          this.commander.setDefaultFont({
            halfWidthFont: "bold 14px 'Courier New', monospace",
            fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
          });
        }
      };
      fontSelect.addEventListener('change', onChange);
      this.cleanups.push(() => fontSelect.removeEventListener('change', onChange));
    }

    const textInput = document.getElementById('text-input') as HTMLTextAreaElement | null;
    if (textInput) {
      const onInput = () => {
        ui.dialogText.setText(textInput.value);
      };
      textInput.addEventListener('input', onInput);
      this.cleanups.push(() => textInput.removeEventListener('input', onInput));
    }

    this.commander.clearScreen(COLOR.DARK_BLUE);
  }

  override unmount(): void {
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups = [];
    super.unmount();
  }
}
