// Blue free-floating inversion sphere for the Möbius cube grid.
// Manages its own Three.js objects, keyboard input, and SHIFT+drag radius control.
// ENTER applies spherical inversion to every cube in the scene.

import * as THREE from 'three';
import type { DodecInstance, DodecScene } from '../scene/DodecScene';
import {
  invertVertices,
  ensureOutwardNormals,
  createGlowSprite,
  fresnelVert,
  fresnelFrag,
  MIN_RADIUS,
  MAX_RADIUS,
} from '../scene/DodecScene';

export interface MobiusInversionOptions {
  initialRadius?: number;
  initialPosition?: THREE.Vector3;
  movementVelocity?: number;
  tugMultiplier?: number;
  /** Host element for the floating S(a,r) HUD label. */
  labelHost?: HTMLElement;
}

const isTypingTarget = (el: EventTarget | null): boolean => {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return type === 'text' || type === 'password' || type === 'search' ||
           type === 'email' || type === 'url' || type === 'tel' || type === 'number';
  }
  return false;
};

export class MobiusInversion {
  private readonly sphere: THREE.Mesh;
  private readonly glowSprite: THREE.Sprite;
  private readonly centerDot: THREE.Sprite;
  private readonly sphereGeo: THREE.SphereGeometry;

  private readonly dodecScene: DodecScene;
  private readonly threeScene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;

  private centerPos = new THREE.Vector3();
  private radius = 1.0;
  private movementVelocity = 3.5;
  private tugMultiplier = 1.0;

  // Drag state.
  private isDragging = false;
  private dragStartRadius = 0;
  private dragStartClientY = 0;
  private dragCameraDist = 0;

  // SHIFT+click face detection.
  private faceClickPending = false;
  private faceClickFaceId: number | null = null;
  private faceClickStartPos: { x: number; y: number } | null = null;

  // Sphere grid lines (latitude / longitude).
  private readonly gridLinesGroup: THREE.Group;
  private readonly gridLinesMat: THREE.LineBasicMaterial;

  // Floating HUD label.
  private readonly sphereLabel: HTMLDivElement | null = null;

  // Continuous keyboard movement.
  private readonly pressedKeys = new Set<string>();
  private attached = false;

  // Update handlers.
  private readonly updateHandlers: ((ctrl: MobiusInversion) => void)[] = [];
  private readonly inversionHandlers: (() => void)[] = [];

  // Live preview state.
  private livePreviewEnabled = false;
  private livePreviewBaselines: Map<number, {
    verticesLocal: Float32Array;
    faces: Uint16Array;
    groupPos: THREE.Vector3;
  }> | null = null;

  // Bound handlers for cleanup.
  private readonly _onKeyDown: (e: KeyboardEvent) => void;
  private readonly _onKeyUp: (e: KeyboardEvent) => void;
  private readonly _onBlur: () => void;
  private readonly _onPointerDown: (e: PointerEvent) => void;
  private readonly _onPointerMove: (e: PointerEvent) => void;
  private readonly _onPointerUp: (e: PointerEvent) => void;

