// Entry point. Landing page gates the polytope viewer; the render loop
// dispatches to the active module each frame.

import { Scene120Cell } from './scene/Scene120Cell';
import { DodecScene, DodecInstance } from './scene/DodecScene';
import { CUBE_SPEC } from './data/cube';
import { MainKeyboard } from './controls/MainKeyboard';
import { ToddlerInput } from './controls/ToddlerInput';
import { ToddlerAudio } from './audio/ToddlerAudio';
import { mountControlsOverlay } from './ui/ControlsOverlay';
import { mountLegacyModal } from './ui/LegacyModal';
import { mountNotebookModal } from './ui/NotebookModal';
import { mountChatModal } from './ui/ChatModal';
import { mountHudAnnotation } from './ui/HudAnnotation';
import { mountDodecHudAnnotation } from './ui/DodecHudAnnotation';
import { mountDodecDragLabel } from './ui/DodecDragLabel';
import { mountRecursivePanel } from './ui/RecursivePanel';
import { mountHyperConsole } from './ui/HyperConsole';
import { mountRightInspector } from './ui/RightInspector';
import { mountCinemaShowcase } from './ui/CinemaShowcase';
import { mountToddlerToggle } from './ui/ToddlerToggle';
import { mountModuleLanding } from './ui/ModuleLanding';
import { mountMobiusPanel } from './ui/MobiusPanel';
import { mountSplashScreen } from './ui/SplashScreen';
import { CinemaMode } from './ui/CinemaMode';
import { mountWeatherModal } from './ui/WeatherModal';
import { openAstroPymeModal } from './ui/AstroPymeModal';
import { openLandingModal } from './ui/LandingModal';
import { MobiusInversion } from './controls/MobiusInversion';
import { mountMobiusHelpPanel } from './ui/MobiusHelpPanel';
import { createIntersectionUniforms, setupCellMatIntersection } from './controls/IntersectionShader';

const canvas = document.getElementById('stage') as HTMLCanvasElement | null;
const uiHost = document.getElementById('ui') as HTMLElement | null;
if (!canvas || !uiHost) {
  throw new Error('missing #stage or #ui in index.html');
}

// Page-load motion: panels start blurred + offset; we drop the class on the
// next paint so CSS transitions slide them into place.
document.body.classList.add('booting');
requestAnimationFrame(() =>
  requestAnimationFrame(() => document.body.classList.remove('booting')),
);

const audio = new ToddlerAudio();
const cinema = new CinemaMode();
mountCinemaShowcase(document.body, cinema);

// ---- Shared render-loop state ----
type ActiveModule = 'polytopes' | 'hyperbolic' | 'mobius' | 'idle';
let activeModule: ActiveModule = 'idle';
let suspendRender = false;

// Polytope module state (hoisted so the shared loop can reach them).
let polytopeScene: Scene120Cell | null = null;
let hyperbolicScene: DodecScene | null = null;
let mobiusScene: DodecScene | null = null;
let mobiusInversion: MobiusInversion | null = null;
let mainKb: MainKeyboard | null = null;
let toddlerInput: ToddlerInput | null = null;

// ---- Landing page ----
function mountLanding(): ReturnType<typeof mountModuleLanding> {
  const landing = mountModuleLanding(uiHost!);
  landing.onProceed((moduleId) => {
    if (moduleId === 'polytopes') showPolytopes();
    else if (moduleId === 'hyperbolic') showHyperbolic();
    else if (moduleId === 'mobius') showMobius();
  });
  return landing;
}

mountLanding();

