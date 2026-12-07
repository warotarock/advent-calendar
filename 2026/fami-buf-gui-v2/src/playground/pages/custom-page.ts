import {
  FrameBufferRenderer,
  FamiCommander,
  UiNode,
  COLOR,
  type FontGlyphCache,
  type FamiCommanderOptions,
} from '../../lib';
import { BasePlaygroundPage } from './page-interface';

/**
 * 独自カスタムノードの例: 8x8ブロック単位でドットバーを描画するゲージノード
 */
class GaugeNode extends UiNode {
  private ratio: number;
  private barColor: number;

  constructor(
    relBx: number,
    relBy: number,
    wBlocks: number,
    ratio = 1,
    barColor = COLOR.BRIGHT_GREEN
  ) {
    super('', relBx, relBy, wBlocks, 2);
    this.ratio = Math.max(0, Math.min(1, ratio));
    this.barColor = barColor;
  }

  setRatio(ratio: number, color?: number): this {
    const next = Math.max(0, Math.min(1, ratio));
    const nextColor = color ?? this.barColor;
    if (this.ratio !== next || this.barColor !== nextColor) {
      this.ratio = next;
      this.barColor = nextColor;
      this.markDirty();
    }
    return this;
  }

  render(renderer: FrameBufferRenderer, _fontCache: FontGlyphCache): void {
    const { absBx, absBy } = this.getAbsolutePos();
    const px = absBx * 8;
    const py = absBy * 8;
    const totalW = this.wBlocks * 8;
    const innerW = totalW - 2;
    const filledPx = Math.round(innerW * this.ratio);

    // 2ブロック(16px)領域をクリアし、半マス(4px)下に下げた y=4..11 にゲージを描画
    renderer.fillRectPx(px, py, totalW, 16, COLOR.BLACK);
    renderer.strokeRectPx(px, py + 4, totalW, 8, COLOR.WHITE);
    if (filledPx > 0) {
      renderer.fillRectPx(px + 1, py + 5, filledPx, 6, this.barColor);
    }
  }
}

/**
 * カスタムノードと標準ノードを組み合わせた再利用可能な複合コンポーネント関数
 */
function LabeledGauge<const Id extends string>(props: {
  x: number;
  y: number;
  label: string;
  gaugeId: Id;
  initialRatio: number;
  barColor: number;
  valueText: () => string;
}) {
  return [
    { type: 'text' as const, x: props.x, y: props.y, text: props.label, fg: COLOR.WHITE },
    {
      id: props.gaugeId,
      nodeof: new GaugeNode(props.x + 9, props.y, 10, props.initialRatio, props.barColor),
    },
    { type: 'text' as const, x: props.x + 20, y: props.y, text: props.valueText, fg: COLOR.SKY_BLUE },
  ] as const;
}

/**
 * カスタムノード（nodeof）定義と再利用のテストページ
 */
export class CustomPage extends BasePlaygroundPage {
  private heroHp = 100;
  private warriorHp = 120;
  private mageMp = 40;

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

    const ui = this.commander.mount([
      {
        type: 'frame', x: 1, y: 1, w: 30, h: 4, style: 'double',
        children: [
          { type: 'text', x: 2, y: 1, text: '  カスタム コンポーネント', fg: COLOR.YELLOW },
        ],
      },
      {
        type: 'frame', x: 1, y: 6, w: 30, h: 12, style: 'rounded',
        children: [
          ...LabeledGauge({
            x: 2, y: 2, label: 'ゆうしゃ', gaugeId: 'heroGauge',
            initialRatio: this.heroHp / 120, barColor: COLOR.BRIGHT_GREEN,
            valueText: () => `${String(this.heroHp).padStart(3)}`,
          }),
          ...LabeledGauge({
            x: 2, y: 5, label: 'せんし', gaugeId: 'warriorGauge',
            initialRatio: this.warriorHp / 150, barColor: COLOR.BRIGHT_GREEN,
            valueText: () => `${String(this.warriorHp).padStart(3)}`,
          }),
          ...LabeledGauge({
            x: 2, y: 8, label: 'まほう', gaugeId: 'mageGauge',
            initialRatio: this.mageMp / 40, barColor: COLOR.SKY_BLUE,
            valueText: () => `${String(this.mageMp).padStart(3)}`,
          }),
        ],
      },
      {
        type: 'frame', x: 1, y: 20, w: 30, h: 6, style: 'square',
        children: [
          {
            type: 'iconButton', x: 2, y: 2, label: 'ダメージ', icon: 'star',
            options: { widthBlocks: 12, iconColor: COLOR.BRIGHT_RED },
            onPress: () => {
              this.heroHp = Math.max(0, this.heroHp - 20);
              this.warriorHp = Math.max(0, this.warriorHp - 25);
              this.mageMp = Math.max(0, this.mageMp - 8);
              syncGauges();
            },
          },
          {
            type: 'iconButton', x: 16, y: 2, label: 'かいふく', icon: 'heart',
            options: { widthBlocks: 12, iconColor: COLOR.BRIGHT_GREEN },
            onPress: () => {
              this.heroHp = Math.min(120, this.heroHp + 30);
              this.warriorHp = Math.min(150, this.warriorHp + 30);
              this.mageMp = Math.min(40, this.mageMp + 10);
              syncGauges();
            },
          },
        ],
      },
    ]);

    const hpColor = (hp: number, max: number) =>
      hp <= max * 0.3 ? COLOR.BRIGHT_RED : hp <= max * 0.6 ? COLOR.YELLOW : COLOR.BRIGHT_GREEN;

    const syncGauges = () => {
      ui.heroGauge.setRatio(this.heroHp / 120, hpColor(this.heroHp, 120));
      ui.warriorGauge.setRatio(this.warriorHp / 150, hpColor(this.warriorHp, 150));
      ui.mageGauge.setRatio(this.mageMp / 40, COLOR.SKY_BLUE);
    };

    this.commander.clearScreen(COLOR.BLACK);
    this.commander.update();
  }
}
