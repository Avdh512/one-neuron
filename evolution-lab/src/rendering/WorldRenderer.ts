import * as THREE from 'three';
import { RNG } from '../core/rng';
import { PLAY_RADIUS, terrainColor, terrainHeight } from '../core/terrain';
import { createWorldLayout, Tree, WorldLayout } from '../environment/WorldLayout';
import type { CustomObstacle } from '../core/types';
import { clamp, smoothstep } from '../ai/constants';

function makeRippleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2a666d';
  ctx.fillRect(0, 0, 256, 256);
  const rng = new RNG(0x51f7a11);
  for (let i = 0; i < 70; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const w = rng.range(18, 90);
    ctx.strokeStyle = `rgba(${180 + rng.int(0, 50)}, ${225 + rng.int(0, 25)}, ${220 + rng.int(0, 30)}, ${rng.range(0.035, 0.13)})`;
    ctx.lineWidth = rng.range(0.6, 1.8);
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * rng.range(0.12, 0.3), rng.range(-0.2, 0.2), 0, Math.PI * 2);
    ctx.stroke();
  }
  // Faint large-scale luminance variation.
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.06)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.08)');
  grad.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCloudTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rng = new RNG(0xc10d5);
  ctx.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 24; i++) {
    const x = 50 + rng.range(0, 156);
    const y = 64 + rng.range(-24, 18);
    const r = rng.range(18, 46);
    const g = ctx.createRadialGradient(x, y - 8, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.28)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.11)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function colorHSL(h: number, s: number, l: number): THREE.Color {
  return new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l, THREE.SRGBColorSpace);
}

function buildGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const rng = new RNG(0x6a55);
  const bladeCount = 4;
  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI + rng.range(-0.25, 0.25);
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const w = 0.045 + rng.range(-0.012, 0.02);
    const lean = rng.range(-0.25, 0.25);
    const h = 0.78 + rng.range(-0.1, 0.3);
    const bx = dx * rng.range(-0.04, 0.04);
    const bz = dz * rng.range(-0.04, 0.04);
    // left base, right base, bent tip
    positions.push(bx - dx * w, 0, bz - dz * w);
    positions.push(bx + dx * w, 0, bz + dz * w);
    positions.push(lean * 0.35, h, lean * 0.22);
    // second, lower side blade for a fuller tuft
    const dx2 = Math.cos(ang + 0.9);
    const dz2 = Math.sin(ang + 0.9);
    positions.push(bx - dx2 * w * 0.8 - dx * 0.01, 0, bz - dz2 * w * 0.8);
    positions.push(bx + dx2 * w * 0.8 + dx * 0.01, 0, bz + dz2 * w * 0.8);
    positions.push(-lean * 0.25, h * 0.74, -lean * 0.32);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function makeCloudTextureFallback(): THREE.CanvasTexture {
  return makeCloudTexture();
}

/**
 * Sky, terrain, water, vegetation, grass, clouds and lighting. Everything is
 * generated deterministically from the experiment seed.
 */
export class WorldRenderer {
  readonly root = new THREE.Group();
  readonly sky: THREE.Mesh;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly ambientLight: THREE.AmbientLight;
  readonly fog: THREE.FogExp2;
  readonly scene: THREE.Scene;
  layout: WorldLayout | null = null;
  builtSeed = -1;
  low = false;

  private content = new THREE.Group();
  private customGroup = new THREE.Group();
  private disposables: Array<{ dispose(): void }> = [];
  private customGeometry: { rock: THREE.BufferGeometry; trunk: THREE.BufferGeometry; blob: THREE.BufferGeometry; cone: THREE.BufferGeometry } | null = null;
  private customMats: { rock: THREE.Material; leaf: THREE.Material; darkLeaf: THREE.Material } | null = null;
  private customSig = '';
  private waterMats: THREE.MeshStandardMaterial[] = [];
  private rippleTex: THREE.CanvasTexture | null = null;
  private clouds: Array<{ sprite: THREE.Sprite; speed: number }> = [];
  private skyUniforms: {
    topColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
    sunColor: { value: THREE.Color };
    sunDir: { value: THREE.Vector3 };
  };
  private sunDir = new THREE.Vector3(0.4, 0.75, 0.4).normalize();
  currentHour = 10.5;
  private terrainMesh: THREE.Mesh | null = null;
  private clock = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    scene.add(this.root);
    scene.fog = new THREE.FogExp2(0xbcd4d5, 0.0028);
    this.fog = scene.fog;
    scene.background = new THREE.Color(0xbcd4d5);

