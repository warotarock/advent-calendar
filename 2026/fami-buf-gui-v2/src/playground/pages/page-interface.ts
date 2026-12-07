import type { FrameBufferRenderer, FamiCommander } from '../../lib';

/**
 * プレイグラウンド内の各切り替えページが実装する共通インターフェース（イベント駆動）
 */
export interface PlaygroundPage {
  mount(renderer: FrameBufferRenderer): void;
  unmount(): void;
  onKeyDown?(e: KeyboardEvent): void;
  onPointerMove?(bx: number, by: number, buttons?: number, px?: number, py?: number): void;
  onPointerDown?(bx: number, by: number, button: number, px?: number, py?: number): void;
  onPointerUp?(bx: number, by: number, button: number): void;
}

/**
 * FamiCommander の破棄と入力イベント転送を共通化した基底ページクラス
 */
export abstract class BasePlaygroundPage implements PlaygroundPage {
  protected commander!: FamiCommander;

  abstract mount(renderer: FrameBufferRenderer): void;

  unmount(): void {
    this.commander?.dispose();
  }

  onKeyDown(e: KeyboardEvent): void {
    this.commander?.dispatchKey(e);
  }

  onPointerMove(bx: number, by: number, buttons = 0, px?: number, py?: number): void {
    this.commander?.dispatchPointerMove(bx, by, buttons, px, py);
  }

  onPointerDown(bx: number, by: number, button: number, px?: number, py?: number): void {
    this.commander?.dispatchPointerDown(bx, by, button, px, py);
  }

  onPointerUp(bx: number, by: number, button: number): void {
    this.commander?.dispatchPointerUp(bx, by, button);
  }
}
