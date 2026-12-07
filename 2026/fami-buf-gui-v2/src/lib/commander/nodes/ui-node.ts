import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import { FontGlyphCache } from '../../renderer/font-glyph-cache';

export interface NodeBounds {
  bx: number;
  by: number;
  wBlocks: number;
  hBlocks: number;
}

/**
 * ノードのマウント時に渡されるライフサイクルコンテキスト
 */
export interface NodeContext<T extends UiNode = UiNode> {
  readonly node: T;
  /** 指定間隔（ms、0以下で毎フレーム）で実行されるTickerを登録する（ノード破棄時に自動解除） */
  addTicker: (intervalMs: number, callback: (dt: number) => void) => () => void;
  /** ノード破棄時に実行されるクリーンアップ処理を登録する */
  onDispose: (cleanup: () => void) => void;
}

/**
 * 2つの矩形が重なっている（交差している）か判定 (AABB)
 */
export function intersects(a: NodeBounds, b: NodeBounds): boolean {
  return !(
    a.bx + a.wBlocks <= b.bx ||
    b.bx + b.wBlocks <= a.bx ||
    a.by + a.hBlocks <= b.by ||
    b.by + b.hBlocks <= a.by
  );
}

/**
 * 単一行の文字列が消費する横ブロック数を計測する（改行前まで）
 */
export function measureSingleLineBlocks(text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') break;
    width += ch.charCodeAt(0) > 0x7f ? 2 : 1;
  }
  return width;
}

/**
 * 単一行の文字列をブロック座標に描画し、消費した横ブロック数を返す
 */
export function renderSingleLine(
  renderer: FrameBufferRenderer,
  fontCache: FontGlyphCache,
  startBx: number,
  startBy: number,
  text: string,
  fgColor: number,
  bgColor: number | null,
  maxWidthBlocks?: number,
  customFont?: { half?: string; full?: string }
): number {
  let curBx = startBx;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\n') break;
    const glyph = fontCache.getGlyph(char, customFont);
    if (maxWidthBlocks !== undefined && curBx - startBx + glyph.widthBlocks > maxWidthBlocks) {
      break;
    }
    let blockIdx = 0;
    for (let by = 0; by < glyph.heightBlocks; by++) {
      for (let bx = 0; bx < glyph.widthBlocks; bx++) {
        const pat = glyph.blocks[blockIdx++];
        renderer.blit8x8Pattern(curBx + bx, startBy + by, pat, fgColor, bgColor);
      }
    }
    curBx += glyph.widthBlocks;
  }
  return curBx - startBx;
}

/**
 * 16x16 (2x2ブロック) の4分割8x8ビットパターンを描画する
 */
export function render16x16Icon(
  renderer: FrameBufferRenderer,
  startBx: number,
  startBy: number,
  blocks: readonly number[][],
  fgColor: number,
  bgColor: number | null
): void {
  if (blocks.length < 4) return;
  renderer.blit8x8Pattern(startBx, startBy, blocks[0], fgColor, bgColor);
  renderer.blit8x8Pattern(startBx + 1, startBy, blocks[1], fgColor, bgColor);
  renderer.blit8x8Pattern(startBx, startBy + 1, blocks[2], fgColor, bgColor);
  renderer.blit8x8Pattern(startBx + 1, startBy + 1, blocks[3], fgColor, bgColor);
}

export abstract class UiNode {
  public id: string;
  public relBx: number;
  public relBy: number;
  public wBlocks: number;
  public hBlocks: number;
  public visible: boolean = true;
  public focused: boolean = false;
  public parent: UiNode | null = null;
  public children: UiNode[] = [];
  public isDirty: boolean = true;

  // 移動・サイズ変更前の古い絶対矩形（背景復元用）
  public prevBounds: NodeBounds | null = null;

  // コマンダーへの消去領域リクエストコールバック
  public onRequestClear?: (bounds: NodeBounds, targetParent: UiNode | null) => void;

  // 宣言的イベントハンドラ
  public onClick?: () => void;
  public onCancel?: () => void;

