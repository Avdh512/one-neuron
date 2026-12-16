import * as THREE from 'three';
import { clamp } from '../ai/constants';
import type { AppleSnapshot } from '../core/types';

function makeHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,244,214,0.95)');
  g.addColorStop(0.12, 'rgba(255,222,160,0.68)');
  g.addColorStop(0.35, 'rgba(255,180,120,0.24)');
  g.addColorStop(0.68, 'rgba(255,150,100,0.07)');
  g.addColorStop(1, 'rgba(255,140,100,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  // A faint atmospheric ring makes the target legible at altitude.
  ctx.strokeStyle = 'rgba(255,236,200,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(64, 64, 38, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAppleGeometry(): THREE.SphereGeometry {
  const R = 0.15;
  const g = new THREE.SphereGeometry(R, 26, 20);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / R;
    const ny = pos.getY(i) / R;
    const nz = pos.getZ(i) / R;
    // Apple silhouette: broad shoulders, slightly narrower base, top dimple.
    const shoulder = 1 + 0.055 * ny - 0.035 * Math.max(0, -ny);
    let x = nx * shoulder * R;
    let z = nz * shoulder * R;
    let y = ny * 0.9 * R;
    const cylR2 = nx * nx + nz * nz;
    if (ny > 0) {
      const indent = Math.exp(-cylR2 / 0.16) * Math.min(1, ny * 1.8);
      y -= indent * 0.042;
    } else {
      y += Math.exp(-cylR2 / 0.2) * Math.min(1, -ny * 1.5) * 0.018;
    }
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

interface AppleView {
  root: THREE.Group;
  fruit: THREE.Group;
  appleMat: THREE.MeshStandardMaterial;
  body: THREE.Mesh;
  halo: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  phase: number;
  targetPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  targetRadius: number;
  currentRadius: number;
  available: boolean;
  initialised: boolean;
  tier: number;
}

/**
 * Renders the floating apples. Apple radius grows gently with height so that
 * targets remain legible as beacons at 50–100 m, while staying apple-shaped.
 */
export class AppleRenderer {
  readonly group = new THREE.Group();
  private views = new Map<string, AppleView>();
  private readonly geo: THREE.SphereGeometry;
  private readonly stemGeo: THREE.CylinderGeometry;
  private readonly leafGeo: THREE.SphereGeometry;
  private readonly haloTexture: THREE.CanvasTexture;
  private readonly stemMat: THREE.MeshStandardMaterial;
  private readonly leafMat: THREE.MeshStandardMaterial;
  private readonly matLow: THREE.MeshStandardMaterial;
  private readonly matMid: THREE.MeshStandardMaterial;
  private readonly matHigh: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.geo = makeAppleGeometry();
    this.stemGeo = new THREE.CylinderGeometry(0.011, 0.016, 0.085, 6);
    this.leafGeo = new THREE.SphereGeometry(1, 10, 6);
    this.haloTexture = makeHaloTexture();
    this.stemMat = new THREE.MeshStandardMaterial({ color: 0x4c3828, roughness: 0.9 });
    this.leafMat = new THREE.MeshStandardMaterial({ color: 0x4f8a52, roughness: 0.75, side: THREE.DoubleSide });
    const base = (color: number, emissive: number, ei: number) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.26,
        metalness: 0.02,
        emissive,
        emissiveIntensity: ei,
      });
    this.matLow = base(0xd65349, 0x3a0b07, 0.4);
    this.matMid = base(0xd94a44, 0x460d09, 0.5);
    this.matHigh = base(0xe26045, 0x5b1a09, 0.65);
  }

  private createView(a: AppleSnapshot): AppleView {
    const root = new THREE.Group();
    root.position.set(a.x, a.y, a.z);
    const fruit = new THREE.Group();
    const appleMat = (a.tier >= 6 ? this.matHigh : a.tier >= 3 ? this.matMid : this.matLow).clone();
    const body = new THREE.Mesh(this.geo, appleMat);
    body.castShadow = false;
    fruit.add(body);
    const stem = new THREE.Mesh(this.stemGeo, this.stemMat);
    stem.position.set(0.008, 0.152, 0);
    stem.rotation.z = -0.18;
    fruit.add(stem);
    const leaf = new THREE.Mesh(this.leafGeo, this.leafMat);
    leaf.scale.set(0.045, 0.009, 0.022);
    leaf.position.set(0.048, 0.165, 0.005);
    leaf.rotation.set(0.25, 0.2, 0.55);
    fruit.add(leaf);
    root.add(fruit);

    const haloMat = new THREE.SpriteMaterial({
      map: this.haloTexture,
      color: a.tier >= 6 ? 0xffdfae : 0xffe9cf,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    root.add(halo);
    this.group.add(root);
    return {
      root,
      fruit,
      appleMat,
      body,
      halo,
      haloMat,
      phase: (a.x * 0.7 + a.z * 0.43) % 6.28,
      targetPos: new THREE.Vector3(a.x, a.y, a.z),
      currentPos: new THREE.Vector3(a.x, a.y, a.z),
      targetRadius: a.radius,
      currentRadius: a.radius,
      available: a.available,
      initialised: false,
      tier: a.tier,
    };
  }

  sync(apples: AppleSnapshot[]): void {
    const seen = new Set<string>();
    for (const a of apples) {
      seen.add(a.id);
      let v = this.views.get(a.id);
      if (v && v.tier !== a.tier) {
        // Tier changes can alter the apple material; rebuild that view.
        this.group.remove(v.root);
        v.haloMat.dispose();
        v.appleMat.dispose();
        this.views.delete(a.id);
        v = undefined;
      }
      if (!v) {
        v = this.createView(a);
        this.views.set(a.id, v);
      }
      v.targetPos.set(a.x, a.y, a.z);
      v.targetRadius = a.radius;
      v.available = a.available;
      v.tier = a.tier;
    }
    for (const [id, v] of Array.from(this.views.entries())) {
      if (seen.has(id)) continue;
      this.group.remove(v.root);
      v.haloMat.dispose();
      v.appleMat.dispose();
      this.views.delete(id);
    }
  }

  update(dt: number, time: number, lowPerf: boolean): void {
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 9);
    for (const v of this.views.values()) {
      if (!v.initialised) {
        v.currentPos.copy(v.targetPos);
        v.currentRadius = v.targetRadius;
        v.initialised = true;
      }
      v.currentPos.lerp(v.targetPos, k);
      v.currentRadius += (v.targetRadius - v.currentRadius) * k;
      const bob = Math.sin(time * 1.25 + v.phase) * Math.min(0.11, 0.025 + v.currentRadius * 0.12);
      v.root.position.set(v.currentPos.x, v.currentPos.y + bob, v.currentPos.z);
      const visualScale = v.currentRadius / 0.155;
      const targetFruitScale = v.available ? visualScale : 0.001;
      const fs = v.fruit.scale.x + (targetFruitScale - v.fruit.scale.x) * (1 - Math.exp(-Math.min(dt, 0.1) * 8));
      v.fruit.scale.setScalar(Math.max(0.001, fs));
      v.fruit.visible = fs > 0.01;
      const pulse = Math.sin(time * 1.9 + v.phase);
      const baseScale = v.currentRadius * (v.tier >= 6 ? 7.4 : 6.4) * (1 + 0.045 * pulse);
      v.halo.scale.set(baseScale, baseScale, 1);
      const baseOpacity = v.available ? (lowPerf ? 0.34 : 0.52) : 0.11;
      v.haloMat.opacity = baseOpacity + (v.available ? 0.07 * pulse : 0.025 * pulse);
    }
  }

  /** Remove every apple view (used when an experiment is restarted/loaded). */
  clear(): void {
    for (const v of this.views.values()) {
      this.group.remove(v.root);
      v.haloMat.dispose();
      v.appleMat.dispose();
    }
    this.views.clear();
  }

  getIds(): string[] {
    return Array.from(this.views.keys());
  }

  dispose(): void {
    for (const v of this.views.values()) {
      v.haloMat.dispose();
      v.appleMat.dispose();
    }
    this.views.clear();
    this.group.clear();
    this.geo.dispose();
    this.stemGeo.dispose();
    this.leafGeo.dispose();
    this.haloTexture.dispose();
    this.stemMat.dispose();
    this.leafMat.dispose();
    this.matLow.dispose();
    this.matMid.dispose();
    this.matHigh.dispose();
  }
}

export function appleWorldY(snapshotApple: AppleSnapshot): number {
  return snapshotApple.y;
}

export function clampAppleHeight(h: number): number {
  return clamp(h, 0.1, 160);
}