    const skyUniforms = {
      topColor: { value: new THREE.Color().setHSL(0.59, 0.42, 0.5, THREE.SRGBColorSpace) },
      horizonColor: { value: new THREE.Color().setHSL(0.32, 0.16, 0.86, THREE.SRGBColorSpace) },
      bottomColor: { value: new THREE.Color().setHSL(0.36, 0.12, 0.56, THREE.SRGBColorSpace) },
      sunColor: { value: new THREE.Color().setHSL(0.11, 0.5, 0.92, THREE.SRGBColorSpace) },
      sunDir: { value: new THREE.Vector3(0.4, 0.75, 0.4).normalize() },
    };
    this.skyUniforms = skyUniforms;
    const skyGeo = new THREE.SphereGeometry(1, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          float t = pow(clamp(h, 0.0, 1.0), 0.48);
          vec3 col = mix(horizonColor, topColor, t);
          col = mix(bottomColor, col, smoothstep(-0.12, 0.015, h));
          float sd = max(dot(dir, normalize(sunDir)), 0.0);
          col += sunColor * (pow(sd, 520.0) * 1.15 + pow(sd, 10.0) * 0.13);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.scale.setScalar(45000);
    skyMesh.renderOrder = -20;
    skyMesh.frustumCulled = false;
    this.sky = skyMesh;
    this.root.add(this.sky);

    this.sunLight = new THREE.DirectionalLight(0xfff3df, 3.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const sc = this.sunLight.shadow.camera;
    sc.left = -38;
    sc.right = 38;
    sc.top = 38;
    sc.bottom = -38;
    sc.near = 1;
    sc.far = 260;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.06;
    this.sunLight.target.position.set(0, 0, 0);
    this.root.add(this.sunLight);
    this.root.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xcfe5ff, 0x4c5c3a, 1.0);
    this.root.add(this.hemiLight);
    this.ambientLight = new THREE.AmbientLight(0xdfeee5, 0.18);
    this.root.add(this.ambientLight);

    this.root.add(this.content);
    this.root.add(this.customGroup);
    this.updateEnvironment(10.5);
  }

