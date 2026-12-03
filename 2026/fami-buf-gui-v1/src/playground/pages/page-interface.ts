import type { FrameBufferRenderer } from '../../lib/index.js';

/**
 * プレイグラウンド内の各切り替えページが実装する共通インターフェース
 */
export interface PlaygroundPage {
  mount(renderer: FrameBufferRenderer): void;
  unmount(): void;
  update(dt: number): void;
  onKeyDown?(e: KeyboardEvent): void;
  onPointerMove?(bx: number, by: number): void;
  onPointerDown?(bx: number, by: number, button: number): void;
}
