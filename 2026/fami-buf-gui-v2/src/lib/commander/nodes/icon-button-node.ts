import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import type { FontGlyphCache } from '../../renderer/font-glyph-cache';
import { COLOR } from '../../common/palette';
import { UiNode, measureSingleLineBlocks, render16x16Icon, renderSingleLine } from './ui-node';

export type IconSource = readonly number[][] | string;

/**
 * 16x16の文字列配列から4つの8x8ビットパターン配列を生成する
 * デフォルトでは '.' をビット1、それ以外（半角空白など）をビット0として扱う
 */
export function createIcon16x16(rows: readonly string[], onChar = '.'): number[][] {
  const topLeft: number[] = [];
  const topRight: number[] = [];
  const bottomLeft: number[] = [];
  const bottomRight: number[] = [];

  for (let y = 0; y < 16; y++) {
    const line = rows[y] ?? '';
    let leftByte = 0;
    let rightByte = 0;

    for (let x = 0; x < 8; x++) {
      if (line[x] === onChar) {
        leftByte |= 1 << (7 - x);
      }
      if (line[8 + x] === onChar) {
        rightByte |= 1 << (7 - x);
      }
    }

    if (y < 8) {
      topLeft.push(leftByte);
      topRight.push(rightByte);
    } else {
      bottomLeft.push(leftByte);
      bottomRight.push(rightByte);
    }
  }

  return [topLeft, topRight, bottomLeft, bottomRight];
}

/**
 * 16x16 (2x2ブロック) の汎用組み込みアイコンプリセット
 */
export const ICON_PRESETS: Record<string, readonly number[][]> = {
  star: createIcon16x16([
    '       ..       ',
    '       ..       ',
    '      ....      ',
    '      ....      ',
    ' .............. ',
    '  ............  ',
    '   ..........   ',
    '    ........    ',
    '    ........    ',
    '   ..........   ',
    '  .....  .....  ',
    ' ....      .... ',
    ' ..          .. ',
  ]),
  play: createIcon16x16([
    '                ',
    '   ..           ',
    '   ....         ',
    '   ......       ',
    '   ........     ',
    '   ..........   ',
    '   ............ ',
    '   ............ ',
    '   ..........   ',
    '   ........     ',
    '   ......       ',
    '   ....         ',
    '   ..           ',
  ]),
  heart: createIcon16x16([
    '                ',
    '  ....    ....  ',
    ' ......  ...... ',
    '................',
    '................',
    '................',
    '................',
    ' .............. ',
    '  ............  ',
    '   ..........   ',
    '    ........    ',
    '     ......     ',
    '      ....      ',
    '       ..       ',
  ]),
  check: createIcon16x16([
    '                ',
    '              ..',
    '             ...',
    '            ... ',
    '           ...  ',
    '  ..      ...   ',
    ' ...     ...    ',
    '  ...   ...     ',
    '   ... ...      ',
    '    .....       ',
    '     ...        ',
    '      .         ',
  ]),
};

/**
 * カスタムアイコンをプリセットに名前付きで登録する
 */
export function registerIcon(
  name: string,
  icon: readonly number[][] | readonly string[],
  onChar = '.'
): readonly number[][] {
  const pattern =
    icon.length > 0 && typeof icon[0] === 'string'
      ? createIcon16x16(icon as readonly string[], onChar)
      : (icon as readonly number[][]);
  ICON_PRESETS[name] = pattern;
  return pattern;
}

function resolveIconPattern(icon?: IconSource): readonly number[][] {
  if (typeof icon === 'string') {
    return ICON_PRESETS[icon] ?? ICON_PRESETS.star;
  }
  return icon ?? ICON_PRESETS.star;
}

export interface IconButtonOptions {
  icon?: IconSource;
  widthBlocks?: number;
  fgColor?: number;
  bgColor?: number;
  iconColor?: number;
  activeFgColor?: number;
  activeBgColor?: number;
  disabledColor?: number;
  disabled?: boolean;
  focused?: boolean;
  customFont?: { half?: string; full?: string };
  onPress?: () => void;
}

/**
 * 16x16アイコン＋テキストで構成されるボタンUIノード
 */
export class IconButtonNode extends UiNode {
  public label: string;
  public icon: readonly number[][];
  public fgColor: number;
  public bgColor: number;
  public iconColor: number;
  public activeFgColor: number;
  public activeBgColor: number;
  public disabledColor: number;
  public disabled: boolean;
  public hovered: boolean = false;
  public customFont?: { half?: string; full?: string };
  public onPress?: () => void;
  private fixedWidthBlocks?: number;

