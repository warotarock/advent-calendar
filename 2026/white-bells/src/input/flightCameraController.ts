import * as THREE from 'three';

const DBLCLICK_PAIR_MS = 400;
const DBLCLICK_MAX_MOVE_PX = 16;
const DBLCLICK_SERIES_INTERVAL_MS = 1800;
const FORWARD_SPEED = 5.0;
const STRAFE_SPEED = 5.0 / 3.0; // 旧作(5.0)の約1/3
const HOVER_SPEED = 2.5;
const MOUSE_ROT_SENSITIVITY = 0.0005;
const ROT_DAMPING = 0.9;

export class FlightCameraController {
  private enabled = false;
  private active = false;

  private dblClickCount = 0;
  private lastDblClickTime = 0;
  private pendingClickTime = 0;
  private pendingClickX = 0;
  private pendingClickY = 0;
  private hasPendingClick = false;

  private isLeftDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pendingDeltaX = 0;
  private pendingDeltaY = 0;

  private readonly pressedKeys = new Set<string>();

  private readonly location = new THREE.Vector3();
  private readonly rotation = new THREE.Vector3(); // [yaw, pitch, 0]
  private readonly rotationSpeed = new THREE.Vector3();
  private readonly flightMatrix = new THREE.Matrix4();

  private readonly tmpRotMat = new THREE.Matrix4();
  private readonly tmpRotXMat = new THREE.Matrix4();
  private readonly tmpMoveVec = new THREE.Vector3();

  private hasPendingEnter = false;

  constructor(targetElement: HTMLElement) {
    targetElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.active = false;
      this.dblClickCount = 0;
      this.hasPendingClick = false;
      this.isLeftDragging = false;
      this.pressedKeys.clear();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  private handleDoubleClickDetected(now: number): void {
    if (this.active) {
      // フライトモード中は1回のダブルクリックで通常モードへ戻る
      this.active = false;
      this.dblClickCount = 0;
      this.hasPendingClick = false;
      this.isLeftDragging = false;
      this.pressedKeys.clear();
      return;
    }

    if (now - this.lastDblClickTime <= DBLCLICK_SERIES_INTERVAL_MS) {
      this.dblClickCount++;
    } else {
      this.dblClickCount = 1;
    }
    this.lastDblClickTime = now;

    if (this.dblClickCount >= 3) {
      this.dblClickCount = 0;
      this.hasPendingClick = false;
      this.active = true;
      this.hasPendingEnter = true;
      this.isLeftDragging = false;
      this.pendingDeltaX = 0;
      this.pendingDeltaY = 0;
    }
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;

    const now = performance.now();
    if (
      this.hasPendingClick &&
      now - this.pendingClickTime <= DBLCLICK_PAIR_MS &&
      Math.hypot(e.clientX - this.pendingClickX, e.clientY - this.pendingClickY) <=
        DBLCLICK_MAX_MOVE_PX
    ) {
      this.hasPendingClick = false;
      this.handleDoubleClickDetected(now);
    } else {
      this.hasPendingClick = true;
      this.pendingClickTime = now;
      this.pendingClickX = e.clientX;
      this.pendingClickY = e.clientY;
    }

    if (this.active) {
      this.isLeftDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled || !this.active || !this.isLeftDragging) return;
    if (e.pointerType !== 'mouse') return;

    this.pendingDeltaX += this.lastMouseX - e.clientX;
    this.pendingDeltaY += this.lastMouseY - e.clientY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button === 0) {
      this.isLeftDragging = false;
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || !this.active) return;
    this.pressedKeys.add(e.code);
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
  };

  private isPressing(codeA: string, codeB?: string): boolean {
    return (
      this.pressedKeys.has(codeA) ||
      (codeB !== undefined && this.pressedKeys.has(codeB))
    );
  }

