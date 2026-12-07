import {
  FrameBufferRenderer,
  FamiCommander,
  FRAME_PRESETS,
  COLOR,
  type FrameNode,
  type TextNode,
  type FamiCommanderOptions,
} from '../../lib';
import { BasePlaygroundPage } from './page-interface';

/**
 * 既存の枠・フォント・リアルタイムテキスト入力のテスト用画面
 */
export class TestPage extends BasePlaygroundPage {
  private dialogNode!: FrameNode;
  private dialogTextNode!: TextNode;
  private statusLeftNode!: FrameNode;

  private cleanups: Array<() => void> = [];

  mount(renderer: FrameBufferRenderer): void {
    const commanderOptions: FamiCommanderOptions = {
      font: {
        halfWidthFont: "bold 14px 'Courier New', monospace",
        fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
      },
      screenBgColor: COLOR.DARK_BLUE,
      frameDefaultBgColor: COLOR.BLACK,
      defaultFgColor: COLOR.WHITE,
    };

    this.commander = new FamiCommander(renderer, commanderOptions);

    const textInput = document.getElementById('text-input') as HTMLTextAreaElement | null;
    const initialText =
      textInput?.value ?? '勇者は伝説の剣を手に入れた！\nまばゆい光があたりをつつみこむ。';

    const ui = this.commander.mount([
      {
        type: 'frame', id: 'dialog', x: 2, y: 2, w: 28, h: 9, style: 'rounded',
        children: [
          { type: 'text', id: 'dialogText', x: 2, y: 1, maxWidth: 24, lineSpacing: 2, text: initialText, fg: COLOR.YELLOW },
        ],
      },
      {
        type: 'frame', id: 'statusLeft', x: 2, y: 12, w: 13, h: 14, style: 'square',
        children: [
          { type: 'text', x: 2, y: 2, text: 'LV 25\nHP 128\nMP  45', fg: COLOR.WHITE },
        ],
      },
      {
        type: 'frame', x: 16, y: 12, w: 14, h: 14, style: 'double',
        children: [
          { type: 'text', x: 2, y: 2, text: '攻撃 98\n防御 74\n速さ 52', fg: COLOR.BRIGHT_GREEN },
          {
            type: 'text', x: 1, y: 8, text: '>', fg: COLOR.BRIGHT_RED,
            onMount: (ctx) => {
              let x = 1;
              let dir = 1;
              ctx.addTicker(200, () => {
                x += dir;
                if (x >= 6 || x <= 1) dir = -dir;
                ctx.node.setPosition(x, 8);
              });
            },
          },
        ],
      },
    ]);

    this.dialogNode = ui.dialog;
    this.dialogTextNode = ui.dialogText;
    this.statusLeftNode = ui.statusLeft;

    // UIイベントの接続
    const toggleLeftFrameBtn = document.getElementById('toggle-left-frame');
    if (toggleLeftFrameBtn) {
      const onClick = () => {
        this.statusLeftNode.setVisible(!this.statusLeftNode.visible);
        this.commander.update();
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
        this.dialogNode.setPattern(pattern);
        this.commander.update();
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
        this.commander.update();
      };
      fontSelect.addEventListener('change', onChange);
      this.cleanups.push(() => fontSelect.removeEventListener('change', onChange));
    }

    if (textInput) {
      const onInput = () => {
        this.dialogTextNode.setText(textInput.value);
        this.commander.update();
      };
      textInput.addEventListener('input', onInput);
      this.cleanups.push(() => textInput.removeEventListener('input', onInput));
    }

    this.commander.clearScreen(COLOR.DARK_BLUE);
    this.commander.update();
  }

  override unmount(): void {
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups = [];
    super.unmount();
  }
}
