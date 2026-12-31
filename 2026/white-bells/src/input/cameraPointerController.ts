import { clamp, degToRad } from '../animation/ipoEvaluator';

export interface CameraPointerOffset {
  offsetX: number;
  offsetY: number;
  yaw: number;
  pitch: number;
}

const MAX_PAN_X = 4.0;
const MAX_PAN_Y = 0.5;
const MAX_YAW_RAD = degToRad(12.0);
const MAX_PITCH_RAD = degToRad(8.0);

const ROTATE_SENSITIVITY = 0.28; // 画面短辺1.0あたりの回転量(rad)
const PAN_SENSITIVITY = 14.4; // 画面短辺1.0あたりのパン移動量
const MAX_STEP_DELTA = 0.5; // 1イベントあたりの正規化移動量クランプ

export class CameraPointerController {
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private activeMouseButton: number | null = null;
  private prevTouchCenter: { x: number; y: number } | null = null;
  private enabled = false;

  private readonly target: CameraPointerOffset = {
    offsetX: 0,
    offsetY: 0,
    yaw: 0,
    pitch: 0,
  };

  readonly current: CameraPointerOffset = {
    offsetX: 0,
    offsetY: 0,
    yaw: 0,
    pitch: 0,
  };

  constructor(private readonly targetElement: HTMLElement) {
    targetElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    targetElement.addEventListener('contextmenu', this.onContextMenu);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private isInteracting(): boolean {
    if (this.activeMouseButton !== null) return true;
    return this.pointers.size > 0;
  }

  private getTouchCenter(): { x: number; y: number } | null {
    if (this.pointers.size === 0) return null;
    let sx = 0;
    let sy = 0;
    for (const p of this.pointers.values()) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / this.pointers.size, y: sy / this.pointers.size };
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled) return;

    if (e.pointerType === 'mouse') {
      if (e.button === 0 || e.button === 1 || e.button === 2) {
        this.activeMouseButton = e.button;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
    } else {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.prevTouchCenter = this.getTouchCenter();
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled) return;
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;

    if (e.pointerType === 'mouse') {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;

      if (this.activeMouseButton === 0) {
        this.applyRotate(dx, dy);
      } else if (
        this.activeMouseButton === 1 ||
        this.activeMouseButton === 2
      ) {
        this.applyPan(dx, dy);
      }
    } else {
      prev.x = e.clientX;
      prev.y = e.clientY;
      const center = this.getTouchCenter();
      if (center && this.prevTouchCenter) {
        const dx = center.x - this.prevTouchCenter.x;
        const dy = center.y - this.prevTouchCenter.y;
        if (this.pointers.size === 1) {
          this.applyRotate(dx, dy);
        } else if (this.pointers.size >= 2) {
          this.applyPan(dx, dy);
        }
      }
      this.prevTouchCenter = center;
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    if (e.pointerType === 'mouse') {
      if (this.pointers.size === 0) {
        this.activeMouseButton = null;
      }
    } else {
      this.prevTouchCenter = this.getTouchCenter();
    }
  };

  private getShortSide(): number {
    const w = this.targetElement.clientWidth || window.innerWidth;
    const h = this.targetElement.clientHeight || window.innerHeight;
    return Math.max(1, Math.min(w, h));
  }

  private applyRotate(dx: number, dy: number): void {
    const shortSide = this.getShortSide();
    const nx = clamp(dx / shortSide, -MAX_STEP_DELTA, MAX_STEP_DELTA);
    const ny = clamp(dy / shortSide, -MAX_STEP_DELTA, MAX_STEP_DELTA);
    this.target.yaw = clamp(
      this.target.yaw - nx * ROTATE_SENSITIVITY,
      -MAX_YAW_RAD,
      MAX_YAW_RAD
    );
    this.target.pitch = clamp(
      this.target.pitch - ny * ROTATE_SENSITIVITY,
      -MAX_PITCH_RAD,
      MAX_PITCH_RAD
    );
  }

  private applyPan(dx: number, dy: number): void {
    const shortSide = this.getShortSide();
    const nx = clamp(dx / shortSide, -MAX_STEP_DELTA, MAX_STEP_DELTA);
    const ny = clamp(dy / shortSide, -MAX_STEP_DELTA, MAX_STEP_DELTA);
    this.target.offsetX = clamp(
      this.target.offsetX + nx * PAN_SENSITIVITY,
      -MAX_PAN_X,
      MAX_PAN_X
    );
    this.target.offsetY = clamp(
      this.target.offsetY - ny * PAN_SENSITIVITY,
      -MAX_PAN_Y,
      MAX_PAN_Y
    );
  }

  update(dtFrames: number): CameraPointerOffset {
    const step = Math.min(3.0, Math.max(0.2, dtFrames / 0.8));

    if (!this.isInteracting()) {
      const springDecay = Math.pow(0.88, step);
      this.target.offsetX *= springDecay;
      this.target.offsetY *= springDecay;
      this.target.yaw *= springDecay;
      this.target.pitch *= springDecay;
    }

    const followAlpha =
      1.0 - Math.pow(1.0 - (this.isInteracting() ? 0.38 : 0.24), step);
    this.current.offsetX +=
      (this.target.offsetX - this.current.offsetX) * followAlpha;
    this.current.offsetY +=
      (this.target.offsetY - this.current.offsetY) * followAlpha;
    this.current.yaw += (this.target.yaw - this.current.yaw) * followAlpha;
    this.current.pitch +=
      (this.target.pitch - this.current.pitch) * followAlpha;

    return this.current;
  }
}
