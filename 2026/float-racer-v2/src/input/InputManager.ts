import { MachineControlInput } from '../entities/MachineEntity';

export type TackleFlashCallback = (dir: -1 | 1) => void;

/**
 * Unified Pointer Events API (multi-touch) + Keyboard input manager.
 *
 * Touch controls:
 * - Horizontal analog pad maps pointer X position directly to [-1, +1] steering.
 * - Quick horizontal FLICK left/right triggers Tackle (replaces edge double-tap).
 * - Vertical position in the pad (and below/above via pointer capture) provides airborne pitch control.
 *
 * Keyboard controls (unchanged):
 * - A/D or ArrowLeft/ArrowRight: Steering (double-tap also triggers Tackle)
 * - Q / E: Instant Left / Right Tackle
 * - W/S or ArrowUp/ArrowDown: Airborne pitch control
 */
interface PointerState {
  steer: number;
  pitch: number;
  anchorX: number;
  anchorY: number;
  anchorMs: number;
  lastX: number;
  lastDir: number;
  armedFlickDir: -1 | 0 | 1;
  armedFlickMs: number;
}

export class InputManager {
  private keys = new Set<string>();
  private activePointers = new Map<number, PointerState>();
  private padElement: HTMLElement | null = null;

  private pendingTackle: -1 | 0 | 1 = 0;
  private pendingBoost = false;
  private lastSteerKeyCode: string | null = null;
  private lastSteerKeyMs = 0;

  private readonly doubleTapWindowMs = 320;
  private readonly flickMaxDurationMs = 180;
  private readonly flickReleaseWindowMs = 150;
  private onTackleFlash: TackleFlashCallback | null = null;

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const code = e.code;
    this.keys.add(code);

