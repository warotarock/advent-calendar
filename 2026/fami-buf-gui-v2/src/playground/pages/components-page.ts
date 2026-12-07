import {
  FrameBufferRenderer,
  FamiCommander,
  COLOR,
  createIcon16x16,
  registerIcon,
  type FamiCommanderOptions,
} from '../../lib';
import { BasePlaygroundPage } from './page-interface';

// ページ側でRPG固有のアイコンを定義・登録（デフォルト: '.' がビット1、半角空白がビット0）
registerIcon('sword', [
  '                ',
  '             .. ',
  '            ... ',
  '           ...  ',
  '       .  ...   ',
  '      .. ...    ',
  '     ......     ',
  '    .....       ',
  '   .....        ',
  '  .. ....       ',
  ' ..   ....      ',
  '..     .. .     ',
  ' .              ',
]);

// 第2引数でオンピクセル文字を指定する例（'■' がビット1、それ以外がビット0）
const POTION_ICON = createIcon16x16(
  [
    '□□□□□□■■■■□□□□□□',
    '□□□□□■■■■■■□□□□□',
    '□□□□□□■■■■□□□□□□',
    '□□□□□□■■■■□□□□□□',
    '□□□□■■■■■■■■□□□□',
    '□□□■■■■■■■■■■□□□',
    '□□■■■■■■■■■■■■□□',
    '□□■■■■■■■■■■■■□□',
    '□□■■■■■■■■■■■■□□',
    '□□■■■■■■■■■■■■□□',
    '□□■■■■■■■■■■■■□□',
    '□□□■■■■■■■■■■□□□',
    '□□□□■■■■■■■■□□□□',
  ],
  '■'
);

/**
 * アイコン＋テキストボタン、スライダー、チェックボックスの個別テストページ
 */
export class ComponentsPage extends BasePlaygroundPage {
  private attackCount = 0;
  private healCount = 0;
  private seEnabled = true;
  private bgmEnabled = false;
  private volume = 60;
  private speed = 5;
  private statusLog = '各UI部品をクリックまたはドラッグしてください。';

  mount(renderer: FrameBufferRenderer): void {
    const options: FamiCommanderOptions = {
      font: {
        halfWidthFont: "bold 14px 'Courier New', monospace",
        fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
      },
      screenBgColor: COLOR.BLACK,
      frameDefaultBgColor: COLOR.BLACK,
      defaultFgColor: COLOR.WHITE,
    };

    this.commander = new FamiCommander(renderer, options);

    this.commander.mount([
      // 1. タイトル枠
      {
        type: 'frame', x: 1, y: 1, w: 30, h: 4, style: 'double',
        children: [
          { type: 'text', x: 2, y: 1, text: ' UI コンポーネント テスト', fg: COLOR.YELLOW },
        ],
      },
      // 2. 左中段: アイコン＋テキストボタン枠
      {
        type: 'frame', x: 1, y: 6, w: 15, h: 9, style: 'rounded',
        children: [
          {
            type: 'iconButton', x: 2, y: 2, label: 'こうげき', icon: 'sword',
            options: { widthBlocks: 11, iconColor: COLOR.BRIGHT_RED },
            onPress: () => {
              this.attackCount++;
              this.statusLog = `[こうげき] を 押した！ (${this.attackCount}回目)`;
            },
          },
          {
            type: 'iconButton', x: 2, y: 5, label: 'かいふく',
            icon: () => (this.healCount % 2 === 0 ? POTION_ICON : 'heart'),
            options: { widthBlocks: 11, iconColor: COLOR.BRIGHT_GREEN },
            onPress: () => {
              this.healCount++;
              this.statusLog = `[かいふく] を 押した！ (${this.healCount}回目)`;
            },
          },
        ],
      },
      // 3. 右中段: チェックボックス枠
      {
        type: 'frame', x: 17, y: 6, w: 14, h: 9, style: 'rounded',
        children: [
          {
            type: 'checkbox', x: 2, y: 2, label: '効果音',
            checked: () => this.seEnabled,
            onChange: (checked) => {
              this.seEnabled = checked;
              this.statusLog = `効果音: ${checked ? 'ON' : 'OFF'}`;
            },
          },
          {
            type: 'checkbox', x: 2, y: 5, label: 'BGM',
            checked: () => this.bgmEnabled,
            onChange: (checked) => {
              this.bgmEnabled = checked;
              this.statusLog = `BGM: ${checked ? 'ON' : 'OFF'}`;
            },
          },
        ],
      },
      // 4. 下中段: スライダー枠（ドラッグ追従）
      {
        type: 'frame', x: 1, y: 16, w: 30, h: 7, style: 'square',
        children: [
          { type: 'text', x: 2, y: 1, text: '音量', fg: COLOR.WHITE },
          {
            type: 'slider', x: 8, y: 1,
            value: () => this.volume,
            options: { min: 0, max: 100, step: 1, trackWidthBlocks: 15 },
            onChange: (val) => {
              this.volume = val;
              this.statusLog = `音量 を ${val} に変更`;
            },
          },
          { type: 'text', x: 2, y: 4, text: '速度', fg: COLOR.WHITE },
          {
            type: 'slider', x: 8, y: 4,
            value: () => this.speed,
            options: { min: 1, max: 10, step: 1, trackWidthBlocks: 15 },
            onChange: (val) => {
              this.speed = val;
              this.statusLog = `速度 を ${val} に変更`;
            },
          },
        ],
      },
      // 5. 最下段: ステータス・ログ表示枠
      {
        type: 'frame', x: 1, y: 24, w: 30, h: 5, style: 'rounded',
        children: [
          {
            type: 'text', x: 2, y: 1, maxWidth: 26, maxHeight: 3,
            text: () => this.statusLog,
            fg: COLOR.BRIGHT_GREEN,
          },
        ],
      },
    ]);

    this.commander.clearScreen(COLOR.BLACK);
    this.commander.update();
  }
}
