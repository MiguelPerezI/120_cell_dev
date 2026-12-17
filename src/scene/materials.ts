import * as THREE from 'three';
import { backgroundVert, backgroundFrag } from '../shaders/background';
import { VISUALS, hexToColor3, hexToVec3 } from '../config/visuals';

export function createCellMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: VISUALS.cells.metalness,
    roughness: VISUALS.cells.roughness,
    envMapIntensity: VISUALS.environment.intensity,
    flatShading: true,
    side: THREE.DoubleSide,
    // Push faces back a hair so the edge lines win the depth test instead
    // of z-fighting with the faces they outline.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

/**
 * Prefiltered studio environment for the metallic cells. Without one the
 * metal has nothing to reflect and faces collapse to black with blown
 * specular glints. A dim violet dome plus a few HDR softboxes in the palette
 * colours gives every facet a readable tone that shifts as it turns.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const E = VISUALS.environment;
  const env = new THREE.Scene();

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uFloor:   { value: hexToColor3(E.floor) },
        uHorizon: { value: hexToColor3(E.horizon) },
        uZenith:  { value: hexToColor3(E.zenith) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFloor;
        uniform vec3 uHorizon;
        uniform vec3 uZenith;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 c = y > 0.0
            ? mix(uHorizon, uZenith, pow(y, 0.7))
            : mix(uHorizon, uFloor, pow(-y, 0.5));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  );
  env.add(dome);

  const box = new THREE.PlaneGeometry(1, 1);
  for (const s of E.softboxes) {
    const mat = new THREE.MeshBasicMaterial({
      color: hexToColor3(s.color).multiplyScalar(s.intensity),
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(box, mat);
    m.position.set(s.pos[0], s.pos[1], s.pos[2]);
    m.scale.set(s.size[0], s.size[1], 1);
    m.lookAt(0, 0, 0);
    env.add(m);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  env.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return tex;
}

/**
 * Keep the depth fog bracketed around the polytope as the camera dollies, so
 * the far side recedes into the background whatever the zoom.
 */
export function createDepthFog(): THREE.Fog {
  return new THREE.Fog(hexToColor3(VISUALS.fog.color), 1, 100);
}

export function updateDepthFog(fog: THREE.Fog, camera: THREE.Camera, target: THREE.Vector3): void {
  const F = VISUALS.fog;
  const d = camera.position.distanceTo(target);
  fog.near = Math.max(0, d - F.radius * F.nearFactor);
  fog.far = d + F.radius * F.farFactor;
}

export function createCylinderMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: hexToColor3(VISUALS.cells.cylinderColor),
    metalness: VISUALS.cells.cylinderMetalness,
    roughness: VISUALS.cells.cylinderRoughness,
    transparent: true,
    opacity: 0,
    depthWrite: true,
  });
}

export function createEdgeMaterial(): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({
    color: hexToColor3(VISUALS.cells.edge),
    transparent: true,
    opacity: VISUALS.cells.edgeOpacity,
    depthWrite: false,
    // Keep the exact palette colour; tone mapping would grey it out.
    toneMapped: false,
  });
}

export interface BackgroundUniforms {
  uResolution:   { value: THREE.Vector2 };
  uTop:          { value: THREE.Vector3 };
  uBottom:       { value: THREE.Vector3 };
  uVignetteOuter:{ value: number };
  uVignetteInner:{ value: number };
}

export function createBackgroundMaterial(): THREE.ShaderMaterial & {
  bgUniforms: BackgroundUniforms;
} {
  const top = hexToVec3(VISUALS.background.top);
  const bot = hexToVec3(VISUALS.background.bottom);
  const uniforms: BackgroundUniforms = {
    uResolution:    { value: new THREE.Vector2(1, 1) },
    uTop:           { value: new THREE.Vector3(top[0], top[1], top[2]) },
    uBottom:        { value: new THREE.Vector3(bot[0], bot[1], bot[2]) },
    uVignetteOuter: { value: VISUALS.background.vignetteOuter },
    uVignetteInner: { value: VISUALS.background.vignetteInner },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: backgroundVert,
    fragmentShader: backgroundFrag,
    depthTest: false,
    depthWrite: false,
  });

  (mat as any).bgUniforms = uniforms;
  return mat as THREE.ShaderMaterial & { bgUniforms: BackgroundUniforms };
}