    const now = performance.now();
    if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this.pendingBoost = true;
    } else if (code === 'KeyQ') {
      this.triggerTackle(-1);
    } else if (code === 'KeyE') {
      this.triggerTackle(1);
    } else if (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD') {
      if (code === this.lastSteerKeyCode && now - this.lastSteerKeyMs <= this.doubleTapWindowMs) {
        const dir = code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1;
        this.triggerTackle(dir);
        this.lastSteerKeyCode = null;
        this.lastSteerKeyMs = 0;
      } else {
        this.lastSteerKeyCode = code;
        this.lastSteerKeyMs = now;
      }
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.padElement) return;
    e.preventDefault();
    try {
      this.padElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture isn't supported for synthetic events
    }

    const now = performance.now();
    const norm = this.computeNormalizedPointer(e);
    this.activePointers.set(e.pointerId, {
      steer: norm.steer,
      pitch: norm.pitch,
      anchorX: e.clientX,
      anchorY: e.clientY,
      anchorMs: now,
      lastX: e.clientX,
      lastDir: 0,
      armedFlickDir: 0,
      armedFlickMs: 0,
    });
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const state = this.activePointers.get(e.pointerId);
    if (!state || !this.padElement) return;
    e.preventDefault();

    const now = performance.now();
    const norm = this.computeNormalizedPointer(e);
    state.steer = norm.steer;
    state.pitch = norm.pitch;

    const stepDx = e.clientX - state.lastX;
    state.lastX = e.clientX;
    const stepDir = Math.abs(stepDx) > 1.5 ? Math.sign(stepDx) : state.lastDir;

    // Reset flick anchor if direction reversed or gesture paused too long
    if (
      (state.lastDir !== 0 && stepDir !== 0 && stepDir !== state.lastDir) ||
      now - state.anchorMs > this.flickMaxDurationMs
    ) {
      state.anchorX = e.clientX;
      state.anchorY = e.clientY;
      state.anchorMs = now;
      state.armedFlickDir = 0;
    }
    state.lastDir = stepDir;

    // Arm horizontal flick (do NOT trigger yet — fires only when finger is released on pointerup)
    const dx = e.clientX - state.anchorX;
    const dy = e.clientY - state.anchorY;
    const dtMs = Math.max(8, now - state.anchorMs);
    const padW = Math.max(120, this.padElement.getBoundingClientRect().width);
    const minFlickDistPx = Math.max(30, padW * 0.12);
    const speedPxPerSec = (Math.abs(dx) / dtMs) * 1000;

    if (
      Math.abs(dx) >= minFlickDistPx &&
      Math.abs(dx) > Math.abs(dy) * 1.4 &&
      speedPxPerSec >= 420
    ) {
      state.armedFlickDir = dx > 0 ? 1 : -1;
      state.armedFlickMs = now;
    } else if (now - state.armedFlickMs > this.flickReleaseWindowMs) {
      state.armedFlickDir = 0;
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const state = this.activePointers.get(e.pointerId);
    this.activePointers.delete(e.pointerId);
    if (!state || !this.padElement || e.type === 'pointercancel') return;

    const now = performance.now();
    // Fire tackle on release if a horizontal flick was just performed
    if (state.armedFlickDir !== 0 && now - state.armedFlickMs <= this.flickReleaseWindowMs) {
      this.triggerTackle(state.armedFlickDir);
      return;
    }

    // Fallback check using final pointerup displacement for very quick single-frame flicks
    const dx = e.clientX - state.anchorX;
    const dy = e.clientY - state.anchorY;
    const dtMs = Math.max(8, now - state.anchorMs);
    const padW = Math.max(120, this.padElement.getBoundingClientRect().width);
    const minFlickDistPx = Math.max(30, padW * 0.12);
    const speedPxPerSec = (Math.abs(dx) / dtMs) * 1000;
    if (
      dtMs <= this.flickMaxDurationMs &&
      Math.abs(dx) >= minFlickDistPx &&
      Math.abs(dx) > Math.abs(dy) * 1.4 &&
      speedPxPerSec >= 420
    ) {
      this.triggerTackle(dx > 0 ? 1 : -1);
    }
  };

  constructor() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  public attachTouchPad(el: HTMLElement | null, onTackleFlash?: TackleFlashCallback): void {
    this.detachTouchPad();
    this.padElement = el;
    this.onTackleFlash = onTackleFlash ?? null;
    if (!el) return;

    el.addEventListener('pointerdown', this.handlePointerDown);
    el.addEventListener('pointermove', this.handlePointerMove);
    el.addEventListener('pointerup', this.handlePointerUp);
    el.addEventListener('pointercancel', this.handlePointerUp);
  }

  public detachTouchPad(): void {
    if (this.padElement) {
      this.padElement.removeEventListener('pointerdown', this.handlePointerDown);
      this.padElement.removeEventListener('pointermove', this.handlePointerMove);
      this.padElement.removeEventListener('pointerup', this.handlePointerUp);
      this.padElement.removeEventListener('pointercancel', this.handlePointerUp);
    }
    this.padElement = null;
    this.activePointers.clear();
  }

  public sampleControlInput(): MachineControlInput {
    // 1. Keyboard steering & pitch
    let keySteer = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) keySteer -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) keySteer += 1;

    let keyPitch = 0;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) keyPitch -= 1; // nose down
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) keyPitch += 1; // nose up

    // 2. Multi-touch pointer average (supports simultaneous fingers)
    let touchSteer = 0;
    let touchPitch = 0;
    if (this.activePointers.size > 0) {
      for (const p of this.activePointers.values()) {
        touchSteer += p.steer;
        touchPitch += p.pitch;
      }
      touchSteer /= this.activePointers.size;
      touchPitch /= this.activePointers.size;
    }

    const steer =
      this.activePointers.size > 0
        ? Math.max(-1, Math.min(1, touchSteer))
        : keySteer;
    const pitch =
      this.activePointers.size > 0
        ? Math.max(-1, Math.min(1, touchPitch))
        : keyPitch;

    const tackleTrigger = this.pendingTackle;
    this.pendingTackle = 0;
    const boostTrigger = this.pendingBoost;
    this.pendingBoost = false;

    return { steer, pitch, tackleTrigger, boostTrigger };
  }

  public triggerBoost(): void {
    this.pendingBoost = true;
  }

  public dispose(): void {
    this.detachTouchPad();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }

  private triggerTackle(dir: -1 | 1): void {
    this.pendingTackle = dir;
    if (this.onTackleFlash) {
      this.onTackleFlash(dir);
    }
  }

  private computeNormalizedPointer(e: PointerEvent): { steer: number; pitch: number } {
    if (!this.padElement) return { steer: 0, pitch: 0 };
    const rect = this.padElement.getBoundingClientRect();
    const xRatio = (e.clientX - rect.left) / Math.max(1, rect.width);
    const yRatio = (e.clientY - rect.top) / Math.max(1, rect.height);
    const steer = Math.max(-1, Math.min(1, xRatio * 2 - 1));
    // Dragging toward bottom pulls nose up (+1), top pushes nose down (-1)
    const pitch = Math.max(-1, Math.min(1, yRatio * 2 - 1));
    return { steer, pitch };
  }
}