  private enterFromCameraMatrix(cameraViewWorldMatrix: THREE.Matrix4): void {
    const e = cameraViewWorldMatrix.elements;
    this.location.set(e[12], e[13], e[14]);

    // Rz(yaw) * Rx(pitch) の -Z 軸（前方ベクトル）は (-sin(yaw)*sin(pitch), cos(yaw)*sin(pitch), -cos(pitch))
    const fx = -e[8];
    const fy = -e[9];
    const fz = -e[10];
    const yaw = Math.atan2(-fx, fy);
    const pitch = Math.acos(Math.max(-1, Math.min(1, -fz)));

    this.rotation.set(yaw, pitch, 0);
    this.rotationSpeed.set(0, 0, 0);
  }

  update(currentCameraViewWorldMatrix: THREE.Matrix4): THREE.Matrix4 | undefined {
    if (!this.enabled || !this.active) {
      return undefined;
    }

    if (this.hasPendingEnter) {
      this.hasPendingEnter = false;
      this.enterFromCameraMatrix(currentCameraViewWorldMatrix);
    }

    if (this.isLeftDragging) {
      this.rotationSpeed.x += this.pendingDeltaX * MOUSE_ROT_SENSITIVITY;
      this.rotationSpeed.y += this.pendingDeltaY * MOUSE_ROT_SENSITIVITY;
    }
    this.pendingDeltaX = 0;
    this.pendingDeltaY = 0;

    this.rotationSpeed.multiplyScalar(ROT_DAMPING);
    this.rotation.add(this.rotationSpeed);

    this.tmpRotMat.makeRotationZ(this.rotation.x);
    this.tmpRotXMat.makeRotationX(this.rotation.y);
    this.tmpRotMat.multiply(this.tmpRotXMat);

    const r = this.tmpRotMat.elements;
    this.tmpMoveVec.set(0, 0, 0);

    // 左右平行移動 (旧作の1/3速度)
    if (this.isPressing('KeyA', 'ArrowLeft')) {
      this.tmpMoveVec.x -= r[0] * STRAFE_SPEED;
      this.tmpMoveVec.y -= r[1] * STRAFE_SPEED;
      this.tmpMoveVec.z -= r[2] * STRAFE_SPEED;
    }
    if (this.isPressing('KeyD', 'ArrowRight')) {
      this.tmpMoveVec.x += r[0] * STRAFE_SPEED;
      this.tmpMoveVec.y += r[1] * STRAFE_SPEED;
      this.tmpMoveVec.z += r[2] * STRAFE_SPEED;
    }

    // Space押下中は上下移動、非押下時は前後移動
    if (this.isPressing('Space')) {
      if (this.isPressing('KeyW', 'ArrowUp')) {
        this.tmpMoveVec.x += r[4] * HOVER_SPEED;
        this.tmpMoveVec.y += r[5] * HOVER_SPEED;
        this.tmpMoveVec.z += r[6] * HOVER_SPEED;
      }
      if (this.isPressing('KeyS', 'ArrowDown')) {
        this.tmpMoveVec.x -= r[4] * HOVER_SPEED;
        this.tmpMoveVec.y -= r[5] * HOVER_SPEED;
        this.tmpMoveVec.z -= r[6] * HOVER_SPEED;
      }
    } else {
      if (this.isPressing('KeyW', 'ArrowUp')) {
        this.tmpMoveVec.x -= r[8] * FORWARD_SPEED;
        this.tmpMoveVec.y -= r[9] * FORWARD_SPEED;
        this.tmpMoveVec.z -= r[10] * FORWARD_SPEED;
      }
      if (this.isPressing('KeyS', 'ArrowDown')) {
        this.tmpMoveVec.x += r[8] * FORWARD_SPEED;
        this.tmpMoveVec.y += r[9] * FORWARD_SPEED;
        this.tmpMoveVec.z += r[10] * FORWARD_SPEED;
      }
    }

    this.location.add(this.tmpMoveVec);

    this.flightMatrix
      .makeTranslation(this.location.x, this.location.y, this.location.z)
      .multiply(this.tmpRotMat);

    return this.flightMatrix;
  }
}
