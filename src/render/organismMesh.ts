import * as THREE from 'three';
import { bodyHeight, bodyWidth, clampNumber } from '../simulation/morphology';
import type { Morphology } from '../simulation/types';

/**
 * Procedural soft-bodied organisms constructed from shared geometry and cached
 * materials. No fixed fish model is used: body length, width, segmentation,
 * appendage count/length, fins, tail size, flexibility and symmetry all come
 * from the genome. Motion is driven by the same muscle signals that drive the
 * physics in the worker.
 */

const GEO = {
  sphere: new THREE.SphereGeometry(1, 14, 10),
  sphereLow: new THREE.SphereGeometry(1, 9, 7),
  eye: new THREE.SphereGeometry(1, 8, 6),
};

interface MaterialSet {
  body: THREE.MeshStandardMaterial;
  soft: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
}

const materialCache = new Map<string, MaterialSet>();

function lighten(hex: string, amount: number): THREE.Color {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color('#ffffff'), amount);
  return c;
}

function getMaterials(speciesColor: string): MaterialSet {
  let set = materialCache.get(speciesColor);
  if (set) return set;
  const base = new THREE.Color(speciesColor).multiplyScalar(0.83);
  const body = new THREE.MeshStandardMaterial({
    color: base,
    roughness: 0.46,
    metalness: 0.08,
    emissive: base.clone().multiplyScalar(0.2),
    emissiveIntensity: 0.5,
  });
  const softColor = base.clone().lerp(new THREE.Color('#f3ead7'), 0.2);
  const soft = new THREE.MeshStandardMaterial({
    color: softColor,
    roughness: 0.6,
    metalness: 0.02,
    emissive: base.clone().multiplyScalar(0.16),
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.84,
    depthWrite: true,
  });
  const eye = new THREE.MeshStandardMaterial({
    color: '#f4dcae',
    emissive: '#e8be7c',
    emissiveIntensity: 1.35,
    roughness: 0.3,
  });
  const glow = new THREE.MeshBasicMaterial({ color: base.clone().lerp(new THREE.Color('#f4e3bf'), 0.48) });
  set = { body, soft, eye, glow };
  materialCache.set(speciesColor, set);
  return set;
}

export interface VisualPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  phase: number;
  stroke: number;
  steer: number;
  trim: number;
  heave: number;
  burst: number;
}

export class OrganismVisual {
  readonly group = new THREE.Group();
  readonly bodyRadius: number;
  readonly bodyLength: number;
  private tail: THREE.Mesh[] = [];
  private appendages: { pivot: THREE.Object3D; side: number; pair: number; odd: boolean }[] = [];
  private fin: THREE.Mesh | null = null;
  private tailTip: THREE.Mesh | null = null;
  private morph: Morphology;
  private tailSegCount: number;
  private tailSegLen: number;
  private detail: number;
  private eyeMeshes: THREE.Mesh[] = [];

