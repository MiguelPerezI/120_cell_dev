// Toddler mode: multi-touch and keypresses randomize rotation speeds and
// axes. Each finger gets its own knob so multiple touches all do something
// visible. Explode, contract, color, bloom, scale, particles are never
// touched — those stay fixed from the splash screen.

import type { Scene120Cell } from '../scene/Scene120Cell';
import { PLANES_4D } from '../scene/Scene120Cell';
import { ToddlerAudio } from '../audio/ToddlerAudio';

const BASELINE: { orbit3D: number; zw: number; extra: number } = {
  orbit3D: 0.8,
  zw: 0.35,
  extra: 0.0,
};

// Time constant for easing target → current (smaller = snappier).
const EASE_TAU_ACTIVE = 0.6; // s, how fast current catches up to target
const EASE_TAU_DECAY = 6.0;  // s, how fast target decays back to baseline when idle

const MAX_ORBIT3D = 2.5;
const MAX_ZW = 1.8;
const MAX_EXTRA = 1.4;

type Knob = 'orbit3D' | 'zw' | 'extra';

export class ToddlerInput {
  private readonly scene: Scene120Cell;
  private readonly audio: ToddlerAudio;
  private attached = false;
  private active = false;

  // Target (what the knob is aiming at) and current (eased value fed to the scene).
  private orbit3DTarget = BASELINE.orbit3D;
  private zwTarget = BASELINE.zw;
  private extraTarget = BASELINE.extra;

  private orbit3DCurrent = 0;
  private zwCurrent = 0;
  private extraCurrent = 0;

  private lastPerfTime = 0;

  // Per-pointer tracking: which knob each finger controls + last screen pos.
  private readonly pointerKnob = new Map<number, Knob>();
  private readonly pointerPrev = new Map<number, { x: number; y: number }>();

  constructor(scene: Scene120Cell, audio: ToddlerAudio) {
    this.scene = scene;
    this.audio = audio;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    const canvas = this.scene.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    const canvas = this.scene.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.pointerKnob.clear();
    this.pointerPrev.clear();
  }

  setActive(on: boolean): void {
    const wasActive = this.active;
    this.active = on;
    const orbit = this.scene.handles.orbit;
    const canvas = this.scene.renderer.domElement;

    if (on) {
      // Suppress browser pinch-zoom and scroll so multi-touch works.
      canvas.style.touchAction = 'none';

      // Disable manual drag so a toddler can't accidentally black-screen
      // the view; everything moves via auto-rotate + 4D spin.
      orbit.enabled = false;
      orbit.autoRotate = true;

      // Reset to calm baseline every time toddler mode is (re)entered.
      this.orbit3DTarget = BASELINE.orbit3D;
      this.zwTarget = BASELINE.zw;
      this.extraTarget = BASELINE.extra;
      this.orbit3DCurrent = orbit.autoRotateSpeed;
      this.zwCurrent = this.scene.angleZWRate;
      this.extraCurrent = this.scene.extraAngleRate;

      // Keep current extra plane; randomize once so it isn't stale.
      const p = PLANES_4D[Math.floor(Math.random() * PLANES_4D.length)];
      this.scene.drive.extraPlane = { a: p.a, b: p.b };

      this.pointerKnob.clear();
      this.pointerPrev.clear();
    } else if (wasActive) {
      canvas.style.touchAction = '';
      orbit.enabled = true;
      orbit.autoRotate = false;
      this.scene.angleZWRate = 0;
      this.scene.extraAngleRate = 0;
      this.pointerKnob.clear();
      this.pointerPrev.clear();
    }
  }