  constructor(scene: DodecScene, options?: MobiusInversionOptions) {
    this.dodecScene = scene;
    this.threeScene = scene.threeScene;
    this.camera = scene.handles.camera;
    this.domElement = scene.renderer.domElement;

    if (options?.initialPosition) this.centerPos.copy(options.initialPosition);
    this.radius = options?.initialRadius ?? 1.0;
    this.movementVelocity = options?.movementVelocity ?? 3.5;
    this.tugMultiplier = options?.tugMultiplier ?? 1.0;

    this.sphereGeo = new THREE.SphereGeometry(1, 64, 32);

    this.sphere = this._createBlueSphere();
    this.glowSprite = createGlowSprite('#4488ff');
    this.glowSprite.renderOrder = 999;
    this.glowSprite.scale.set(0.35, 0.35, 1);

    this.centerDot = createGlowSprite('#00ccff');
    this.centerDot.renderOrder = 1000;
    this.centerDot.scale.set(0.06, 0.06, 1);

    // Grid lines (must exist before _syncVisuals references them).
    this.gridLinesMat = new THREE.LineBasicMaterial({
      color: '#4488ff',
      transparent: true,
      opacity: 0.3,
      depthTest: true,
      depthWrite: false,
    });
    this.gridLinesGroup = this._createGridLines();
    this.gridLinesGroup.renderOrder = 997;

    this.threeScene.add(this.sphere);
    this.threeScene.add(this.glowSprite);
    this.threeScene.add(this.centerDot);
    this.threeScene.add(this.gridLinesGroup);

    this._syncVisuals();

    // HUD label.
    if (options?.labelHost) {
      this.sphereLabel = document.createElement('div');
      this.sphereLabel.id = 'sphere-label';
      this.sphereLabel.textContent = 'S(0.00, 0.00, 0.00; 1.00)';
      options.labelHost.appendChild(this.sphereLabel);
    }

    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onKeyUp = (e) => this._handleKeyUp(e);
    this._onBlur = () => this.pressedKeys.clear();
    this._onPointerDown = (e) => this._handlePointerDown(e);
    this._onPointerMove = (e) => this._handlePointerMove(e);
    this._onPointerUp = (e) => this._handlePointerUp(e);

    this._installKeyboard();
    this._installPointer();
  }

  // ---- Public API ----

  setCenter(x: number, y: number, z: number): void {
    this.centerPos.set(x, y, z);
    this._syncVisuals();
    this._notifyUpdate();
  }