  constructor(
    id: string,
    relBx: number,
    relBy: number,
    label: string,
    options: IconButtonOptions = {}
  ) {
    super(id, relBx, relBy, 0, 2);
    this.label = label;
    this.icon = resolveIconPattern(options.icon);
    this.fixedWidthBlocks = options.widthBlocks;
    this.fgColor = options.fgColor ?? COLOR.WHITE;
    this.bgColor = options.bgColor ?? COLOR.DARK_BLUE;
    this.iconColor = options.iconColor ?? COLOR.YELLOW;
    this.activeFgColor = options.activeFgColor ?? COLOR.BLACK;
    this.activeBgColor = options.activeBgColor ?? COLOR.YELLOW;
    this.disabledColor = options.disabledColor ?? COLOR.GRAY;
    this.disabled = options.disabled ?? false;
    this.focused = options.focused ?? false;
    this.customFont = options.customFont;
    this.onPress = options.onPress;
    this.recalculateBounds();
  }

  private recalculateBounds(): void {
    const labelWidth = measureSingleLineBlocks(this.label);
    // アイコン(2) + 余白(1) + ラベル + 右余白(1)
    this.wBlocks = this.fixedWidthBlocks ?? Math.max(4, 2 + 1 + labelWidth + 1);
    this.hBlocks = 2;
  }

  setLabel(label: string): this {
    if (this.label !== label) {
      this.recordPrevBounds();
      this.label = label;
      this.recalculateBounds();
      this.markDirty();
    }
    return this;
  }

  setIcon(icon: IconSource): this {
    const next = resolveIconPattern(icon);
    if (this.icon !== next) {
      this.icon = next;
      this.markDirty();
    }
    return this;
  }

  setDisabled(disabled: boolean): this {
    if (this.disabled !== disabled) {
      this.disabled = disabled;
      this.markDirty();
    }
    return this;
  }

  setHovered(hovered: boolean): this {
    if (this.hovered !== hovered) {
      this.hovered = hovered;
      this.markDirty();
    }
    return this;
  }

  override setFocused(focused: boolean): this {
    if (this.focused !== focused) {
      this.focused = focused;
      this.markDirty();
    }
    return this;
  }

  override isFocusable(): boolean {
    return !this.disabled;
  }

  triggerPress(): boolean {
    if (this.disabled) return false;
    if (this.onPress) {
      this.onPress();
      return true;
    }
    if (this.onClick) {
      this.onClick();
      return true;
    }
    return false;
  }

  handleKeyDown(e: KeyboardEvent): boolean {
    if (this.disabled) return false;
    const key = e.key;
    if (key === 'Enter' || key === ' ' || key === 'z' || key === 'Z') {
      e.preventDefault();
      this.triggerPress();
      return true;
    }
    return false;
  }

  handlePointerMove(bx: number, by: number): boolean {
    const hit = this.containsBlock(bx, by);
    if (hit !== this.hovered) {
      this.setHovered(hit);
      return true;
    }
    return false;
  }

  handlePointerDown(bx: number, by: number, button: number): boolean {
    if (button !== 0 || this.disabled) return false;
    if (this.containsBlock(bx, by)) {
      this.triggerPress();
      return true;
    }
    return false;
  }

  render(renderer: FrameBufferRenderer, fontCache: FontGlyphCache): void {
    const { absBx, absBy } = this.getAbsolutePos();
    this.recalculateBounds();

    const isHighlighted = !this.disabled && (this.focused || this.hovered);
    const curBg = isHighlighted ? this.activeBgColor : this.bgColor;
    const curFg = this.disabled
      ? this.disabledColor
      : isHighlighted
      ? this.activeFgColor
      : this.fgColor;
    const curIconFg = this.disabled
      ? this.disabledColor
      : isHighlighted
      ? this.activeFgColor
      : this.iconColor;

    // ボタン背景塗りつぶし
    for (let dy = 0; dy < this.hBlocks; dy++) {
      for (let dx = 0; dx < this.wBlocks; dx++) {
        renderer.fillBlock(absBx + dx, absBy + dy, curBg);
      }
    }

    // 左端アイコン (16x16 = 2x2ブロック)
    render16x16Icon(renderer, absBx, absBy, this.icon, curIconFg, curBg);

    // ラベル描画
    const maxLabelWidth = Math.max(1, this.wBlocks - 3);
    renderSingleLine(
      renderer,
      fontCache,
      absBx + 3,
      absBy,
      this.label,
      curFg,
      curBg,
      maxLabelWidth,
      this.customFont
    );
  }
}