  tick(now: number): void {
    if (!this.active) return;

    const dt = this.lastPerfTime === 0 ? 0.016 : Math.min(now - this.lastPerfTime, 0.1);
    this.lastPerfTime = now;

    // Decay each target toward baseline so chaos doesn't compound forever.
    const decay = 1 - Math.exp(-dt / EASE_TAU_DECAY);
    this.orbit3DTarget = lerp(this.orbit3DTarget, BASELINE.orbit3D, decay);
    this.zwTarget = lerp(this.zwTarget, BASELINE.zw, decay);
    this.extraTarget = lerp(this.extraTarget, BASELINE.extra, decay);

    // Ease current values toward their targets.
    const k = 1 - Math.exp(-dt / EASE_TAU_ACTIVE);
    this.orbit3DCurrent = lerp(this.orbit3DCurrent, this.orbit3DTarget, k);
    this.zwCurrent = lerp(this.zwCurrent, this.zwTarget, k);
    this.extraCurrent = lerp(this.extraCurrent, this.extraTarget, k);

    // Push into the scene.
    this.scene.handles.orbit.autoRotateSpeed = this.orbit3DCurrent;
    this.scene.angleZWRate = this.zwCurrent;
    this.scene.extraAngleRate = this.extraCurrent;
  }

  // ---- Keyboard (unchanged) ----

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;
    // Let Shift+Escape through so ToddlerToggle can exit the mode.
    if (e.key === 'Escape' && e.shiftKey) return;
    e.preventDefault();
    this.randomize();
  };

  // ---- Multi-touch per-pointer ----

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    // Assign this finger to a random free knob.
    const used = new Set(this.pointerKnob.values());
    const knobs: Knob[] = ['orbit3D', 'zw', 'extra'];
    const free = knobs.filter((k) => !used.has(k));
    const knob =
      free.length > 0
        ? free[Math.floor(Math.random() * free.length)]
        : knobs[Math.floor(Math.random() * knobs.length)];
    this.pointerKnob.set(e.pointerId, knob);
    this.pointerPrev.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Immediate nudge on touch-down so it feels responsive.
    this.randomizeKnob(knob);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.active) return;
    const knob = this.pointerKnob.get(e.pointerId);
    if (knob === undefined) return;
    const prev = this.pointerPrev.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    const delta = Math.hypot(dx, dy);
    if (delta < 4) return; // dead zone for fat-finger jitter
    const sign = dx > 0 ? 1 : -1;
    const amount = Math.min(delta / 40, 1.0); // saturate at 40px drag
    this.nudgeKnob(knob, sign * amount);
    this.pointerPrev.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.pointerKnob.delete(e.pointerId);
    this.pointerPrev.delete(e.pointerId);
  };

  // ---- Knob manipulation ----

  private randomize(): void {
    const knobs: readonly Knob[] = ['orbit3D', 'zw', 'extra'];
    const knob = knobs[Math.floor(Math.random() * knobs.length)];
    this.randomizeKnob(knob);
  }

  private randomizeKnob(knob: Knob): void {
    const pauseRoll = Math.random() < 0.12;
    switch (knob) {
      case 'orbit3D':
        this.orbit3DTarget = pauseRoll ? 0 : randSym(MAX_ORBIT3D, 0.4);
        break;
      case 'zw':
        this.zwTarget = pauseRoll ? 0 : randSym(MAX_ZW, 0.3);
        break;
      case 'extra': {
        const p = PLANES_4D[Math.floor(Math.random() * PLANES_4D.length)];
        this.scene.drive.extraPlane = { a: p.a, b: p.b };
        this.extraTarget = pauseRoll ? 0 : randSym(MAX_EXTRA, 0.25);
        break;
      }
    }
    this.audio.pluck();
  }

  private nudgeKnob(knob: Knob, amount: number): void {
    const max = knob === 'orbit3D' ? MAX_ORBIT3D : knob === 'zw' ? MAX_ZW : MAX_EXTRA;
    const rate = amount * max * 0.6;
    switch (knob) {
      case 'orbit3D':
        this.orbit3DTarget = clampTarget(this.orbit3DTarget + rate, MAX_ORBIT3D);
        break;
      case 'zw':
        this.zwTarget = clampTarget(this.zwTarget + rate, MAX_ZW);
        break;
      case 'extra':
        this.extraTarget = clampTarget(this.extraTarget + rate, MAX_EXTRA);
        break;
    }
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampTarget(v: number, max: number): number {
  return Math.max(-max, Math.min(max, v));
}

// Random in [-max, -min] ∪ [min, max] — biased away from tiny values so
// the effect is perceptible.
function randSym(max: number, min: number): number {
  const sign = Math.random() < 0.5 ? -1 : 1;
  return sign * (min + Math.random() * (max - min));
}
