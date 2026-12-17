// Owns the three.js scene graph, camera, renderer, post-processing chain,
// and the per-frame update loop that drives the active polytope's
// geometry. Supports runtime swap between polytopes via setPolytope().

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { PolytopeGeometry, type DriveParams } from './PolytopeGeometry';
import { buildTopology } from './topology';
import {
  createBackgroundMaterial,
  createCellMaterial,
  createDepthFog,
  createEdgeMaterial,
  createStudioEnvironment,
  updateDepthFog,
  type BackgroundUniforms,
} from './materials';
import { VISUALS, hexToColor3 } from '../config/visuals';
import type { PolytopeSpec } from './polytopes/types';
import type { SnapshotData } from '../lib/stlExport';
import { CELL_120_SPEC } from './polytopes/cell120';

export interface SceneHandles {
  readonly bgUniforms: BackgroundUniforms;
  cellMesh: THREE.Mesh;
  edgeMesh: THREE.LineSegments;
  readonly cellGroup: THREE.Group;
  readonly camera: THREE.PerspectiveCamera;
  readonly orbit: OrbitControls;
  readonly renderer: THREE.WebGLRenderer;
}

/** Initial / Reset camera distance along +Z. */
export const DEFAULT_CAMERA_Z = VISUALS.camera.defaultZ;
const DEFAULT_CONTRACT = 0.35;

export type Plane4D = { a: 0 | 1 | 2 | 3; b: 0 | 1 | 2 | 3; name: string };

export const PLANES_4D: ReadonlyArray<Plane4D> = [
  { a: 0, b: 1, name: 'XY' },
  { a: 0, b: 2, name: 'XZ' },
  { a: 0, b: 3, name: 'XW' },
  { a: 1, b: 2, name: 'YZ' },
  { a: 1, b: 3, name: 'YW' },
  { a: 2, b: 3, name: 'ZW' }, // legacy default
];

export class Scene120Cell {
  readonly renderer: THREE.WebGLRenderer;
  readonly handles: SceneHandles;

  private readonly composer: EffectComposer;
  private readonly fog: THREE.Fog;
  private geometry!: PolytopeGeometry;
  private readonly cellMat: THREE.MeshStandardMaterial;
  private readonly edgeMat: THREE.LineBasicMaterial;
  private readonly clock: THREE.Clock;
  private readonly raycaster = new THREE.Raycaster();
  private readonly cellClickLeftHandlers: ((cellId: number, contract: number) => void)[] = [];
  private readonly cellClickRightHandlers: ((cellId: number) => void)[] = [];
  private readonly cellHiddenHandlers: ((hidden: ReadonlySet<number>) => void)[] = [];
  private readonly cellHoverHandlers: ((cellId: number | null, sx: number, sy: number) => void)[] = [];
  private readonly polytopeChangeHandlers: ((spec: PolytopeSpec) => void)[] = [];
  private readonly hiddenCells = new Set<number>();
  private readonly undoStack: number[] = [];
  private readonly redoStack: number[] = [];
  private hoverDirty = false;
  private hoverClientX = 0;
  private hoverClientY = 0;
  private lastHoverId: number | null = null;
  private readonly hoverCenter = new Float32Array(3);
  private readonly hoverNdc = new THREE.Vector3();
  // Precomputed sha256 of the slider value that arms the special cell click.
  // Hiding the literal here only thwarts casual snooping — anyone determined
  // can still brute-force 101 candidates over [0,1] step 0.01.
  private static readonly ARM_HASH =
    '0bf56cc40e84014dc3401457a1bcb79a256e56c97cbf693f155b78bf815fd106';
  private armedCells: ReadonlySet<number> = new Set();
  private spec!: PolytopeSpec;
  private trisPerCell = 1;

  // Drive state — owned here so every input source writes to one place.
  readonly drive: DriveParams = {
    angleZW: 0,
    extraPlane: { a: 0, b: 1 },
    extraAngle: 0,
    explode: 0,
    contract: DEFAULT_CONTRACT,
    focalMultiplier: 1.0,
  };

  // Per-frame rates set by input layers.
  angleZWRate = 0;
  extraAngleRate = 0;
  explodeRate = 0;
  contractRate = 0;

  /** When true, skip geometry updates and rendering (chat is open). */
  paused = false;