  constructor(morph: Morphology, speciesColor: string, detail = 2, id?: number) {
    this.morph = morph;
    this.detail = detail;
    this.bodyLength = morph.length;
    this.bodyRadius = Math.max(0.12, bodyWidth(morph) * 0.5);
    const L = morph.length;
    const W = bodyWidth(morph);
    const H = bodyHeight(morph);
    const mats = getMaterials(speciesColor);
    const geo = detail <= 0 ? GEO.sphereLow : GEO.sphere;

    this.group.name = `organism-${id ?? 'preview'}`;
    if (id !== undefined) this.group.userData.organismId = id;
    this.group.rotation.order = 'YXZ';

    // Main body and a slightly narrower anterior lobe create a soft, original
    // two-part larva / medusa silhouette rather than a conventional fish.
    const main = new THREE.Mesh(geo, mats.body);
    main.scale.set(W * 0.54, H * 0.54, L * 0.4);
    main.position.set(0, 0, -L * 0.02);
    main.castShadow = detail >= 2;
    main.userData.organismId = id;
    this.group.add(main);

    const head = new THREE.Mesh(geo, mats.body);
    head.scale.set(W * 0.44, H * 0.45, L * 0.25);
    head.position.set(0, H * 0.03, L * 0.25);
    head.userData.organismId = id;
    this.group.add(head);

    // A dorsal / ventral ridge adds body segmentation cues.
    if (detail >= 1 && morph.segments >= 3) {
      const ridge = new THREE.Mesh(geo, mats.soft);
      ridge.scale.set(W * 0.16, H * 0.2, L * 0.3);
      ridge.position.set(0, H * 0.4, -L * 0.06);
      ridge.userData.organismId = id;
      this.group.add(ridge);
    }

    // Tail chain.
    const maxTail = detail <= 0 ? 3 : 5;
    const wanted = Math.round(morph.segments + (morph.tailSize > 0.55 ? 1 : 0));
    this.tailSegCount = Math.max(2, Math.min(maxTail, wanted));
    this.tailSegLen = (L * (0.16 + morph.tailLength * 0.52)) / this.tailSegCount;
    for (let i = 0; i < this.tailSegCount; i++) {
      const seg = new THREE.Mesh(geo, mats.soft);
      seg.userData.organismId = id;
      seg.userData.isTail = true;
      seg.userData.tailIndex = i;
      this.tail.push(seg);
      this.group.add(seg);
    }
    // Bioluminescent tail tip glow ornament.
    if (detail >= 1) {
      const tip = new THREE.Mesh(GEO.eye, mats.glow);
      tip.name = 'tail-tip';
      tip.userData.organismId = id;
      tip.userData.isTailTip = true;
      this.tailTip = tip;
      this.group.add(tip);
    }

    // Side appendages / fins, plus an odd dorsal appendage when count is odd.
    const count = Math.round(morph.appendageCount);
    const pairs = Math.floor(count / 2);
    const appLen = L * clampNumber(morph.appendageLength, 0.08, 1.0) * 1.25;
    const appThick = Math.max(0.018, W * 0.075);
    for (let j = 0; j < pairs; j++) {
      const z = pairs === 1 ? L * 0.04 : L * (0.17 - (j / (pairs - 1)) * 0.34);
      for (const side of [-1, 1]) {
        const pivot = new THREE.Object3D();
        pivot.position.set(side * W * 0.4, -H * 0.04, z);
        pivot.userData.organismId = id;
        const limb = new THREE.Mesh(geo, mats.soft);
        limb.scale.set(appLen * 0.5, Math.max(0.025, appThick), appLen * (0.18 + morph.appendageFlex * 0.12));
        limb.position.set(side * appLen * 0.43, 0, 0);
        limb.userData.organismId = id;
        pivot.add(limb);
        this.group.add(pivot);
        this.appendages.push({ pivot, side, pair: j, odd: false });
      }
    }
    if (count % 2 === 1) {
      const pivot = new THREE.Object3D();
      pivot.position.set(0, H * 0.42, -L * 0.03);
      const limb = new THREE.Mesh(geo, mats.soft);
      limb.scale.set(Math.max(0.025, appThick), appLen * 0.42, appLen * 0.2);
      limb.position.set(0, appLen * 0.38, 0);
      limb.userData.organismId = id;
      pivot.add(limb);
      pivot.userData.organismId = id;
      this.group.add(pivot);
      this.appendages.push({ pivot, side: 1, pair: pairs, odd: true });
    }

    // Dorsal fin / membrane.
    if (morph.finSize > 0.06) {
      const fin = new THREE.Mesh(geo, mats.soft);
      fin.scale.set(W * 0.065, H * (0.32 + morph.finSize * 0.7), L * (0.16 + morph.finSize * 0.28));
      fin.position.set(0, H * (0.32 + morph.finSize * 0.26), -L * 0.12);
      fin.rotation.x = -0.25;
      fin.userData.organismId = id;
      this.fin = fin;
      this.group.add(fin);
    }

    // Eye spots: bilateral pair, plus an extra dorsal pair for radial forms.
    const eyePositions: [number, number, number][] = [
      [W * 0.3, H * 0.2, L * 0.38],
      [-W * 0.3, H * 0.2, L * 0.38],
    ];
    if (morph.symmetry < 0.55) {
      eyePositions.push([W * 0.16, H * 0.42, L * 0.34], [-W * 0.16, H * 0.42, L * 0.34]);
    }
    for (const [ex, ey, ez] of eyePositions) {
      const eye = new THREE.Mesh(GEO.eye, mats.eye);
      const er = Math.max(0.022, W * 0.085);
      eye.scale.setScalar(er);
      eye.position.set(ex, ey, ez);
      eye.userData.organismId = id;
      this.eyeMeshes.push(eye);
      this.group.add(eye);
    }

    // Armour: a subtle translucent dorsal shield for heavily armoured lineages.
    if (morph.armour > 0.42) {
      const plate = new THREE.Mesh(geo, mats.soft);
      plate.scale.set(W * 0.58, H * 0.2, L * (0.24 + morph.armour * 0.2));
      plate.position.set(0, H * 0.44, L * 0.02);
      plate.userData.organismId = id;
      this.group.add(plate);
    }

    // Initial pose.
    this.updatePose({
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      phase: 0,
      stroke: 0.28,
      steer: 0,
      trim: 0,
      heave: 0,
      burst: 0,
    });
  }

