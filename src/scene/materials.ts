import * as THREE from 'three';
import { backgroundVert, backgroundFrag } from '../shaders/background';
import { VISUALS, hexToColor3, hexToVec3 } from '../config/visuals';

export function createCellMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: VISUALS.cells.metalness,
    roughness: VISUALS.cells.roughness,
    flatShading: true,
    side: THREE.DoubleSide,
  });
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