  setRadius(r: number): void {
    this.radius = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, r));
    this._syncVisuals();
    this._notifyUpdate();
  }

  setMovementVelocity(v: number): void { this.movementVelocity = v; }
  setTugMultiplier(m: number): void { this.tugMultiplier = m; }

  getCenter(): THREE.Vector3 { return this.centerPos.clone(); }
  getRadius(): number { return this.radius; }

  onUpdate(handler: (ctrl: MobiusInversion) => void): () => void {
    this.updateHandlers.push(handler);
    return () => {
      const i = this.updateHandlers.indexOf(handler);
      if (i >= 0) this.updateHandlers.splice(i, 1);
    };
  }

  onInversion(handler: () => void): () => void {
    this.inversionHandlers.push(handler);
    return () => {
      const i = this.inversionHandlers.indexOf(handler);
      if (i >= 0) this.inversionHandlers.splice(i, 1);
    };
  }

  applyInversion(): void {
    const instances = this.dodecScene.instances;
    if (instances.length === 0) return;

    for (const inst of instances) {
      if (!inst.group.visible) continue;

      const newVerts = invertVertices(inst, this.centerPos, this.radius);
      const correctedFaces = ensureOutwardNormals(
        newVerts, inst.data.faces,
        inst.data.numFaces, inst.data.vertsPerFace,
      );

      inst.rebuildGeometry(
        newVerts, correctedFaces,
        this.dodecScene.spec,
        this.dodecScene.cellMat, this.dodecScene.edgeMat,
        this.dodecScene.cylinderGeo, this.dodecScene.cylinderMat,
      );
      // Vertices are now in world space — reset group position.
      inst.group.position.set(0, 0, 0);
    }

    for (const h of this.inversionHandlers) h();
  }

  // ---- Live preview ----

  setLivePreview(enabled: boolean): void {
    if (enabled === this.livePreviewEnabled) return;
    this.livePreviewEnabled = enabled;
    if (enabled) {
      this._startLivePreview();
    } else {
      this._stopLivePreview();
    }
  }

  isLivePreviewEnabled(): boolean {
    return this.livePreviewEnabled;
  }

  private _snapshotInstanceBaseline(inst: DodecInstance): void {
    if (!this.livePreviewBaselines) return;
    if (this.livePreviewBaselines.has(inst.id)) return;
    this.livePreviewBaselines.set(inst.id, {
      verticesLocal: new Float32Array(inst.data.verticesLocal),
      faces: new Uint16Array(inst.data.faces),
      groupPos: inst.group.position.clone(),
    });
  }

  private _startLivePreview(): void {
    this.livePreviewBaselines = new Map();
    for (const inst of this.dodecScene.instances) {
      if (!inst.group.visible) continue;
      this._snapshotInstanceBaseline(inst);
    }
    this._applyLivePreview();
  }

  private _stopLivePreview(): void {
    if (!this.livePreviewBaselines) return;
    for (const inst of this.dodecScene.instances) {
      const b = this.livePreviewBaselines.get(inst.id);
      if (!b) continue;
      inst.rebuildGeometry(
        b.verticesLocal, b.faces,
        this.dodecScene.spec,
        this.dodecScene.cellMat, this.dodecScene.edgeMat,
        this.dodecScene.cylinderGeo, this.dodecScene.cylinderMat,
      );
      inst.group.position.copy(b.groupPos);
    }
    this.livePreviewBaselines = null;
    for (const h of this.inversionHandlers) h();
  }

  private _applyLivePreview(): void {
    if (!this.livePreviewBaselines) return;
    for (const inst of this.dodecScene.instances) {
      if (!inst.group.visible) continue;
      this._snapshotInstanceBaseline(inst);
      const b = this.livePreviewBaselines.get(inst.id)!;

      // Temporary restore baseline so invertVertices reads original data.
      const savedVerts = inst.data.verticesLocal;
      const savedFaces = inst.data.faces;
      const savedPos = inst.group.position.clone();
      inst.data.verticesLocal = b.verticesLocal;
      inst.data.faces = b.faces;
      inst.group.position.copy(b.groupPos);
      inst.group.updateMatrixWorld();

      const newVerts = invertVertices(inst, this.centerPos, this.radius);
      const correctedFaces = ensureOutwardNormals(
        newVerts, inst.data.faces,
        inst.data.numFaces, inst.data.vertsPerFace,
      );

      // Restore live data (rebuildGeometry will overwrite inst.data anyway).
      inst.data.verticesLocal = savedVerts;
      inst.data.faces = savedFaces;
      inst.group.position.copy(savedPos);

      inst.rebuildGeometry(
        newVerts, correctedFaces,
        this.dodecScene.spec,
        this.dodecScene.cellMat, this.dodecScene.edgeMat,
        this.dodecScene.cylinderGeo, this.dodecScene.cylinderMat,
      );
      inst.group.position.set(0, 0, 0);
    }
    for (const h of this.inversionHandlers) h();
  }

  tick(dt: number): void {
    // Keep fresnel camera uniform in sync.
    (this.sphere.material as THREE.ShaderMaterial)
      .uniforms.uCameraPos.value.copy(this.camera.position);

    let dx = 0, dy = 0, dz = 0;
    if (this.pressedKeys.has('ArrowRight')) dx += this.movementVelocity * dt;
    if (this.pressedKeys.has('ArrowLeft'))  dx -= this.movementVelocity * dt;
    if (this.pressedKeys.has('ArrowUp'))    dz -= this.movementVelocity * dt;
    if (this.pressedKeys.has('ArrowDown'))  dz += this.movementVelocity * dt;
    if (this.pressedKeys.has('Shift+ArrowUp'))   dy += this.movementVelocity * dt;
    if (this.pressedKeys.has('Shift+ArrowDown')) dy -= this.movementVelocity * dt;

    if (dx !== 0 || dy !== 0 || dz !== 0) {
      this.centerPos.x += dx;
      this.centerPos.y += dy;
      this.centerPos.z += dz;
      this._syncVisuals();
      this._notifyUpdate();
    }

    this._updateLabel();
  }

  dispose(): void {
    this._uninstallKeyboard();
    this._uninstallPointer();
    this.threeScene.remove(this.sphere);
    this.threeScene.remove(this.glowSprite);
    this.threeScene.remove(this.centerDot);
    this.threeScene.remove(this.gridLinesGroup);
    this.sphereGeo.dispose();
    (this.sphere.material as THREE.Material).dispose();
    (this.glowSprite.material as THREE.Material).dispose();
    (this.glowSprite.material as THREE.SpriteMaterial).map?.dispose();
    (this.centerDot.material as THREE.Material).dispose();
    (this.centerDot.material as THREE.SpriteMaterial).map?.dispose();
    this.gridLinesGroup.children.forEach((c) => {
      if (c instanceof THREE.Line) c.geometry.dispose();
    });
    this.gridLinesMat.dispose();
    if (this.sphereLabel) this.sphereLabel.remove();
  }

  // ---- Private: Three.js objects ----

  private _createBlueSphere(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      vertexShader: fresnelVert,
      fragmentShader: fresnelFrag,
      uniforms: {
        uCameraPos: { value: this.camera.position.clone() },
        uColor: { value: new THREE.Color('#4488ff') },
      },
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    mesh.renderOrder = 998;
    return mesh;
  }

  private _createGridLines(): THREE.Group {
    const group = new THREE.Group();
    const segments = 48;

    // 6 longitude (meridian) circles at theta = i * π/3.
    for (let i = 0; i < 6; i++) {
      const theta = (i / 6) * Math.PI;
      const positions = new Float32Array((segments + 1) * 3);
      for (let j = 0; j <= segments; j++) {
        const phi = (j / segments) * 2 * Math.PI;
        positions[j * 3]     = Math.cos(phi) * Math.cos(theta);
        positions[j * 3 + 1] = Math.sin(phi);
        positions[j * 3 + 2] = Math.cos(phi) * Math.sin(theta);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      group.add(new THREE.Line(geo, this.gridLinesMat));
    }

    // 3 latitude (parallel) circles at phi = π/6, π/2, 5π/6.
    const phiAngles = [Math.PI / 6, Math.PI / 2, 5 * Math.PI / 6];
    for (const phi of phiAngles) {
      const y = Math.sin(phi);
      const r = Math.cos(phi);
      const positions = new Float32Array((segments + 1) * 3);
      for (let j = 0; j <= segments; j++) {
        const theta = (j / segments) * 2 * Math.PI;
        positions[j * 3]     = Math.cos(theta) * r;
        positions[j * 3 + 1] = y;
        positions[j * 3 + 2] = Math.sin(theta) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      group.add(new THREE.Line(geo, this.gridLinesMat));
    }

    return group;
  }

  private _updateLabel(): void {
    if (!this.sphereLabel) return;

    // Project a point above the sphere to screen space.
    const vec = this.centerPos.clone();
    vec.y += this.radius * 1.4;
    vec.project(this.camera);

    if (vec.z > 1) {
      this.sphereLabel.style.opacity = '0';
      return;
    }

    this.sphereLabel.style.opacity = '1';
    const x = (vec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-vec.y * 0.5 + 0.5) * window.innerHeight;
    this.sphereLabel.style.left = x + 'px';
    this.sphereLabel.style.top = y + 'px';

    const c = this.centerPos;
    this.sphereLabel.textContent =
      `S(${c.x.toFixed(2)}, ${c.y.toFixed(2)}, ${c.z.toFixed(2)}; ${this.radius.toFixed(2)})`;
  }

  private _syncVisuals(): void {
    this.sphere.position.copy(this.centerPos);
    this.sphere.scale.setScalar(this.radius);
    this.glowSprite.position.copy(this.centerPos);
    this.centerDot.position.copy(this.centerPos);
    this.gridLinesGroup.position.copy(this.centerPos);
    this.gridLinesGroup.scale.setScalar(this.radius);
  }

  private _notifyUpdate(): void {
    for (const h of this.updateHandlers) h(this);
    if (this.livePreviewEnabled) this._applyLivePreview();
  }

  // ---- Keyboard ----

  private _installKeyboard(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  private _uninstallKeyboard(): void {
    this.attached = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }

  private _handleKeyDown(e: KeyboardEvent): void {
    if (isTypingTarget(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();

    switch (e.key) {
      case 'ArrowLeft':
        this.pressedKeys.add('ArrowLeft');
        break;
      case 'ArrowRight':
        this.pressedKeys.add('ArrowRight');
        break;
      case 'ArrowUp':
        this.pressedKeys.add(e.shiftKey ? 'Shift+ArrowUp' : 'ArrowUp');
        break;
      case 'ArrowDown':
        this.pressedKeys.add(e.shiftKey ? 'Shift+ArrowDown' : 'ArrowDown');
        break;
      case 'Enter':
        if (!e.shiftKey && !this.livePreviewEnabled) this.applyInversion();
        break;
    }
  }

  private _handleKeyUp(e: KeyboardEvent): void {
    this.pressedKeys.delete(e.key);
    this.pressedKeys.delete('Shift+' + e.key);
  }

  // ---- Pointer (SHIFT + drag for radius) ----

  private _installPointer(): void {
    this.domElement.addEventListener('pointerdown', this._onPointerDown, true);
    this.domElement.addEventListener('pointermove', this._onPointerMove, true);
    this.domElement.addEventListener('pointerup', this._onPointerUp, true);
  }

  private _uninstallPointer(): void {
    this.domElement.removeEventListener('pointerdown', this._onPointerDown, true);
    this.domElement.removeEventListener('pointermove', this._onPointerMove, true);
    this.domElement.removeEventListener('pointerup', this._onPointerUp, true);
  }

  private _handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    if (!e.shiftKey) return;
    if (e.altKey) return; // let SHIFT+ALT events pass through to DodecScene
    e.stopPropagation();

    // Check if the pointer is on a cube face → SHIFT+click grid reflection.
    const faceId = this.dodecScene.raycastFace(e.clientX, e.clientY);
    if (faceId !== null) {
      this.faceClickPending = true;
      this.faceClickFaceId = faceId;
      this.faceClickStartPos = { x: e.clientX, y: e.clientY };
      this.domElement.setPointerCapture(e.pointerId);
      return;
    }

    // Not on a face → radius drag.
    this.isDragging = true;
    this.dragStartRadius = this.radius;
    this.dragStartClientY = e.clientY;
    this.dragCameraDist = this.camera.position.distanceTo(this.centerPos);
    this.domElement.setPointerCapture(e.pointerId);
  }

  private _handlePointerMove(e: PointerEvent): void {
    // If a face-click is pending and the pointer moves too far, cancel it.
    if (this.faceClickPending && this.faceClickStartPos) {
      const dx = e.clientX - this.faceClickStartPos.x;
      const dy = e.clientY - this.faceClickStartPos.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        this.faceClickPending = false;
        this.faceClickFaceId = null;
        this.faceClickStartPos = null;
        this.domElement.releasePointerCapture(e.pointerId);
      }
      return;
    }

    if (!this.isDragging) return;
    const dy = (this.dragStartClientY - e.clientY) / this.domElement.clientHeight;
    const radiusDelta = dy * Math.max(this.dragCameraDist, 1.0) * 2.0 * this.tugMultiplier;
    const newR = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, this.dragStartRadius + radiusDelta));
    this.setRadius(newR);
  }

  private _handlePointerUp(e: PointerEvent): void {
    if (e.button !== 0) return;

    // SHIFT+click on a face → reflect entire grid.
    if (this.faceClickPending) {
      this.faceClickPending = false;
      this.domElement.releasePointerCapture(e.pointerId);

      if (this.faceClickStartPos && this.faceClickFaceId !== null) {
        const dx = e.clientX - this.faceClickStartPos.x;
        const dy = e.clientY - this.faceClickStartPos.y;
        if (Math.abs(dx) <= 3 && Math.abs(dy) <= 3) {
          this.dodecScene.invertGridFromFace(this.faceClickFaceId);
        }
      }
      this.faceClickFaceId = null;
      this.faceClickStartPos = null;
      return;
    }

    if (!this.isDragging) return;
    this.isDragging = false;
    this.domElement.releasePointerCapture(e.pointerId);
  }
}