  /** Propagate an organism id onto an already constructed group (for reuse). */
  setOrganismId(id: number): void {
    this.group.userData.organismId = id;
    this.group.traverse((o) => {
      o.userData.organismId = id;
    });
  }

  updatePose(p: VisualPose): void {
    const m = this.morph;
    const L = m.length;
    const W = bodyWidth(m);
    const H = bodyHeight(m);
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.set(-p.pitch, p.yaw, p.roll, 'YXZ');

    const stroke = clampNumber(p.stroke, 0, 1);
    const burst = clampNumber(p.burst, 0, 1);
    const steer = clampNumber(p.steer, -1, 1);
    const power = stroke * 0.8 + burst * 0.65;

    // Travelling undulation wave down the tail chain.
    const bodyWave = clampNumber(m.flexibility, 0.1, 1) * 0.24 * (0.55 + 0.45 * m.undulation);
    const tailBaseZ = -L * 0.36;
    for (let i = 0; i < this.tail.length; i++) {
      const seg = this.tail[i];
      const t = (i + 1) / this.tail.length;
      const wave = Math.sin(p.phase - i * 0.92) * bodyWave * L * power * (0.25 + 0.9 * t);
      const bend = steer * L * 0.17 * t * t * (0.6 + 0.4 * m.flexibility);
      const lift = Math.cos(p.phase - i * 0.85) * L * 0.022 * power * t * m.flexibility + p.trim * L * 0.07 * t * t;
      const radius = (W * 0.3 * (0.58 + 0.55 * m.tailSize)) * (1 - 0.62 * t) + 0.012;
      seg.position.set(wave + bend, lift, tailBaseZ - (i + 0.55) * this.tailSegLen);
      seg.scale.set(radius, radius * 0.88, this.tailSegLen * 0.78);
      // Gentle taper rotation for a continuous, soft-body look.
      seg.rotation.y = Math.cos(p.phase - i * 0.92) * 0.35 * power;
    }
    const tailTip = this.tailTip;
    if (tailTip) {
      const lastIdx = this.tail.length - 1;
      if (lastIdx >= 2) {
        const seg = this.tail[lastIdx];
        const t = 1.12;
        const wave = Math.sin(p.phase - (lastIdx + 0.4) * 0.92) * bodyWave * L * power * (0.25 + 0.9 * t);
        const bend = steer * L * 0.17 * t * t * (0.6 + 0.4 * m.flexibility);
        const lift = Math.cos(p.phase - (lastIdx + 0.4) * 0.85) * L * 0.022 * power * t * m.flexibility + p.trim * L * 0.07 * t * t;
        tailTip.position.set(wave + bend, lift, tailBaseZ - (lastIdx + 1.08) * this.tailSegLen);
        const r = Math.max(0.03, W * 0.13 * (0.55 + m.tailSize));
        tailTip.scale.setScalar(r);
      }
    }

    // Appendage strokes.
    for (const app of this.appendages) {
      if (app.odd) {
        app.pivot.rotation.x = Math.sin(p.phase * 1.05 + 0.4) * (0.18 + 0.55 * power) - p.trim * 0.2;
        app.pivot.rotation.z = -steer * 0.25;
      } else {
        const phase = p.phase + app.pair * 0.7;
        const flap = Math.sin(phase) * (0.2 + 0.72 * stroke) + 0.45 * burst;
        app.pivot.rotation.z = app.side * (flap + 0.12);
        app.pivot.rotation.y = -app.side * 0.32 + steer * 0.16 + Math.cos(phase) * 0.12 * power;
      }
    }

    // Fin trim.
    if (this.fin) {
      this.fin.rotation.x = -0.25 + p.trim * 0.22 + Math.sin(p.phase) * 0.05 * stroke;
      this.fin.rotation.z = -steer * 0.12;
    }

    // Eyes blink/dim subtly with energy not available here; scale fixed.
    void H;
  }

  /** Approximate world-space radius for the selection ring. */
  getRingRadius(): number {
    return Math.max(0.55, Math.max(this.bodyLength * 0.72, this.bodyRadius * 2.2));
  }
}

/** Selection ring shown around the currently inspected organism. */
export function createSelectionRing(): THREE.Mesh {
  const geo = new THREE.RingGeometry(0.86, 1.0, 48);
  const mat = new THREE.MeshBasicMaterial({
    color: '#9af3df',
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(geo, mat);
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 6;
  return ring;
}
