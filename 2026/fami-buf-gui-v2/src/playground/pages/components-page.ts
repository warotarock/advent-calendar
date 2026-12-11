import {
  FrameBufferRenderer,
  FamiCommander,
  COLOR,
  createIcon16x16,
  registerIcon,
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
  mount(renderer: FrameBufferRenderer): void {
    this.commander = new FamiCommander(renderer, {
      font: {
        halfWidthFont: "bold 14px 'Courier New', monospace",
        fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
      },
      screenBgColor: COLOR.BLACK,
      frameDefaultBgColor: COLOR.BLACK,
      defaultFgColor: COLOR.WHITE,
    });

    const attackCount = this.commander.state(0);
    const healCount = this.commander.state(0);
    const seEnabled = this.commander.state(true);
    const bgmEnabled = this.commander.state(false);
    const volume = this.commander.state(60);
    const speed = this.commander.state(5);
    const statusLog = this.commander.state('各UI部品をクリックまたはドラッグしてください。');

    this.commander.mount([
      // 1. タイトル枠
      {
        type: 'frame', x: 1, y: 1, width: 30, height: 4, style: 'double',
        children: [
          { type: 'text', x: 7, y: 1, text: ' ビルトイン UI', color: COLOR.YELLOW },
        ],
      },
      // 2. 左中段: アイコン＋テキストボタン枠
      {
        type: 'frame', x: 1, y: 6, width: 15, height: 9, style: 'rounded',
        children: [
          {
            type: 'iconButton', x: 2, y: 2, label: 'こうげき', icon: 'sword',
            options: { width: 11, iconColor: COLOR.BRIGHT_RED },
            onClick: () => {
              attackCount.update((n) => n + 1);
              statusLog.set(`[こうげき] を 押した！ (${attackCount()}回目)`);
            },
          },
          {
            type: 'iconButton', x: 2, y: 5, label: 'かいふく',
            icon: () => (healCount() % 2 === 0 ? POTION_ICON : 'heart'),
            options: { width: 11, iconColor: COLOR.BRIGHT_GREEN },
            onClick: () => {
              healCount.update((n) => n + 1);
              statusLog.set(`[かいふく] を 押した！ (${healCount()}回目)`);
            },
          },
        ],
      },
      // 3. 右中段: チェックボックス枠
      {
        type: 'frame', x: 17, y: 6, width: 14, height: 9, style: 'rounded',
        children: [
          {
            type: 'checkbox', x: 2, y: 2, label: '効果音',
            checked: seEnabled,
            onChange: (checked) => {
              seEnabled.set(checked);
              statusLog.set(`効果音: ${checked ? 'ON' : 'OFF'}`);
            },
          },
          {
            type: 'checkbox', x: 2, y: 5, label: 'BGM',
            checked: bgmEnabled,
            onChange: (checked) => {
              bgmEnabled.set(checked);
              statusLog.set(`BGM: ${checked ? 'ON' : 'OFF'}`);
            },
          },
        ],
      },
      // 4. 下中段: スライダー枠（ドラッグ追従）
      {
        type: 'frame', x: 1, y: 16, width: 30, height: 7, style: 'square',
        children: [
          { type: 'text', x: 2, y: 1, text: '音量', color: COLOR.WHITE },
          {
            type: 'slider', x: 8, y: 1,
            value: volume,
            options: { min: 0, max: 100, step: 1, trackWidth: 15 },
            onChange: (val) => {
              volume.set(val);
              statusLog.set(`音量 を ${val} に変更`);
            },
          },
          { type: 'text', x: 2, y: 4, text: '速度', color: COLOR.WHITE },
          {
            type: 'slider', x: 8, y: 4,
            value: speed,
            options: { min: 1, max: 10, step: 1, trackWidth: 15 },
            onChange: (val) => {
              speed.set(val);
              statusLog.set(`速度 を ${val} に変更`);
            },
          },
        ],
      },
      // 5. 最下段: ステータス・ログ表示枠
      {
        type: 'frame', x: 1, y: 24, width: 30, height: 5, style: 'rounded',
        children: [
          {
            type: 'text', x: 2, y: 1, maxWidth: 26, maxHeight: 3,
            text: statusLog,
            color: COLOR.BRIGHT_GREEN,
          },
        ],
      },
    ]);

    this.commander.clearScreen(COLOR.BLACK);
  }
}