  constructor(canvas: HTMLCanvasElement, initialSpec: PolytopeSpec = CELL_120_SPEC) {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = VISUALS.renderer.toneMappingExposure;
    this.renderer = renderer;

    // --- Scene + lighting ---
    const scene = new THREE.Scene();
    scene.environment = createStudioEnvironment(renderer);
    scene.fog = createDepthFog();
    this.fog = scene.fog;

    const L = VISUALS.lights;
    scene.add(new THREE.HemisphereLight(
      hexToColor3(L.hemiSky),
      hexToColor3(L.hemiGround),
      L.hemiIntensity,
    ));
    const key = new THREE.DirectionalLight(hexToColor3(L.keyColor), L.keyIntensity);
    key.position.set(L.keyPos[0], L.keyPos[1], L.keyPos[2]);
    scene.add(key);
    const fill = new THREE.DirectionalLight(hexToColor3(L.fillColor), L.fillIntensity);
    fill.position.set(L.fillPos[0], L.fillPos[1], L.fillPos[2]);
    scene.add(fill);

    // --- Polytope group (geometry built via installPolytope below) ---
    this.cellMat = createCellMaterial();
    this.edgeMat = createEdgeMaterial();

    const cellGroup = new THREE.Group();
    scene.add(cellGroup);

    // --- Camera + Orbit ---
    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      1000,
    );
    camera.position.set(0, 0, DEFAULT_CAMERA_Z);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = VISUALS.camera.dampingFactor;
    orbit.minDistance = VISUALS.camera.minDistance;
    orbit.maxDistance = VISUALS.camera.maxDistance;
    orbit.autoRotate = false;
    orbit.autoRotateSpeed = 0.8;
    // Reserve right-click for cell-hide and middle-click for nothing.
    // Default OrbitControls maps RIGHT to PAN, which would tug the camera
    // every time the user tries to right-click-hide a cell.
    orbit.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: null,
      RIGHT: null,
    };

    // --- Background scene (separate, rendered first) ---
    const bgScene = new THREE.Scene();
    const bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const bgMat = createBackgroundMaterial();
    const bgGeo = new THREE.PlaneGeometry(2, 2);
    const bgMesh = new THREE.Mesh(bgGeo, bgMat);
    bgScene.add(bgMesh);

    // --- Post processing ---
    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(window.innerWidth, window.innerHeight);

    const bgPass = new RenderPass(bgScene, bgCamera);
    bgPass.clear = true;
    composer.addPass(bgPass);

    const mainPass = new RenderPass(scene, camera);
    mainPass.clear = false;
    composer.addPass(mainPass);

    const outPass = new OutputPass();
    composer.addPass(outPass);

    this.composer = composer;

    // Placeholder meshes; installPolytope replaces them below.
    const placeholderGeo = new THREE.BufferGeometry();
    const cellMesh = new THREE.Mesh(placeholderGeo, this.cellMat);
    const edgeMesh = new THREE.LineSegments(placeholderGeo, this.edgeMat);
    cellMesh.frustumCulled = false;
    edgeMesh.frustumCulled = false;
    edgeMesh.renderOrder = 1;
    cellGroup.add(cellMesh);
    cellGroup.add(edgeMesh);

    this.handles = {
      bgUniforms: bgMat.bgUniforms,
      cellMesh,
      edgeMesh,
      cellGroup,
      camera,
      orbit,
      renderer,
    };

    this.clock = new THREE.Clock();

    window.addEventListener('resize', () => this.handleResize());
    this.handleResize();

    // Honour the initial polytope's per-spec drive defaults before the
    // first geometry build so the very first frame is rendered correctly.
    this.drive.contract = initialSpec.defaultContract;
    this.drive.focalMultiplier = initialSpec.defaultFocalMultiplier;
    camera.position.set(0, 0, initialSpec.defaultCameraZ);

    this.installPolytope(initialSpec, /*emit*/ false);

    this.installClickHitTest();
    this.installHoverHitTest();
  }

  /** The active polytope spec. */
  get currentPolytope(): PolytopeSpec {
    return this.spec;
  }

  /**
   * Replace the active polytope. Disposes the previous geometry, builds the
   * new one, resets drive/camera/hidden state, and notifies listeners.
   * Cheap enough to call interactively.
   */
  setPolytope(spec: PolytopeSpec): void {
    if (this.spec && this.spec.id === spec.id) return;

    this.installPolytope(spec, /*emit*/ true);

    // Reset drive params + camera to a baseline pose so the new polytope
    // appears in its canonical orientation.
    this.drive.angleZW = 0;
    this.drive.extraAngle = 0;
    this.drive.explode = 0;
    this.drive.contract = spec.defaultContract;
    this.drive.focalMultiplier = spec.defaultFocalMultiplier;
    this.angleZWRate = 0;
    this.extraAngleRate = 0;
    this.explodeRate = 0;
    this.contractRate = 0;
    this.handles.camera.position.set(0, 0, spec.defaultCameraZ);
    this.handles.orbit.target.set(0, 0, 0);
    this.handles.orbit.update();

    // Hidden set must clear: cell ids don't translate between polytopes.
    if (this.hiddenCells.size > 0) {
      this.hiddenCells.clear();
      this.geometry.setHiddenCells(this.hiddenCells);
      this.undoStack.length = 0;
      this.redoStack.length = 0;
      this.emitHidden();
    }

    // Force hover refresh against the new geometry next frame.
    if (this.lastHoverId !== null) {
      this.lastHoverId = null;
      for (const h of this.cellHoverHandlers) h(null, 0, 0);
    }
  }

  private installPolytope(spec: PolytopeSpec, emit: boolean): void {
    // Tear down previous geometry.
    if (this.geometry) {
      this.geometry.dispose();
      this.handles.cellGroup.remove(this.handles.cellMesh);
      this.handles.cellGroup.remove(this.handles.edgeMesh);
    }

    this.spec = spec;
    this.armedCells = spec.armedCellIds;

    const topology = buildTopology(spec, spec.renderScale);
    this.geometry = new PolytopeGeometry(topology, spec);
    this.geometry.setHiddenCells(this.hiddenCells);
    this.trisPerCell = spec.facesPerCell * this.geometry.trisPerFace;

    const cellMesh = new THREE.Mesh(this.geometry.geometry, this.cellMat);
    cellMesh.frustumCulled = false;
    const edgeMesh = new THREE.LineSegments(this.geometry.edgeGeometry, this.edgeMat);
    edgeMesh.frustumCulled = false;
    edgeMesh.renderOrder = 1;
    this.handles.cellGroup.add(cellMesh);
    this.handles.cellGroup.add(edgeMesh);
    this.handles.cellMesh = cellMesh;
    this.handles.edgeMesh = edgeMesh;

    if (emit) {
      for (const h of this.polytopeChangeHandlers) h(spec);
    }
  }

  onPolytopeChange(handler: (spec: PolytopeSpec) => void): () => void {
    this.polytopeChangeHandlers.push(handler);
    return () => {
      const i = this.polytopeChangeHandlers.indexOf(handler);
      if (i >= 0) this.polytopeChangeHandlers.splice(i, 1);
    };
  }

  private installHoverHitTest(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', (e) => {
      this.hoverClientX = e.clientX;
      this.hoverClientY = e.clientY;
      this.hoverDirty = true;
    });
    dom.addEventListener('pointerleave', () => {
      this.hoverDirty = false;
      if (this.lastHoverId !== null) {
        this.lastHoverId = null;
        for (const h of this.cellHoverHandlers) h(null, 0, 0);
      }
    });
  }

  private resolveHover(): void {
    if (!this.hoverDirty) return;
    this.hoverDirty = false;

    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((this.hoverClientX - rect.left) / rect.width) * 2 - 1,
      -((this.hoverClientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.handles.camera);
    const hits = this.raycaster.intersectObject(this.handles.cellMesh, false);
    const hit = this.firstVisibleHit(hits);
    if (hit === null) {
      if (this.lastHoverId !== null) {
        this.lastHoverId = null;
        for (const h of this.cellHoverHandlers) h(null, 0, 0);
      }
      return;
    }
    const cellId = hit;

    // Project that one cell's 3D centroid to screen pixels.
    this.geometry.project3DCenterFor(cellId, this.drive, this.hoverCenter);
    this.hoverNdc.set(this.hoverCenter[0], this.hoverCenter[1], this.hoverCenter[2]);
    this.hoverNdc.project(this.handles.camera);
    if (this.hoverNdc.z > 1) {
      // Centroid is behind the near plane — don't draw a label.
      if (this.lastHoverId !== null) {
        this.lastHoverId = null;
        for (const h of this.cellHoverHandlers) h(null, 0, 0);
      }
      return;
    }
    const sx = (this.hoverNdc.x * 0.5 + 0.5) * rect.width + rect.left;
    const sy = (-this.hoverNdc.y * 0.5 + 0.5) * rect.height + rect.top;
    this.lastHoverId = cellId;
    for (const h of this.cellHoverHandlers) h(cellId, sx, sy);
  }

  onCellHover(
    handler: (cellId: number | null, sx: number, sy: number) => void,
  ): () => void {
    this.cellHoverHandlers.push(handler);
    return () => {
      const i = this.cellHoverHandlers.indexOf(handler);
      if (i >= 0) this.cellHoverHandlers.splice(i, 1);
    };
  }

  private firstVisibleHit(hits: THREE.Intersection[]): number | null {
    for (const h of hits) {
      const faceIndex = h.faceIndex;
      if (faceIndex === undefined || faceIndex === null) continue;
      // trisPerCell = facesPerCell × trisPerFace (e.g. 12×3=36 for 120-cell, 8×1=8 for 24-cell).
      const cellId = Math.floor(faceIndex / this.trisPerCell);
      if (this.hiddenCells.has(cellId)) continue;
      return cellId;
    }
    return null;
  }

  private installClickHitTest(): void {
    const dom = this.renderer.domElement;
    let downX = 0;
    let downY = 0;
    let downAt = 0;
    let downBtn = 0;
    dom.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
      downAt = e.timeStamp;
      downBtn = e.button;
    });
    dom.addEventListener('pointerup', (e) => {
      if (e.button !== downBtn) return;
      const dx = e.clientX - downX;
      const dy = e.clientY - downY;
      if (dx * dx + dy * dy > 16) return;
      if (e.timeStamp - downAt > 600) return;
      if (downBtn === 0) {
        void this.handleClick(e.clientX, e.clientY, 'left');
      } else if (downBtn === 2) {
        void this.handleClick(e.clientX, e.clientY, 'right');
      }
    });
    // Right-click on the canvas should drive the hide flow, not the
    // browser's native context menu.
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private async handleClick(
    clientX: number,
    clientY: number,
    button: 'left' | 'right',
  ): Promise<void> {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.handles.camera);
    const hits = this.raycaster.intersectObject(this.handles.cellMesh, false);
    const cellId = this.firstVisibleHit(hits);
    if (cellId === null) return;
    if (button === 'right') {
      // Right-click hides any cell, including the specials, with no gate.
      this.hideCell(cellId);
      for (const h of this.cellClickRightHandlers) h(cellId);
      return;
    }
    if (this.armedCells.has(cellId)) {
      const armed = await this.isArmed(this.drive.contract);
      if (!armed) return;
    } else {
      // Ordinary cells have no left-click action today; bail before
      // calling any handlers so the modals don't even see them.
      return;
    }
    for (const h of this.cellClickLeftHandlers) h(cellId, this.drive.contract);
  }

  private async isArmed(contract: number): Promise<boolean> {
    const text = contract.toFixed(2);
    const buf = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    let hex = '';
    const bytes = new Uint8Array(digest);
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex === Scene120Cell.ARM_HASH;
  }

  onCellClickLeft(
    handler: (cellId: number, contract: number) => void,
  ): () => void {
    this.cellClickLeftHandlers.push(handler);
    return () => {
      const i = this.cellClickLeftHandlers.indexOf(handler);
      if (i >= 0) this.cellClickLeftHandlers.splice(i, 1);
    };
  }

  onCellClickRight(handler: (cellId: number) => void): () => void {
    this.cellClickRightHandlers.push(handler);
    return () => {
      const i = this.cellClickRightHandlers.indexOf(handler);
      if (i >= 0) this.cellClickRightHandlers.splice(i, 1);
    };
  }

  onCellsHiddenChange(
    handler: (hidden: ReadonlySet<number>) => void,
  ): () => void {
    this.cellHiddenHandlers.push(handler);
    return () => {
      const i = this.cellHiddenHandlers.indexOf(handler);
      if (i >= 0) this.cellHiddenHandlers.splice(i, 1);
    };
  }

  hideCell(cellId: number): void {
    if (this.hiddenCells.has(cellId)) return;
    this.hiddenCells.add(cellId);
    this.geometry.setHiddenCells(this.hiddenCells);
    if (this.lastHoverId === cellId) {
      this.lastHoverId = null;
      for (const h of this.cellHoverHandlers) h(null, 0, 0);
    }
    this.undoStack.push(cellId);
    this.redoStack.length = 0;
    this.emitHidden();
  }

  restoreCell(cellId: number): void {
    if (!this.hiddenCells.delete(cellId)) return;
    this.geometry.setHiddenCells(this.hiddenCells);
    this.emitHidden();
  }

  /** CTRL+Z: restore the most recently hidden cell (LIFO). */
  undoHide(): boolean {
    const cellId = this.undoStack.pop();
    if (cellId === undefined) return false;
    if (!this.hiddenCells.delete(cellId)) return false;
    this.geometry.setHiddenCells(this.hiddenCells);
    this.redoStack.push(cellId);
    this.emitHidden();
    return true;
  }

  /** CTRL+Y: re-hide the cell that was most recently restored via undo. */
  redoHide(): boolean {
    const cellId = this.redoStack.pop();
    if (cellId === undefined) return false;
    if (this.hiddenCells.has(cellId)) return false;
    this.hiddenCells.add(cellId);
    this.geometry.setHiddenCells(this.hiddenCells);
    if (this.lastHoverId === cellId) {
      this.lastHoverId = null;
      for (const h of this.cellHoverHandlers) h(null, 0, 0);
    }
    this.undoStack.push(cellId);
    this.emitHidden();
    return true;
  }

  restoreAllCells(): void {
    if (this.hiddenCells.size === 0) return;
    this.hiddenCells.clear();
    this.geometry.setHiddenCells(this.hiddenCells);
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.emitHidden();
  }

  /** Snapshot of the current post-projection triangle data for STL export. */
  getSnapshotData(): SnapshotData {
    const posAttr = this.handles.cellMesh.geometry.attributes.position;
    const normAttr = this.handles.cellMesh.geometry.attributes.normal;
    return {
      positions: posAttr.array as Float32Array,
      normals: normAttr.array as Float32Array,
      hiddenCells: this.hiddenCells,
      numCells: this.spec.numCells,
      facesPerCell: this.spec.facesPerCell,
      trisPerFace: this.geometry.trisPerFace,
    };
  }

  private emitHidden(): void {
    for (const h of this.cellHiddenHandlers) h(this.hiddenCells);
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.handles.camera.aspect = w / h;
    this.handles.camera.updateProjectionMatrix();
    this.handles.bgUniforms.uResolution.value.set(w, h);
  }

  tick(): void {
    if (this.paused) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);

    this.drive.angleZW += this.angleZWRate * dt;
    this.drive.extraAngle += this.extraAngleRate * dt;
    this.drive.explode += this.explodeRate * dt;
    this.drive.contract += this.contractRate * dt;
    this.drive.explode = clamp(this.drive.explode, 0, 6);
    this.drive.contract = clamp(this.drive.contract, 0, 1);

    this.handles.orbit.update();
    this.geometry.update(this.drive);
    // After any frame, the cell that was previously under the cursor may
    // have moved on screen (orbit, 4D spin, explode, contract). Re-resolve
    // hover every frame so the leader-line label tracks it. Cheap because
    // the raycaster only fires when hoverDirty (mouse moved); centroid
    // re-projection is one perspective divide.
    this.refreshHover();
    updateDepthFog(this.fog, this.handles.camera, this.handles.orbit.target);
    this.composer.render();
  }

  private refreshHover(): void {
    if (this.hoverDirty) {
      this.resolveHover();
      return;
    }
    if (this.lastHoverId === null) return;
    // Cursor still, but the polytope might have moved. Re-project the
    // active cell's centroid to current screen pixels.
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    this.geometry.project3DCenterFor(this.lastHoverId, this.drive, this.hoverCenter);
    this.hoverNdc.set(this.hoverCenter[0], this.hoverCenter[1], this.hoverCenter[2]);
    this.hoverNdc.project(this.handles.camera);
    if (this.hoverNdc.z > 1) return;
    const sx = (this.hoverNdc.x * 0.5 + 0.5) * rect.width + rect.left;
    const sy = (-this.hoverNdc.y * 0.5 + 0.5) * rect.height + rect.top;
    for (const h of this.cellHoverHandlers) h(this.lastHoverId, sx, sy);
  }

  dispose(): void {
    this.geometry.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
