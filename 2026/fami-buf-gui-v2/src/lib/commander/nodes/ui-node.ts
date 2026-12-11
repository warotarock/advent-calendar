import type { FrameBufferRenderer } from '../../renderer/frame-buffer-renderer';
import { FontGlyphCache } from '../../renderer/font-glyph-cache';

export interface NodeBounds {
  /** 絶対X座標（8x8ブロック単位） */
  x: number;
  /** 絶対Y座標（8x8ブロック単位） */
  y: number;
  /** 幅（8x8ブロック単位） */
  width: number;
  /** 高さ（8x8ブロック単位） */
  height: number;
}

/**
 * ノードのマウント時に渡されるライフサイクルコンテキスト
 */
export interface NodeContext<T extends UiNode = UiNode> {
  readonly node: T;
  /** 指定間隔（ms、0以下で毎フレーム）で実行されるTickerを登録する（ノード破棄時に自動解除） */
  addTicker: (intervalMs: number, callback: (dt: number) => void) => () => void;
  /** ベース色に任意の不透明度（0.0〜1.0）を適用したカスタム色を登録する（ノード破棄・レイヤー閉鎖時に自動解除） */
  registerColor: (baseColor: number, alpha?: number) => number;
  /** ノード破棄時に実行されるクリーンアップ処理を登録する */
  onDispose: (cleanup: () => void) => void;
}

/**
 * 2つの矩形が重なっている（交差している）か判定 (AABB)
 */
export function intersects(a: NodeBounds, b: NodeBounds): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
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
  /** 親ノードからの相対X座標（8x8ブロック単位） */
  public x: number;
  /** 親ノードからの相対Y座標（8x8ブロック単位） */
  public y: number;
  /** 幅（8x8ブロック単位） */
  public width: number;
  /** 高さ（8x8ブロック単位） */
  public height: number;
  public visible: boolean = true;
  public focused: boolean = false;
  public parent: UiNode | null = null;
  public children: UiNode[] = [];
  public isDirty: boolean = true;

  // 移動・サイズ変更前の古い絶対矩形（背景復元用）
  public prevBounds: NodeBounds | null = null;

  // コマンダーへの消去領域リクエストおよび変更通知コールバック
  public onRequestClear?: (bounds: NodeBounds, targetParent: UiNode | null) => void;
  public onDirty?: () => void;

  // 宣言的イベントハンドラ
  public onClick?: () => void;
  public onCancel?: () => void;

  constructor(id: string, x: number, y: number, width: number, height: number) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }

  getAbsolutePos(): { x: number; y: number } {
    if (!this.parent) {
      return { x: this.x, y: this.y };
    }
    const parentPos = this.parent.getAbsolutePos();
    return {
      x: parentPos.x + this.x,
      y: parentPos.y + this.y,
    };
  }

  getAbsoluteBounds(): NodeBounds {
    const { x, y } = this.getAbsolutePos();
    return {
      x,
      y,
      width: this.width,
      height: this.height,
    };
  }

  /**
   * 指定ブロック座標がこのノードの可視領域内に含まれるか判定
   */
  containsBlock(bx: number, by: number): boolean {
    if (!this.visible) return false;
    const b = this.getAbsoluteBounds();
    return bx >= b.x && bx < b.x + b.width && by >= b.y && by < b.y + b.height;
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

  private propagateCallbacks(target: UiNode): void {
    if (this.onRequestClear) {
      target.onRequestClear = this.onRequestClear;
    }
    if (this.onDirty) {
      target.onDirty = this.onDirty;
    }
    for (const grandChild of target.children) {
      this.propagateCallbacks(grandChild);
    }
  }

  private clearCallbacks(target: UiNode): void {
    target.onRequestClear = undefined;
    target.onDirty = undefined;
    for (const grandChild of target.children) {
      this.clearCallbacks(grandChild);
    }
  }

  addChild(child: UiNode): this {
    if (child.parent) {
      child.parent.removeChild(child);
    }
    child.parent = this;
    this.propagateCallbacks(child);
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
      this.clearCallbacks(child);
      child.markDirty();
      this.markDirty();
      return true;
    }
    return false;
  }

  setPosition(x: number, y: number): this {
    if (this.x !== x || this.y !== y) {
      this.recordPrevBounds();
      this.x = x;
      this.y = y;
      this.markDirty();
    }
    return this;
  }

  setSize(width: number, height: number): this {
    if (this.width !== width || this.height !== height) {
      this.recordPrevBounds();
      this.width = width;
      this.height = height;
      this.markDirty();
    }
    return this;
  }

  markDirty(): void {
    this.isDirty = true;
    this.onDirty?.();
    for (const child of this.children) {
      child.markDirty();
    }
    if (this.parent && !this.parent.isDirty) {
      this.parent.markSelfDirty();
    }
  }

  markSelfDirty(): void {
    this.isDirty = true;
    this.onDirty?.();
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
