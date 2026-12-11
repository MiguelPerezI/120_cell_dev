// Legacy keyboard controls: r/R, f/F, v/V, b/B (Explode m/M was retired).
// Press-and-hold sets a per-frame rate; release zeroes it. This matches how
// the legacy program's increments felt (tap-tap-tap → tiny nudges) but also
// supports holding keys down for smooth motion.

import type { Scene120Cell } from '../scene/Scene120Cell';

// True when focus is in a text-editable element. Used to ignore key
// events that the user is meaning to type into a textarea/input rather
// than drive the polytope with. Range sliders are *not* typing targets —
// keys on a focused slider should still control the scene.
const TYPABLE_INPUT_TYPES = new Set([
  'text', 'password', 'search', 'email', 'url', 'tel', 'number',
]);
const isTypingTarget = (el: EventTarget | null): boolean => {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    return TYPABLE_INPUT_TYPES.has((el as HTMLInputElement).type);
  }
  return el.isContentEditable;
};

const V_RATE = 0.7;   // rad/s for ZW spin (feels snappy like legacy tap)
const B_RATE = 0.9;   // contract units/s
const R_RATE = 1.0;   // orbit rate scalar
const F_RATE = 6.0;   // dolly speed (world units/s)

export class MainKeyboard {
  private readonly scene: Scene120Cell;
  private readonly pressed = new Set<string>();
  private attached = false;
  private active = true;

  constructor(scene: Scene120Cell) {
    this.scene = scene;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.pressed.clear();
    this.zeroRates();
  }

  /** Enable/disable *input handling* without detaching listeners. */
  setActive(on: boolean): void {
    this.active = on;
    if (!on) {
      this.pressed.clear();
      this.zeroRates();
    }
  }

  tick(dt: number): void {
    if (!this.active) return;
    const orbit = this.scene.handles.orbit;
    // Camera orbit: manual azimuth via spherical offset on the OrbitControls' target-relative position.
    // OrbitControls doesn't expose azimuth directly, so use autoRotate while 'r' is held.
    const forward = this.pressed.has('r');
    const backward = this.pressed.has('R');
    if (forward || backward) {
      orbit.autoRotate = true;
      orbit.autoRotateSpeed = (backward ? -1 : 1) * R_RATE * 2.0;
    } else {
      orbit.autoRotate = false;
    }

    // Dolly in/out with f/F.
    const cam = this.scene.handles.camera;
    let dolly = 0;
    if (this.pressed.has('F')) dolly -= F_RATE * dt; // zoom in (closer)
    if (this.pressed.has('f')) dolly += F_RATE * dt; // zoom out
    if (dolly !== 0) {
      const dir = cam.position.clone().sub(orbit.target).normalize();
      const newPos = cam.position.clone().add(dir.multiplyScalar(dolly));
      const dist = newPos.distanceTo(orbit.target);
      if (dist >= orbit.minDistance && dist <= orbit.maxDistance) {
        cam.position.copy(newPos);
      }
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;

    // CTRL+Z / CTRL+Y: undo/redo cell hide (LIFO).
    if (e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
      if (isTypingTarget(e.target)) return;
      if (e.key === 'z' || e.key === 'Z') {
        this.scene.undoHide();
      } else {
        this.scene.redoHide();
      }
      e.preventDefault();
      return;
    }

    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isTypingTarget(e.target)) return;

    const k = e.key;
    if ('rRfFvVbB'.includes(k)) {
      this.pressed.add(k);
      this.updateRates();
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    if (this.pressed.delete(e.key)) {
      this.updateRates();
      e.preventDefault();
    }
  };

  private onBlur = (): void => {
    this.pressed.clear();
    this.updateRates();
  };

  private updateRates(): void {
    const s = this.scene;
    s.angleZWRate = (this.pressed.has('v') ? V_RATE : 0) - (this.pressed.has('V') ? V_RATE : 0);
    s.contractRate = (this.pressed.has('b') ? B_RATE : 0) - (this.pressed.has('B') ? B_RATE : 0);
  }

  private zeroRates(): void {
    const s = this.scene;
    s.angleZWRate = 0;
    s.explodeRate = 0;
    s.contractRate = 0;
  }
}