  disposeContent(): void {
    this.root.remove(this.content);
    this.content.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if ((mesh as unknown as { isMesh?: boolean }).isMesh || (mesh as unknown as { isSprite?: boolean }).isSprite) {
        // geometries/materials are disposed via disposables below.
      }
    });
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // ignore already disposed
      }
    }
    this.disposables = [];
    this.content = new THREE.Group();
    this.root.add(this.content);
    this.waterMats = [];
    this.clouds = [];
    this.rippleTex = null;
    this.terrainMesh = null;
    this.customGeometry = null;
    this.customMats = null;
    this.customSig = '';
    this.customGroup.clear();
  }

  build(seed: number, low: boolean): void {
    this.disposeContent();
    this.builtSeed = seed;
    this.low = low;
    const layout = createWorldLayout(seed);
    this.layout = layout;
    const add = (d: { dispose(): void }) => this.disposables.push(d);

    // Terrain.
    const size = 240;
    const segs = low ? 96 : 150;
    const terrainGeo = new THREE.PlaneGeometry(size, size, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainHeight(x, z, seed);
      pos.setY(i, y);
      const [r, g, b] = terrainColor(x, z, y, seed);
      col.setRGB(r, g, b, THREE.SRGBColorSpace);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    add(terrainGeo);
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    add(terrainMat);
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = !low;
    terrain.name = 'terrain';
    this.terrainMesh = terrain;
    this.content.add(terrain);

    // Far horizon plain under/around the detailed terrain.
    const farGeo = new THREE.CircleGeometry(620, 48);
    farGeo.rotateX(-Math.PI / 2);
    add(farGeo);
    const farMat = new THREE.MeshStandardMaterial({ color: 0x2e4738, roughness: 1 });
    add(farMat);
    const far = new THREE.Mesh(farGeo, farMat);
    far.position.y = -3.2;
    this.content.add(far);

    // Water bodies.
    this.rippleTex = makeRippleTexture();
    add(this.rippleTex);
    const pondGeo = new THREE.CircleGeometry(1, 40);
    pondGeo.rotateX(-Math.PI / 2);
    add(pondGeo);
    for (const p of layout.ponds) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x3a7f86,
        map: this.rippleTex,
        roughness: 0.12,
        metalness: 0.25,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        emissive: 0x0b2a2e,
        emissiveIntensity: 0.45,
      });
      add(mat);
      this.waterMats.push(mat);
      const water = new THREE.Mesh(pondGeo, mat);
      water.position.set(p.x, p.waterY, p.z);
      water.scale.set(p.radius * 1.42, 1, p.radius * 1.42);
      water.renderOrder = 1;
      this.content.add(water);
    }

    // Shared geometries for vegetation.
    const trunkGeo = new THREE.CylinderGeometry(0.38, 0.62, 1, 7);
    trunkGeo.translate(0, 0.5, 0);
    const blobGeo = new THREE.IcosahedronGeometry(1, 1);
    const coneGeo = new THREE.ConeGeometry(1, 1, 8);
    coneGeo.translate(0, 0.5, 0);
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    add(trunkGeo);
    add(blobGeo);
    add(coneGeo);
    add(rockGeo);
    this.customGeometry = { rock: rockGeo, trunk: trunkGeo, blob: blobGeo, cone: coneGeo };

    const dummy = new THREE.Object3D();
    const trees = layout.trees;

    // Trunks.
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4634, roughness: 0.93 });
    add(trunkMat);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    trees.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.08, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(0.96 * t.scale, t.trunkHeight + 0.1, 0.96 * t.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    });
    trunkInst.castShadow = !low;
    trunkInst.receiveShadow = false;
    trunkInst.instanceMatrix.needsUpdate = true;
    this.content.add(trunkInst);

    // Foliage: canopy blobs for broadleaf trees, stacked cones for pines.
    const canopyTrees = trees.filter((t) => t.kind === 'canopy');
    const pineTrees = trees.filter((t) => t.kind === 'pine');
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0 });
    add(leafMat);
    const blobsPerTree = 3;
    const blobInst = new THREE.InstancedMesh(blobGeo, leafMat, Math.max(1, canopyTrees.length * blobsPerTree));
    let bi = 0;
    for (const t of canopyTrees) {
      const top = t.trunkHeight + t.y;
      const parts: Array<[number, number, number, number, number]> = [
        [0, top + 0.55 * t.scale, 0, 1.08 * t.scale, 1.05],
        [0.62 * t.scale, top + 0.24 * t.scale, 0.22 * t.scale, 0.76 * t.scale, 0.82],
        [-0.5 * t.scale, top + 0.2 * t.scale, -0.28 * t.scale, 0.68 * t.scale, 1.12],
      ];
      for (const [dx, y, dz, radius, lum] of parts) {
        dummy.position.set(t.x + dx, y, t.z + dz);
        dummy.rotation.set(t.rot * 0.7, t.rot + lum * 2.1, 0.2 * (lum - 1));
        dummy.scale.set(radius * 1.08, radius * 0.8, radius);
        dummy.updateMatrix();
        blobInst.setMatrixAt(bi, dummy.matrix);
        blobInst.setColorAt(bi, colorHSL(t.hue + (lum - 1) * 0.035, 0.35, 0.245 + 0.08 * lum));
        bi++;
      }
    }
    blobInst.count = bi;
    blobInst.castShadow = !low;
    blobInst.instanceMatrix.needsUpdate = true;
    if (blobInst.instanceColor) blobInst.instanceColor.needsUpdate = true;
    this.content.add(blobInst);

    const conesPerTree = 3;
    const coneInst = new THREE.InstancedMesh(coneGeo, leafMat, Math.max(1, pineTrees.length * conesPerTree));
    let ci = 0;
    for (const t of pineTrees) {
      const base = t.y + t.trunkHeight * 0.42;
      const s = t.scale;
      const parts: Array<[number, number, number, number]> = [
        [0, 2.05 * s, 1.07 * s, 0.21],
        [0.86 * s, 1.72 * s, 0.86 * s, 0.26],
        [1.6 * s, 1.36 * s, 0.64 * s, 0.31],
      ];
      for (const [lift, h, radius, lum] of parts) {
        dummy.position.set(t.x, base + lift, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(radius, h, radius);
        dummy.updateMatrix();
        coneInst.setMatrixAt(ci, dummy.matrix);
        coneInst.setColorAt(ci, colorHSL(t.hue - 0.02, 0.36, lum));
        ci++;
      }
    }
    coneInst.count = ci;
    coneInst.castShadow = !low;
    coneInst.instanceMatrix.needsUpdate = true;
    if (coneInst.instanceColor) coneInst.instanceColor.needsUpdate = true;
    this.content.add(coneInst);

    // Rocks.
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.02 });
    add(rockMat);
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, layout.rocks.length);
    layout.rocks.forEach((r, i) => {
      dummy.position.set(r.x, r.y + r.scale * 0.26, r.z);
      dummy.rotation.set(r.tilt, r.rot, r.tilt * 0.6);
      dummy.scale.set(r.scale, r.scale * 0.7, r.scale * 0.88);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
      rockInst.setColorAt(i, colorHSL(0.1, 0.07, 0.36 + r.tone * 0.22));
    });
    rockInst.castShadow = !low;
    rockInst.receiveShadow = false;
    rockInst.instanceMatrix.needsUpdate = true;
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    this.content.add(rockInst);

    // Bushes (two overlapping blobs each).
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    add(bushMat);
    const bushInst = new THREE.InstancedMesh(blobGeo, bushMat, Math.max(1, layout.bushes.length * 2));
    let bushI = 0;
    for (const b of layout.bushes) {
      for (let k = 0; k < 2; k++) {
        const s = b.scale * (k === 0 ? 0.62 : 0.44);
        dummy.position.set(
          b.x + (k === 0 ? 0 : 0.5 * b.scale),
          b.y + s * 0.48 + (k === 0 ? 0 : 0.08),
          b.z + (k === 0 ? 0 : -0.3 * b.scale),
        );
        dummy.rotation.set(0.15 * k, b.hue * 33 + k, 0);
        dummy.scale.set(s, s * 0.72, s);
        dummy.updateMatrix();
        bushInst.setMatrixAt(bushI, dummy.matrix);
        bushInst.setColorAt(bushI, colorHSL(b.hue + k * 0.02, 0.34, 0.205 + 0.04 * k));
        bushI++;
      }
    }
    bushInst.count = bushI;
    bushInst.castShadow = !low;
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    this.content.add(bushInst);

    // Grass tufts (instanced).
    const grassCount = low ? 1800 : 6200;
    const grassGeo = buildGrassTuftGeometry();
    add(grassGeo);
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.93,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    add(grassMat);
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    const grng = new RNG((seed ^ 0x6a55f00d) >>> 0);
    let gi = 0;
    for (let n = 0; n < grassCount * 3 && gi < grassCount; n++) {
      const angle = grng.range(0, Math.PI * 2);
      const radius = Math.sqrt(grng.next()) * 56;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      let skip = false;
      for (const p of layout.ponds) {
        if (Math.hypot(x - p.x, z - p.z) < p.radius * 1.5) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
      const y = terrainHeight(x, z, seed);
      const h = grng.range(0.24, 0.52) * (0.8 + 0.35 * smoothstep(8, 35, radius));
      dummy.position.set(x, y - 0.01, z);
      dummy.rotation.set(0, grng.range(0, Math.PI * 2), grng.range(-0.1, 0.1));
      dummy.scale.set(grng.range(0.75, 1.35), h, grng.range(0.75, 1.35));
      dummy.updateMatrix();
      grassInst.setMatrixAt(gi, dummy.matrix);
      const hue = grng.range(0.24, 0.34);
      const light = grng.range(0.19, 0.33) * (radius > PLAY_RADIUS ? 0.9 : 1);
      grassInst.setColorAt(gi, colorHSL(hue, grng.range(0.3, 0.46), light));
      gi++;
    }
    grassInst.count = gi;
    grassInst.castShadow = false;
    grassInst.receiveShadow = false;
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    this.content.add(grassInst);

    // Drifting clouds.
    const cloudTex = makeCloudTextureFallback();
    add(cloudTex);
    const cloudCount = low ? 5 : 11;
    const crng = new RNG((seed ^ 0xc10d5eed) >>> 0);
    for (let i = 0; i < cloudCount; i++) {
      const mat = new THREE.SpriteMaterial({
        map: cloudTex,
        transparent: true,
        opacity: crng.range(0.34, 0.58),
        depthWrite: false,
        fog: false,
        color: 0xffffff,
      });
      add(mat);
      const sp = new THREE.Sprite(mat);
      const ang = crng.range(0, Math.PI * 2);
      const rad = crng.range(30, 150);
      sp.position.set(Math.cos(ang) * rad, crng.range(72, 126), Math.sin(ang) * rad);
      const w = crng.range(48, 95);
      sp.scale.set(w, w * crng.range(0.3, 0.43), 1);
      sp.renderOrder = -1;
      this.content.add(sp);
      this.clouds.push({ sprite: sp, speed: crng.range(0.35, 0.9) + 0.015 * w });
    }

    this.customMats = {
      rock: new THREE.MeshStandardMaterial({ color: 0x7c7a72, roughness: 0.88, metalness: 0.02 }),
      leaf: new THREE.MeshStandardMaterial({ color: 0x3e6b48, roughness: 0.86 }),
      darkLeaf: new THREE.MeshStandardMaterial({ color: 0x335c3f, roughness: 0.88 }),
    };
    add(this.customMats.rock);
    add(this.customMats.leaf);
    add(this.customMats.darkLeaf);

    this.updateEnvironment(this.currentHour);
  }

  setCustomObstacles(obstacles: CustomObstacle[]): void {
    const sig = obstacles.map((o) => `${o.id}:${o.kind}:${o.x.toFixed(2)}:${o.z.toFixed(2)}:${o.scale.toFixed(2)}`).join('|');
    if (sig === this.customSig) return;
    this.customSig = sig;
    this.customGroup.clear();
    if (!this.customGeometry || !this.customMats) return;
    for (const o of obstacles) {
      const holder = new THREE.Group();
      holder.position.set(o.x, o.y, o.z);
      holder.rotation.y = o.rot;
      if (o.kind === 'rock') {
        const mesh = new THREE.Mesh(this.customGeometry.rock, this.customMats.rock);
        mesh.scale.set(o.scale, o.scale * 0.74, o.scale * 0.88);
        mesh.position.y = o.scale * 0.28;
        mesh.rotation.x = 0.15;
        mesh.rotation.z = 0.1;
        mesh.castShadow = !this.low;
        holder.add(mesh);
      } else {
        const trunk = new THREE.Mesh(this.customGeometry.trunk, this.customMats.rock);
        trunk.scale.set(0.9 * o.scale, o.height * 0.92, 0.9 * o.scale);
        trunk.castShadow = !this.low;
        holder.add(trunk);
        const s = o.scale;
        const top = o.height * 0.82;
        const parts: Array<[number, number, number, number, boolean]> = [
          [0, top + 0.15 * s, 0, 1.02 * s, false],
          [0.5 * s, top - 0.1 * s, 0.2 * s, 0.72 * s, true],
          [-0.42 * s, top - 0.05 * s, -0.22 * s, 0.64 * s, true],
        ];
        for (const [dx, y, dz, r, dark] of parts) {
          const blob = new THREE.Mesh(this.customGeometry.blob, dark ? this.customMats.darkLeaf : this.customMats.leaf);
          blob.position.set(dx, y + r * 0.45, dz);
          blob.scale.set(r * 1.05, r * 0.85, r);
          blob.rotation.y = 0.7;
          blob.castShadow = !this.low;
          holder.add(blob);
        }
      }
      this.customGroup.add(holder);
    }
  }

  /** Raycast against the detailed terrain mesh (used for placing apples). */
  pickTerrain(raycaster: THREE.Raycaster): THREE.Intersection | null {
    if (!this.terrainMesh) return null;
    const hits = raycaster.intersectObject(this.terrainMesh, false);
    return hits.length > 0 ? hits[0] : null;
  }

  updateEnvironment(hour: number): void {
    this.currentHour = clamp(hour, 5.5, 20);
    const t = (this.currentHour - 5.5) / (20 - 5.5);
    const elevation = 7 + 55 * Math.sin(Math.PI * clamp(t, 0, 1));
    const azimuth = 165 + (this.currentHour - 12) * 14;
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    this.skyUniforms.sunDir.value.copy(this.sunDir);

    const sinElev = clamp(Math.sin(THREE.MathUtils.degToRad(elevation)), 0.05, 1);
    const daylight = smoothstep(0.08, 0.55, sinElev);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(110);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunLight.intensity = 0.95 + 1.9 * daylight;
    const warm = new THREE.Color(0xffc48f);
    const white = new THREE.Color(0xfff1dd);
    this.sunLight.color.copy(warm).lerp(white, daylight);

    // Stylised sky dome: muted blue zenith, warm pale horizon, gentle sun aura.
    const topLow = new THREE.Color(0x30465f);
    const topHigh = new THREE.Color(0x3f7ab2);
    const horizonLow = new THREE.Color(0xd9a47f);
    const horizonHigh = new THREE.Color(0xd5e4e6);
    const bottomLow = new THREE.Color(0x4b5850);
    const bottomHigh = new THREE.Color(0x93a99d);
    this.skyUniforms.topColor.value.copy(topLow).lerp(topHigh, daylight);
    this.skyUniforms.horizonColor.value.copy(horizonLow).lerp(horizonHigh, daylight);
    this.skyUniforms.bottomColor.value.copy(bottomLow).lerp(bottomHigh, daylight);
    this.skyUniforms.sunColor.value.copy(warm).lerp(white, daylight);
    this.skyUniforms.sunDir.value.copy(this.sunDir);
    this.hemiLight.intensity = 0.35 + 0.68 * daylight;
    this.hemiLight.color.set(0xb8d2f2).lerp(new THREE.Color(0xffdfc0), 1 - daylight);
    this.hemiLight.groundColor.set(0x3b4d33);
    this.ambientLight.intensity = 0.1 + 0.12 * daylight;
    const skyLow = new THREE.Color(0xe1b18c);
    const skyHigh = new THREE.Color(0x9bbdc8);
    const fogColor = skyLow.clone().lerp(skyHigh, daylight);
    this.fog.color.copy(fogColor);
    this.scene.background = fogColor.clone();
    this.fog.density = this.low ? 0.0034 : 0.0030;
    this.sunLight.castShadow = !this.low;
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.rippleTex) {
      this.rippleTex.offset.x = (this.rippleTex.offset.x + dt * 0.007) % 1;
      this.rippleTex.offset.y = (this.rippleTex.offset.y + dt * 0.004) % 1;
    }
    for (const c of this.clouds) {
      c.sprite.position.x += c.speed * dt;
      if (c.sprite.position.x > 190) c.sprite.position.x = -190;
    }
  }

  dispose(): void {
    this.disposeContent();
  }
}
