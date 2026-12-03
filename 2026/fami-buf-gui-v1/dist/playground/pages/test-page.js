import { FamiCommander, FRAME_PRESETS, COLOR, } from '../../lib/index.js';
/**
 * 既存の枠・フォント・リアルタイムテキスト入力のテスト用画面
 */
export class TestPage {
    constructor() {
        this.animRelX = 1;
        this.animDir = 1;
        this.tick = 0;
        this.cleanups = [];
    }
    mount(renderer) {
        const commanderOptions = {
            font: {
                halfWidthFont: "bold 14px 'Courier New', monospace",
                fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
            },
            screenBgColor: COLOR.DARK_BLUE,
            frameDefaultBgColor: COLOR.BLACK,
            defaultFgColor: COLOR.WHITE,
        };
        this.commander = new FamiCommander(renderer, commanderOptions);
        const textInput = document.getElementById('text-input');
        const initialText = textInput?.value ?? '勇者は伝説の剣を手に入れた！\nまばゆい光があたりをつつみこむ。';
        const ui = this.commander.mount([
            {
                type: 'frame',
                id: 'dialog',
                x: 2,
                y: 2,
                w: 28,
                h: 9,
                style: 'rounded',
                children: [
                    {
                        type: 'text',
                        id: 'dialogText',
                        x: 2,
                        y: 1,
                        maxWidth: 24,
                        lineSpacing: 2,
                        text: initialText,
                        fg: COLOR.YELLOW,
                    },
                ],
            },
            {
                type: 'frame',
                id: 'statusLeft',
                x: 2,
                y: 12,
                w: 13,
                h: 14,
                style: 'square',
                children: [
                    {
                        type: 'text',
                        id: 'statusText',
                        x: 2,
                        y: 2,
                        text: 'LV 25\nHP 128\nMP  45',
                        fg: COLOR.WHITE,
                    },
                ],
            },
            {
                type: 'frame',
                id: 'statusRight',
                x: 16,
                y: 12,
                w: 14,
                h: 14,
                style: 'double',
                children: [
                    {
                        type: 'text',
                        id: 'paramText',
                        x: 2,
                        y: 2,
                        text: '攻撃 98\n防御 74\n速さ 52',
                        fg: COLOR.BRIGHT_GREEN,
                    },
                    {
                        type: 'text',
                        id: 'cursor',
                        x: 1,
                        y: 8,
                        text: '>',
                        fg: COLOR.BRIGHT_RED,
                    },
                ],
            },
        ]);
        this.dialogNode = ui.dialog;
        this.dialogTextNode = ui.dialogText;
        this.statusLeftNode = ui.statusLeft;
        this.cursorNode = ui.cursor;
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
        const frameSelect = document.getElementById('frame-style');
        if (frameSelect) {
            const onChange = () => {
                const style = frameSelect.value;
                const pattern = style === 'square'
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
        const fontSelect = document.getElementById('font-select');
        if (fontSelect) {
            const onChange = () => {
                const val = fontSelect.value;
                if (val === 'mincho') {
                    this.commander.setDefaultFont({
                        halfWidthFont: "bold 14px 'Times New Roman', serif",
                        fullWidthFont: "bold 13px 'MS Mincho', 'Yu Mincho', serif",
                    });
                }
                else if (val === 'meiryo') {
                    this.commander.setDefaultFont({
                        halfWidthFont: "bold 14px Arial, sans-serif",
                        fullWidthFont: "bold 13px 'Meiryo', sans-serif",
                    });
                }
                else {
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
        this.animRelX = 1;
        this.animDir = 1;
        this.tick = 0;
        this.commander.clearScreen(COLOR.DARK_BLUE);
        this.commander.update();
    }
    unmount() {
        for (const cleanup of this.cleanups) {
            cleanup();
        }
        this.cleanups = [];
    }
    update(_dt) {
        this.tick++;
        if (this.tick % 12 === 0) {
            this.animRelX += this.animDir;
            if (this.animRelX >= 6 || this.animRelX <= 1) {
                this.animDir = -this.animDir;
            }
            this.cursorNode.setPosition(this.animRelX, 8);
            this.commander.update();
        }
    }
}