// ---- Polytopes module ----
function showPolytopes(): void {
  activeModule = 'polytopes';
  const scene = new Scene120Cell(canvas!);
  scene.handles.orbit.enabled = false;
  polytopeScene = scene;

  mainKb = new MainKeyboard(scene);
  toddlerInput = new ToddlerInput(scene, audio);

  const splash = mountSplashScreen(scene, uiHost!);
  splash.onStart(() => {
    scene.handles.orbit.enabled = true;
    mainKb!.attach();
    mainKb!.setActive(true);
    toddlerInput!.attach();

    mountControlsOverlay(scene, uiHost!, cinema);
    mountLegacyModal(uiHost!);
    mountNotebookModal(scene, uiHost!, (open) => { suspendRender = open; });
    mountChatModal(scene, uiHost!, cinema);
    mountHudAnnotation(scene, uiHost!);

    // Weather modal — opens when cell 117 is clicked at Contract=0.34.
    const weatherModal = mountWeatherModal(uiHost!);
    scene.onCellClickLeft((cellId) => {
      if (cellId !== 117) return;
      if (!weatherModal) return;
      weatherModal.open();
    });
    // Astro PyME guide — opens when cell 116 is clicked at Contract=0.34.
    scene.onCellClickLeft((cellId) => {
      if (cellId !== 116) return;
      openAstroPymeModal();
    });
    // Landing file bay — opens when cell 115 is clicked at Contract=0.34.
    scene.onCellClickLeft((cellId) => {
      if (cellId !== 115) return;
      openLandingModal();
    });
    mountToddlerToggle(scene, uiHost!, mainKb!, toddlerInput!, audio);
    mountRightInspector(scene, uiHost!);
  });

  ensureLoop();
}

// ---- Hyperbolic module ----
function showHyperbolic(): void {
  activeModule = 'hyperbolic';
  const scene = new DodecScene(canvas!);
  hyperbolicScene = scene;

  mountDodecHudAnnotation(scene, uiHost!);
  mountDodecDragLabel(scene, uiHost!);
  mountRecursivePanel(scene, uiHost!);
  mountHyperConsole(scene, uiHost!);

  ensureLoop();
}

// ---- Möbius module (cube grid) ----
export function rebuildMobiusGrid(width: number, depth: number, filterExpr: string): void {
  if (activeModule !== 'mobius' || !mobiusScene) return;
  const scene = mobiusScene;

  let filterFn: (i: number, j: number) => boolean;
  try {
    filterFn = new Function('i', 'j', 'return (' + filterExpr + ')') as (i: number, j: number) => boolean;
  } catch {
    throw new SyntaxError('Invalid filter expression');
  }

  scene.clearAllInstances();
  const spacing = 2.2;
  const halfW = (width - 1) / 2;
  const halfD = (depth - 1) / 2;

  for (let i = 0; i < width; i++) {
    for (let j = 0; j < depth; j++) {
      if (filterFn(i, j)) {
        const inst = DodecInstance.create(
          CUBE_SPEC.vertices, CUBE_SPEC.faces, CUBE_SPEC,
          scene.cellMat, scene.edgeMat,
          scene.cylinderGeo, scene.cylinderMat,
        );
        inst.group.position.set((i - halfW) * spacing, 0, (j - halfD) * spacing);
        scene.addInstance(inst);
      }
    }
  }
}

