import * as THREE from 'three';
import type { AppendageGene, Morphology } from '../ai/genome';
import { clamp } from '../ai/constants';
import type { MorphologyDerived } from '../organisms/Morphology';
import { COLOR_PALETTE, paletteIndexForHue } from '../organisms/palette';

/**
 * Procedural, morphology-driven organism visuals.
 * Shared unit geometries are created once; each organism only owns a handful
 * of small materials and meshes. There is no fixed model or animation clip.
 */

let bodyGeo: THREE.SphereGeometry | null = null;
let bellyGeo: THREE.SphereGeometry | null = null;
let eyeGeo: THREE.SphereGeometry | null = null;
let highlightGeo: THREE.SphereGeometry | null = null;
let antennaGeo: THREE.CylinderGeometry | null = null;
let tipGeo: THREE.SphereGeometry | null = null;
let limbGeo: THREE.CapsuleGeometry | null = null;
let membraneGeo: THREE.BufferGeometry | null = null;
let shareEyeMat: THREE.MeshStandardMaterial | null = null;
let shareHighlightMat: THREE.MeshBasicMaterial | null = null;

function buildBodyGeometry(): THREE.SphereGeometry {
  const g = new THREE.SphereGeometry(1, 30, 22);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // A soft pear/teardrop blob: fuller at the front, gently flattened crown.
    z *= 1 + 0.1 * z;
    y *= 1 - 0.06 * Math.max(0, y);
    x *= 1 + 0.035 * Math.max(0, y);
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

function buildMembraneGeometry(): THREE.BufferGeometry {
  const uSeg = 9;
  const vSeg = 4;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= uSeg; i++) {
    const u = i / uSeg;
    const profile = 0.2 * (1 - u) + 1.04 * Math.sin(Math.PI * Math.pow(u, 0.8));
    for (let j = 0; j <= vSeg; j++) {
      const v = j / vSeg - 0.5;
      const x = u;
      const z = v * profile - 0.24 * u;
      const y = 0.04 * Math.sin(Math.PI * (v + 0.5)) - 0.035 * u * u;
      positions.push(x, y, z);
    }
  }
  for (let i = 0; i < uSeg; i++) {
    for (let j = 0; j < vSeg; j++) {
      const a = i * (vSeg + 1) + j;
      const b = a + (vSeg + 1);
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function ensureShared(): void {
  if (bodyGeo) return;
  bodyGeo = buildBodyGeometry();
  bellyGeo = new THREE.SphereGeometry(1, 20, 14);
  eyeGeo = new THREE.SphereGeometry(1, 12, 10);
  highlightGeo = new THREE.SphereGeometry(1, 8, 6);
  antennaGeo = new THREE.CylinderGeometry(0.45, 1, 1, 6);
  antennaGeo.translate(0, 0.5, 0);
  tipGeo = new THREE.SphereGeometry(1, 10, 8);
  limbGeo = new THREE.CapsuleGeometry(0.5, 1, 4, 8);
  limbGeo.rotateZ(-Math.PI / 2);
  limbGeo.translate(1, 0, 0);
  membraneGeo = buildMembraneGeometry();
  shareEyeMat = new THREE.MeshStandardMaterial({ color: 0x070b0a, roughness: 0.12, metalness: 0.15 });
  shareHighlightMat = new THREE.MeshBasicMaterial({ color: 0xf4fff9 });
}

function srgbColor(hue: number, s: number, l: number): THREE.Color {
  return new THREE.Color().setHSL(((hue % 1) + 1) % 1, s, l, THREE.SRGBColorSpace);
}

export interface AppendageHandle {
  gene: AppendageGene;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  side: 1 | -1;
  isMembrane: boolean;
  baseScaleX: number;
  baseScaleY: number;
  baseScaleZ: number;
}

export interface OrganismModel {
  root: THREE.Group;
  rig: THREE.Group;
  handles: AppendageHandle[];
  derived: MorphologyDerived;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  dispose(): void;
  applyPose(pose: OrganismPose): void;
}

export interface OrganismPose {
  yaw: number;
  pitch: number;
  roll: number;
  flapDrive: number;
  flapPhase: number;
  sweep: number;
  wingAngleCmd: number;
}

export function applyPoseToModel(model: OrganismModel, pose: OrganismPose): void {
  model.root.rotation.order = 'YXZ';
  model.root.rotation.set(-pose.pitch, pose.yaw, pose.roll);
  const sweep = clamp(pose.sweep, -1, 1);
  const ext = clamp(0.7 + 0.35 * sweep, 0.4, 1.05);
  for (const h of model.handles) {
    const a = h.gene;
    const flap = a.flapAmp * clamp(pose.flapDrive, 0, 1) * Math.sin(pose.flapPhase);
    h.pivot.rotation.z = a.restAngle + flap;
    h.mesh.scale.x = h.baseScaleX * ext;
    if (h.isMembrane) {
      h.mesh.rotation.x = -clamp(pose.wingAngleCmd, -1, 1) * 0.55;
    }
  }
}

/**
 * Build a creature from a morphology. Options:
 *  - derived: precomputed derived morphology (optional)
 *  - castShadow: enable shadows on body meshes
 */
export function buildOrganismModel(
  morph: Morphology,
  derived: MorphologyDerived,
  opts: { castShadow?: boolean } = {},
): OrganismModel {
  ensureShared();
  const d = derived;
  const castShadow = !!opts.castShadow;
  const root = new THREE.Group();
  root.name = 'organism';
  root.rotation.order = 'YXZ';
  const rig = new THREE.Group();
  rig.position.set(0, -d.comY, -d.comZ);
  root.add(rig);

  // Only the five palette colour families are rendered; wings/bellies use shades of the same family.
  const pal = COLOR_PALETTE[paletteIndexForHue(morph.hue)];
  const isBlack = pal.name === 'Black';
  const baseHue = pal.hue;
  const baseColor = srgbColor(baseHue, pal.saturation, pal.lightness);
  const bellyColor = isBlack ? srgbColor(baseHue, 0.06, 0.3) : srgbColor(baseHue + 0.02, pal.saturation * 0.8, Math.min(0.75, pal.lightness + 0.17));
  const limbColor = isBlack ? srgbColor(baseHue, 0.07, 0.23) : srgbColor(baseHue - 0.015, pal.saturation, Math.max(0.24, pal.lightness - 0.09));
  const wingColor = isBlack ? srgbColor(baseHue, 0.08, 0.27) : srgbColor(baseHue + 0.02, pal.saturation * 0.9, Math.min(0.72, pal.lightness + 0.11));
  const tipColor = isBlack ? srgbColor(baseHue, 0.1, 0.42) : srgbColor(baseHue + 0.03, Math.min(0.82, pal.saturation + 0.08), Math.min(0.78, pal.lightness + 0.17));

  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: 0.48,
    metalness: 0.02,
    emissive: baseColor.clone().multiplyScalar(0.14),
    emissiveIntensity: 0.35,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: bellyColor,
    roughness: 0.62,
    metalness: 0.0,
    emissive: bellyColor.clone().multiplyScalar(0.08),
    emissiveIntensity: 0.3,
  });
  const limbMat = new THREE.MeshStandardMaterial({
    color: limbColor,
    roughness: 0.56,
    metalness: 0.02,
    side: THREE.DoubleSide,
    emissive: limbColor.clone().multiplyScalar(0.1),
    emissiveIntensity: 0.3,
  });
  const membraneMat = new THREE.MeshStandardMaterial({
    color: wingColor,
    roughness: 0.58,
    metalness: 0.0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.94,
    emissive: wingColor.clone().multiplyScalar(0.16),
    emissiveIntensity: 0.45,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: tipColor,
    roughness: 0.35,
    metalness: 0.05,
    emissive: tipColor,
    emissiveIntensity: 0.45,
  });
  const materials: THREE.Material[] = [bodyMat, bellyMat, limbMat, membraneMat, tipMat];

  // Body.
  const body = new THREE.Mesh(bodyGeo!, bodyMat);
  body.scale.set(d.width * 0.5, d.height * 0.5, d.length * 0.5);
  body.castShadow = castShadow;
  body.receiveShadow = false;
  rig.add(body);

  // Soft belly patch.
  const belly = new THREE.Mesh(bellyGeo!, bellyMat);
  belly.scale.set(d.width * 0.39, d.height * 0.31, d.length * 0.38);
  belly.position.set(0, -d.height * 0.2, d.length * 0.09);
  belly.castShadow = false;
  rig.add(belly);

  // Eyes: two glossy dark beads with tiny catchlights.
  const eyeR = clamp(d.width * 0.062, 0.009, 0.03);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo!, shareEyeMat!);
    eye.scale.setScalar(eyeR);
    eye.position.set(side * d.width * 0.24, d.height * 0.2, d.length * 0.39);
    rig.add(eye);
    const dot = new THREE.Mesh(highlightGeo!, shareHighlightMat!);
    dot.scale.setScalar(eyeR * 0.3);
    dot.position.set(side * d.width * 0.24 + eyeR * 0.34, d.height * 0.2 + eyeR * 0.36, d.length * 0.39 + eyeR * 0.88);
    rig.add(dot);
  }

  // Two small sensory antennae (present on every founder: primitive chemoreceptors).
  const antLen = clamp(d.length * 0.42, 0.06, 0.2);
  for (const side of [-1, 1]) {
    const ant = new THREE.Mesh(antennaGeo!, limbMat);
    ant.scale.set(clamp(d.width * 0.03, 0.003, 0.009), antLen, clamp(d.width * 0.03, 0.003, 0.009));
    ant.position.set(side * d.width * 0.11, d.height * 0.38, d.length * 0.34);
    ant.rotation.set(0.62, 0, -side * 0.42);
    ant.castShadow = false;
    rig.add(ant);
    const tip = new THREE.Mesh(tipGeo!, tipMat);
    const tr = clamp(d.width * 0.032, 0.005, 0.012);
    tip.scale.setScalar(tr);
    tip.position.set(
      side * d.width * 0.11 + side * Math.sin(0.42) * antLen * 0.95,
      d.height * 0.38 + Math.cos(0.42) * Math.cos(0.62) * antLen,
      d.length * 0.34 + Math.sin(0.62) * antLen,
    );
    rig.add(tip);
  }

  // Appendages. Every pair is generated from its genes; nothing is pre-attached at birth.
  const handles: AppendageHandle[] = [];
  const appCount = d.appendages.length;
  for (let i = 0; i < appCount; i++) {
    const a = d.appendages[i];
    const isMembrane = a.chord >= 0.05;
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * d.width * 0.34, d.height * 0.02, clamp(a.posT, -0.42, 0.42) * d.length * 0.8);
      pivot.scale.x = side;
      pivot.rotation.z = a.restAngle;
      const mesh = new THREE.Mesh(isMembrane ? membraneGeo! : limbGeo!, isMembrane ? membraneMat : limbMat);
      let baseScaleX: number;
      let baseScaleY: number;
      let baseScaleZ: number;
      if (isMembrane) {
        baseScaleX = a.span;
        baseScaleY = a.chord;
        baseScaleZ = a.chord;
      } else {
        const thick = clamp(0.034 + a.chord * 0.55, 0.028, 0.085);
        baseScaleX = a.span / 2;
        baseScaleY = thick;
        baseScaleZ = thick;
      }
      mesh.scale.set(baseScaleX, baseScaleY, baseScaleZ);
      mesh.castShadow = castShadow;
      pivot.add(mesh);
      rig.add(pivot);
      handles.push({ gene: a, pivot, mesh, side, isMembrane, baseScaleX, baseScaleY, baseScaleZ });
    }
  }

  // Dedicated geometry instances for per-model disposal are none: geometries are shared.
  const geometries: THREE.BufferGeometry[] = [];
  void wingPairsUnused(morph);

  const model: OrganismModel = {
    root,
    rig,
    handles,
    derived: d,
    materials,
    geometries,
    dispose() {
      for (const m of materials) m.dispose();
    },
    applyPose(pose) {
      applyPoseToModel(model, pose);
    },
  };
  return model;
}

function wingPairsUnused(_m: Morphology): void {
  // no-op reserved for future per-morph labels
}

/** Dispose module-level shared geometries (called on page teardown/tests). */
export function disposeSharedOrganismGeometries(): void {
  for (const g of [bodyGeo, bellyGeo, eyeGeo, highlightGeo, antennaGeo, tipGeo, limbGeo, membraneGeo]) g?.dispose();
  shareEyeMat?.dispose();
  shareHighlightMat?.dispose();
  bodyGeo = null;
  bellyGeo = null;
  eyeGeo = null;
  highlightGeo = null;
  antennaGeo = null;
  tipGeo = null;
  limbGeo = null;
  membraneGeo = null;
  shareEyeMat = null;
  shareHighlightMat = null;
}