  constructor(id: string, relBx: number, relBy: number, wBlocks: number, hBlocks: number) {
    this.id = id;
    this.relBx = relBx;
    this.relBy = relBy;
    this.wBlocks = wBlocks;
    this.hBlocks = hBlocks;
  }

  getAbsolutePos(): { absBx: number; absBy: number } {
    if (!this.parent) {
      return { absBx: this.relBx, absBy: this.relBy };
    }
    const parentPos = this.parent.getAbsolutePos();
    return {
      absBx: parentPos.absBx + this.relBx,
      absBy: parentPos.absBy + this.relBy,
    };
  }

  getAbsoluteBounds(): NodeBounds {
    const { absBx, absBy } = this.getAbsolutePos();
    return {
      bx: absBx,
      by: absBy,
      wBlocks: this.wBlocks,
      hBlocks: this.hBlocks,
    };
  }

  /**
   * 指定ブロック座標がこのノードの可視領域内に含まれるか判定
   */
  containsBlock(bx: number, by: number): boolean {
    if (!this.visible) return false;
    const b = this.getAbsoluteBounds();
    return bx >= b.bx && bx < b.bx + b.wBlocks && by >= b.by && by < b.by + b.hBlocks;
  }

  setVisible(visible: boolean): this {
    if (this.visible !== visible) {
      this.visible = visible;
      if (!visible) {
        if (this.onRequestClear) {
          this.onRequestClear(this.getAbsoluteBounds(), this.parent);
        }
      } else {
        this.markDirty();
      }
    }
    return this;
  }

  setFocused(focused: boolean): this {
    this.focused = focused;
    return this;
  }

  addChild(child: UiNode): this {
    if (child.parent) {
      child.parent.removeChild(child);
    }
    child.parent = this;
    child.onRequestClear = this.onRequestClear;
    this.children.push(child);
    child.markDirty();
    this.markDirty();
    return this;
  }

  removeChild(child: UiNode): boolean {
    const idx = this.children.indexOf(child);
    if (idx !== -1) {
      if (child.visible && this.onRequestClear) {
        this.onRequestClear(child.getAbsoluteBounds(), this);
      }
      this.children.splice(idx, 1);
      child.parent = null;
      child.markDirty();
      this.markDirty();
      return true;
    }
    return false;
  }

  setPosition(relBx: number, relBy: number): this {
    if (this.relBx !== relBx || this.relBy !== relBy) {
      this.recordPrevBounds();
      this.relBx = relBx;
      this.relBy = relBy;
      this.markDirty();
    }
    return this;
  }

  setSize(wBlocks: number, hBlocks: number): this {
    if (this.wBlocks !== wBlocks || this.hBlocks !== hBlocks) {
      this.recordPrevBounds();
      this.wBlocks = wBlocks;
      this.hBlocks = hBlocks;
      this.markDirty();
    }
    return this;
  }

  markDirty(): void {
    this.isDirty = true;
    for (const child of this.children) {
      child.markDirty();
    }
    if (this.parent && !this.parent.isDirty) {
      this.parent.markSelfDirty();
    }
  }

  markSelfDirty(): void {
    this.isDirty = true;
  }

  protected recordPrevBounds(): void {
    if (!this.prevBounds) {
      this.prevBounds = this.getAbsoluteBounds();
    }
  }

  /**
   * フォーカス対象になり得るノードかどうか
   */
  isFocusable(): boolean {
    return this.focused || Boolean(this.onClick || this.onCancel);
  }

  onMount?(ctx: NodeContext<this>): void;
  handleKeyDown?(e: KeyboardEvent): boolean;
  handlePointerMove?(bx: number, by: number, buttons?: number, px?: number, py?: number): boolean;
  handlePointerDown?(bx: number, by: number, button: number, px?: number, py?: number): boolean;
  handlePointerUp?(bx: number, by: number, button: number): boolean;

  abstract render(renderer: FrameBufferRenderer, fontCache: FontGlyphCache): void;
}