function showMobius(): void {
  activeModule = 'mobius';
  // Clean up previous inversion if any.
  mobiusInversion?.dispose();
  mobiusInversion = null;

  const scene = new DodecScene(canvas!, CUBE_SPEC);
  scene.pointerEmissionEnabled = true;
  scene.enableBloom({ strength: 0.05, radius: 0.4, threshold: 0.3 });
  mobiusScene = scene;

  // Camera at distance 15 from origin along (1,1,1).
  const camDist = 15 / Math.sqrt(3);
  scene.handles.camera.position.set(camDist, camDist, camDist);
  scene.handles.orbit.update();

  // Sphere-cube intersection uniforms.
  const intersectionUniforms = createIntersectionUniforms();

  rebuildMobiusGrid(11, 11, '(i + j) % 2 === 0');

  // Material.clone() does NOT propagate onBeforeCompile — apply to each instance.
  for (const inst of scene.instances) {
    setupCellMatIntersection(inst.cellMat, intersectionUniforms);
  }

  const inversion = new MobiusInversion(scene, {
    initialRadius: 1.0,
    movementVelocity: 3.5,
    tugMultiplier: 1.0,
    labelHost: uiHost!,
  });
  mobiusInversion = inversion;

  // Wire intersection uniforms to the inversion sphere.
  inversion.onUpdate((ctrl) => {
    const c = ctrl.getCenter();
    intersectionUniforms.uInvSphereCenter.value.copy(c);
    intersectionUniforms.uInvSphereRadius.value = ctrl.getRadius();
  });
  // Sync initial values.
  {
    const c = inversion.getCenter();
    intersectionUniforms.uInvSphereCenter.value.copy(c);
    intersectionUniforms.uInvSphereRadius.value = inversion.getRadius();
  }

  // Re-apply intersection shader after ENTER inversion (rebuildGeometry clones material).
  inversion.onInversion(() => {
    for (const inst of scene.instances) {
      setupCellMatIntersection(inst.cellMat, intersectionUniforms);
    }
  });

  const panel = mountMobiusPanel(
    uiHost!,
    { gridWidth: 11, gridDepth: 11, filterExpr: '(i + j) % 2 === 0' },
    { radius: 1.0, velocity: 3.5 },
    rebuildMobiusGrid,
  );

  wireInversionPanel(panel, inversion);

  // CTRL+ALT+right-click face → snap inversion sphere to spawn config.
  scene.onInversionConfig((center, radius) => {
    inversion.setCenter(center.x, center.y, center.z);
    inversion.setRadius(radius);
  });

  // Live preview toggle.
  const livePreviewToggle = panel.querySelector<HTMLInputElement>('[data-flag="livePreview"]')!;
  livePreviewToggle.addEventListener('change', () => {
    inversion.setLivePreview(livePreviewToggle.checked);
  });

  // Help panel — open by default so new users see the controls.
  mountMobiusHelpPanel(uiHost!);

  ensureLoop();
}

// ---- Wire inversion panel controls ----
function wireInversionPanel(panel: HTMLElement, inversion: MobiusInversion): void {
  const radiusSlider = panel.querySelector<HTMLInputElement>('[data-param="invRadius"]')!;
  const radiusOutput = radiusSlider.nextElementSibling as HTMLOutputElement;

  radiusSlider.addEventListener('input', () => {
    const v = parseFloat(radiusSlider.value);
    inversion.setRadius(v);
    radiusOutput.textContent = v.toFixed(2);
  });

  const velocityInput = panel.querySelector<HTMLInputElement>('[data-param="invVelocity"]')!;
  velocityInput.addEventListener('change', () => {
    inversion.setMovementVelocity(parseFloat(velocityInput.value));
  });

  const readoutX = panel.querySelector<HTMLElement>('[data-metric="invX"]')!;
  const readoutY = panel.querySelector<HTMLElement>('[data-metric="invY"]')!;
  const readoutZ = panel.querySelector<HTMLElement>('[data-metric="invZ"]')!;

  let pendingReadout = false;
  inversion.onUpdate(() => {
    if (pendingReadout) return;
    pendingReadout = true;
    requestAnimationFrame(() => {
      pendingReadout = false;
      const pos = inversion.getCenter();
      const r = inversion.getRadius();
      readoutX.textContent = pos.x.toFixed(2);
      readoutY.textContent = pos.y.toFixed(2);
      readoutZ.textContent = pos.z.toFixed(2);
      if (radiusSlider !== document.activeElement) {
        radiusSlider.value = String(Math.round(r * 100) / 100);
        radiusOutput.textContent = r.toFixed(2);
      }
    });
  });
}

// ---- Shared render loop ----
let loopRunning = false;

function ensureLoop(): void {
  if (loopRunning) return;
  loopRunning = true;

  let last = performance.now() / 1000;

  function frame(): void {
    const now = performance.now() / 1000;
    const dt = Math.min(now - last, 0.1);
    last = now;

    if (!suspendRender) {
      if (activeModule === 'polytopes' && polytopeScene) {
        mainKb?.tick(dt);
        toddlerInput?.tick(now);
        polytopeScene.tick();
      } else if (activeModule === 'hyperbolic' && hyperbolicScene) {
        hyperbolicScene.tick();
      } else if (activeModule === 'mobius' && mobiusScene) {
        if (mobiusInversion && mobiusScene.faceLockId === null) {
          mobiusScene.handles.orbit.target.copy(mobiusInversion.getCenter());
        }
        mobiusScene.tick();
        mobiusInversion?.tick(dt);
      }
    }
    // idle: render nothing

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
