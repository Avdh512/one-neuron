import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RNG } from '../core/rng';
import { createLayout, depthZone, floorHeight } from '../simulation/worldLayout';
import type { WorldLayout } from '../simulation/worldLayout';
import type { FoodKind, LiveEnvironment, Snapshot } from '../simulation/types';
import { OrganismVisual, createSelectionRing } from './organismMesh';
import type { VisualPose } from './organismMesh';

export type ViewportQuality = 'high' | 'balanced' | 'low';
export type CameraPreset = 'overview' | 'surface' | 'seabed' | 'closeup';

export interface HudInfo {
  cameraDepth: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetDepth: number;
  zoneName: string;
  fps: number;
  follow: boolean;
}

export interface ViewportCallbacks {
  onSelect: (organismId: number) => void;
  onPlaceFood: (pos: [number, number, number]) => void;
  onHud: (info: HudInfo) => void;
  onFollowChange: (following: boolean) => void;
}

const UP = new THREE.Vector3(0, 1, 0);
const FOOD_COLORS: Record<FoodKind, THREE.Color> = {
  phytoplankton: new THREE.Color('#9fd2b7'),
  algae: new THREE.Color('#b2c48c'),
  zooplankton: new THREE.Color('#dfbf87'),
  carrion: new THREE.Color('#d59a88'),
};
const FOOD_BASE_COUNT: Record<FoodKind, number> = { phytoplankton: 22, algae: 15, zooplankton: 18, carrion: 11 };
const FOOD_BASE_SIZE: Record<FoodKind, number> = { phytoplankton: 0.105, algae: 0.15, zooplankton: 0.135, carrion: 0.145 };
const CORAL_PALETTE = ['#d6a088', '#c99596', '#d4b687', '#95afa3', '#ab9ec0', '#d6a586'];
const ROCK_PALETTE = ['#7b8680', '#6e7a75', '#8a887c', '#61716f', '#89837a'];
const FLORA_PALETTE = ['#4f8068', '#638568', '#758b5f', '#477c74', '#819363'];
const MAX_FOOD_INSTANCES = 260 * 22 + 10;

interface TweenState {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  start: number;
  duration: number;
}

/**
 * The 3D ocean viewport. It owns rendering, lighting, camera controls and
 * visual assets only; all simulation state arrives as immutable snapshots.
 */
export class OceanViewport {
  readonly renderer: THREE.WebGLRenderer;
  private container: HTMLElement;
  private callbacks: ViewportCallbacks;
  private scene = new THREE.Scene();
  private backgroundColor = new THREE.Color('#051722');
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private worldGroup = new THREE.Group();
  private organismRoot = new THREE.Group();
  private visuals = new Map<number, OrganismVisual>();
  private ring = createSelectionRing();
  private layout: WorldLayout | null = null;
  private overviewPos = new THREE.Vector3(44, -3, 58);
  private overviewTarget = new THREE.Vector3(0, -15, 0);
  private worldKey = '';
  private builtQuality: ViewportQuality | null = null;
  private snapshot: Snapshot | null = null;
  private quality: ViewportQuality = 'high';
  private env: LiveEnvironment | null = null;
  private selectedId: number | null = null;
  private selectedPos: THREE.Vector3 | null = null;
  private lastFollowPos = new THREE.Vector3();
  private follow = false;
  private placementMode = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private raf = 0;
  private resizeObserver: ResizeObserver;
  private pointerDownPos: { x: number; y: number } | null = null;
  private tween: TweenState | null = null;
  private frames = 0;
  private fpsAccum = 0;
  private fps = 60;
  private lastHudTime = 0;
  private disposed = false;

  // Environment handles updated by applyEnvironment.
  private dome: THREE.Mesh;
  private domeUniforms: { uTop: { value: THREE.Color }; uMid: { value: THREE.Color }; uBottom: { value: THREE.Color } };
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private ambient: THREE.AmbientLight;
  private point: THREE.PointLight;
  private fog: THREE.FogExp2;
  private terrainMesh: THREE.Mesh | null = null;
  private causticsUniforms: { uTime: { value: number }; uIntensity: { value: number }; uColor: { value: THREE.Color } } | null = null;
  private floraUniforms: { uTime: { value: number }; uSway: { value: number }; uCurrent: { value: number } } | null = null;
  private shaftMaterials: { mat: THREE.ShaderMaterial; phase: number }[] = [];
  private surfaceUniforms: { uTime: { value: number }; uIntensity: { value: number }; uColor: { value: THREE.Color } } | null = null;
  private particleUniforms: { uTime: { value: number }; uPixelRatio: { value: number }; uColor: { value: THREE.Color } } | null = null;

  // Food instancing.
  private foodMesh: THREE.InstancedMesh;
  private foodCache = new Map<number, { offsets: Float32Array; phases: Float32Array }>();
  private foodDummy = new THREE.Object3D();
  private foodColor = new THREE.Color();

  constructor(container: HTMLElement, callbacks: ViewportCallbacks, quality: ViewportQuality = 'high') {
    this.container = container;
    this.callbacks = callbacks;
    this.quality = quality;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'ocean-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Interactive 3D ocean ecosystem');
    container.appendChild(this.renderer.domElement);
    this.applyRendererQuality();

    this.scene.background = this.backgroundColor;
    this.fog = new THREE.FogExp2('#072a3a', 0.016);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.08, 4200);
    this.camera.position.set(42, -5, 52);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.85;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 500;
    this.controls.maxPolarAngle = Math.PI * 0.94;
    this.controls.minPolarAngle = 0.06;

    // Underwater gradient dome, centred on the camera every frame.
    this.domeUniforms = {
      uTop: { value: new THREE.Color('#0f5a6c') },
      uMid: { value: new THREE.Color('#072b3c') },
      uBottom: { value: new THREE.Color('#020b14') },
    };
    const domeMat = new THREE.ShaderMaterial({
      uniforms: this.domeUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottom, uMid, smoothstep(0.0, 0.52, h));
          col = mix(col, uTop, smoothstep(0.5, 1.0, h));
          // A soft brightening toward the surface sun position.
          float glow = pow(max(0.0, dot(normalize(vDir), normalize(vec3(0.25, 0.9, 0.22)))), 9.0);
          col += uTop * glow * 0.35;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 20), domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.scene.add(this.dome);

    // Lighting rig.
    this.hemi = new THREE.HemisphereLight('#87e0ee', '#0b202e', 1.05);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight('#1a4a60', 0.55);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight('#c3efff', 2.4);
    this.sun.castShadow = quality !== 'low';
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 180;
    this.sun.shadow.camera.left = -58;
    this.sun.shadow.camera.right = 58;
    this.sun.shadow.camera.top = 58;
    this.sun.shadow.camera.bottom = -58;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.point = new THREE.PointLight('#3bb7b7', 22, 75, 2);
    this.point.position.set(0, -8, 6);
    this.scene.add(this.point);

    // Persistent object groups.
    this.scene.add(this.worldGroup);
    this.organismRoot.name = 'organisms';
    this.scene.add(this.organismRoot);
    this.ring.visible = false;
    this.scene.add(this.ring);

    // Drifting food clouds (one InstancedMesh, shared low-poly geometry).
    const foodGeo = new THREE.SphereGeometry(1, 6, 4);
    const foodMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.foodMesh = new THREE.InstancedMesh(foodGeo, foodMat, MAX_FOOD_INSTANCES);
    this.foodMesh.name = 'food-clouds';
    this.foodMesh.count = 0;
    this.foodMesh.frustumCulled = false;
    this.foodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.foodMesh);

    // Pointer events for picking / placing; OrbitControls handles orbit & pan.
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerleave', this.onPointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.clock.start();
    this.loop();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  setSnapshot(snapshot: Snapshot): void {
    this.snapshot = snapshot;
    const key = `${snapshot.seed}|${snapshot.world.width}|${snapshot.world.length}|${snapshot.world.depth}|${snapshot.world.terrainComplexity}|${snapshot.mode}`;
    if (key !== this.worldKey || this.builtQuality !== this.quality) {
      const preserve = key === this.worldKey;
      this.buildWorld(snapshot, preserve);
      this.worldKey = key;
      this.builtQuality = this.quality;
    }
    this.applyEnvironment(snapshot.environment, snapshot.time);
    this.syncOrganisms(snapshot);
    this.updateFood(snapshot, snapshot.time);
    this.syncSelection(snapshot);
  }

  setFollow(enabled: boolean): void {
    if (enabled && this.selectedPos) {
      this.follow = true;
      this.lastFollowPos.copy(this.selectedPos);
    } else {
      this.follow = false;
    }
  }

  isFollowing(): boolean {
    return this.follow;
  }

  setCameraPreset(preset: CameraPreset, instant = false): void {
    if (!this.layout) return;
    const wasFollow = this.follow;
    if (preset === 'closeup') {
      this.follow = !!this.selectedPos;
      if (this.selectedPos) this.lastFollowPos.copy(this.selectedPos);
    } else {
      this.follow = false;
    }
    if (wasFollow !== this.follow) this.callbacks.onFollowChange(this.follow);
    this.startCameraMove(this.goalForPreset(preset), instant);
  }

  setQuality(quality: ViewportQuality): void {
    if (quality === this.quality) return;
    this.quality = quality;
    this.applyRendererQuality();
    if (this.snapshot) {
      this.buildWorld(this.snapshot, true);
      this.builtQuality = quality;
      this.syncOrganisms(this.snapshot);
      this.updateFood(this.snapshot, this.snapshot.time);
      this.applyEnvironment(this.snapshot.environment, this.snapshot.time);
      this.syncSelection(this.snapshot);
    }
  }

  setFoodPlacementMode(active: boolean): void {
    this.placementMode = active;
    this.renderer.domElement.classList.toggle('placing-food', active);
  }

  isPlacingFood(): boolean {
    return this.placementMode;
  }

  getRendererInfo(): { calls: number; triangles: number } {
    const info = this.renderer.info.render;
    return { calls: info.calls, triangles: info.triangles };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.container.innerHTML = '';
  }

  // -------------------------------------------------------------------------
  // World construction
  // -------------------------------------------------------------------------

  private applyRendererQuality(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 1.75 : this.quality === 'balanced' ? 1.35 : 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = this.quality !== 'low';
  }

  private resize(): void {
    const w = Math.max(200, this.container.clientWidth);
    const h = Math.max(200, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.particleUniforms) this.particleUniforms.uPixelRatio.value = this.renderer.getPixelRatio();
  }

  private clearWorldGroup(): void {
    const disposeMaterial = (m: THREE.Material) => {
      const mat = m as THREE.Material & { [key: string]: unknown };
      for (const key of ['map', 'emissiveMap', 'roughnessMap', 'normalMap']) {
        const tex = mat[key];
        if (tex && tex instanceof THREE.Texture) tex.dispose();
      }
      m.dispose();
    };
    this.worldGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) mesh.material.forEach(disposeMaterial);
        else disposeMaterial(mesh.material);
      }
    });
    this.worldGroup.clear();
    this.terrainMesh = null;
    this.causticsUniforms = null;
    this.floraUniforms = null;
    this.shaftMaterials = [];
    this.surfaceUniforms = null;
    this.particleUniforms = null;
  }

  private buildWorld(snapshot: Snapshot, preserveCamera: boolean): void {
    this.clearWorldGroup();
    this.foodCache.clear();
    this.foodMesh.count = 0;
    if (!preserveCamera) this.tween = null;
    const world = snapshot.world;
    const layout = createLayout({
      seed: snapshot.seed,
      width: world.width,
      length: world.length,
      depth: world.depth,
      terrainComplexity: world.terrainComplexity,
    });
    this.layout = layout;
    const { width, length, depth } = world;
    const seed = snapshot.seed;
    const shallow = depth <= 80;
    const floorCenter = floorHeight(layout, 0, 0);
    const topY = layout.habitat.maxSpawnY;
    const deep = !shallow;
    this.computeOverviewView(layout, floorCenter, topY, shallow);

    // Dome / fog palette.
    if (deep) {
      this.domeUniforms.uTop.value.set('#134b5c');
      this.domeUniforms.uMid.value.set('#082633');
      this.domeUniforms.uBottom.value.set('#020b12');
      this.backgroundColor.set('#04161f');
      this.fog.color.set('#071f2b');
    } else {
      this.domeUniforms.uTop.value.set('#287e91');
      this.domeUniforms.uMid.value.set('#0c4055');
      this.domeUniforms.uBottom.value.set('#041924');
      this.backgroundColor.set('#072531');
      this.fog.color.set('#0c3a47');
    }

    // Sun and shadow target scale with the world.
    this.sun.position.set(width * 0.28, floorCenter + Math.min(depth, 55) + 28, length * 0.18);
    this.sun.target.position.set(0, floorCenter + 8, 0);
    const shadowExtent = Math.min(95, Math.max(width, length) * 0.62);
    this.sun.shadow.camera.left = -shadowExtent;
    this.sun.shadow.camera.right = shadowExtent;
    this.sun.shadow.camera.top = shadowExtent;
    this.sun.shadow.camera.bottom = -shadowExtent;
    this.sun.shadow.camera.far = Math.max(220, depth * 2 + 80);
    this.sun.shadow.camera.updateProjectionMatrix();
    this.point.position.set(0, floorCenter + 7, 4);
    this.controls.maxDistance = Math.max(width, length, depth * 0.5) * 1.9 + 75;

    // --- Seafloor terrain -------------------------------------------------
    const matSeg = this.quality === 'high' ? 1.05 : this.quality === 'balanced' ? 1.55 : 2.2;
    const segX = Math.max(36, Math.min(this.quality === 'low' ? 72 : 140, Math.round(width / matSeg)));
    const segZ = Math.max(36, Math.min(this.quality === 'low' ? 72 : 140, Math.round(length / matSeg)));
    const terrainGeo = new THREE.PlaneGeometry(width, length, segX, segZ);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color(deep ? '#8e968d' : '#c8b896');
    const sandDark = new THREE.Color(deep ? '#586b6d' : '#9b9179');
    const reefColor = new THREE.Color(deep ? '#627b7d' : '#7f9c86');
    const tmpColor = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = floorHeight(layout, x, z);
      pos.setY(i, y);
      let reef = 0;
      for (const site of layout.reefSites) {
        const d2 = (x - site.x) ** 2 + (z - site.z) ** 2;
        reef += Math.exp(-d2 / ((site.radius * 2.15) ** 2));
      }
      const ripple = 0.5 + 0.5 * Math.sin(x * 0.34 + Math.sin(z * 0.21) * 2.2 + layout.phases[0]) * Math.cos(z * 0.29 + layout.phases[1]);
      tmpColor.copy(sand).lerp(sandDark, THREE.MathUtils.clamp(ripple * 0.35 + (y - layout.floorBase) * 0.02, 0, 0.65));
      tmpColor.lerp(reefColor, THREE.MathUtils.clamp(reef * 0.68, 0, 0.82));
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.25,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    terrain.name = 'terrain';
    terrain.frustumCulled = false;
    this.worldGroup.add(terrain);
    this.terrainMesh = terrain;

    // Caustic light overlay on the seafloor (fades with depth and turbidity).
    const causticGeo = terrainGeo.clone();
    const cPos = causticGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cPos.count; i++) cPos.setY(i, cPos.getY(i) + 0.045);
    this.causticsUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Color('#e0e4c8') },
    };
    const causticMat = new THREE.ShaderMaterial({
      uniforms: this.causticsUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime; uniform float uIntensity; uniform vec3 uColor;
        varying vec3 vWorldPos;
        void main() {
          vec2 p = vWorldPos.xz;
          float c1 = sin(p.x * 0.62 + uTime * 0.32 + sin(p.y * 0.37 + uTime * 0.21) * 1.6);
          float c2 = sin(p.y * 0.55 - uTime * 0.27 + sin(p.x * 0.31 + uTime * 0.17) * 1.8);
          float web = pow(max(0.0, 1.0 - abs(c1 * c2)), 6.0);
          float fine = pow(max(0.0, 1.0 - abs(sin((p.x + p.y) * 0.92 + uTime * 0.42))), 10.0) * 0.28;
          float fade = exp(-length(p) * 0.011);
          float a = clamp((web * 1.35 + fine) * fade * uIntensity, 0.0, 1.0);
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });
    const caustics = new THREE.Mesh(causticGeo, causticMat);
    caustics.frustumCulled = false;
    caustics.renderOrder = 1;
    this.worldGroup.add(caustics);

    // Distant abyssal apron beyond the playable shelf. It hides the hard edge
    // of the terrain plane and dissolves into fog like a continental slope.
    const apronGeo = new THREE.PlaneGeometry(width * 7, length * 7, 24, 24);
    apronGeo.rotateX(-Math.PI / 2);
    const apronPos = apronGeo.attributes.position as THREE.BufferAttribute;
    const apronY = layout.floorBase - layout.floorAmp * 2.1;
    const apronDepth = layout.floorAmp * 0.9 + Math.max(2, depth * 0.03);
    for (let i = 0; i < apronPos.count; i++) {
      const ax = apronPos.getX(i);
      const az = apronPos.getZ(i);
      const undulate = Math.sin(ax * 0.021 + layout.phases[0]) * Math.cos(az * 0.019 + layout.phases[2]);
      apronPos.setY(i, apronY + undulate * apronDepth);
    }
    apronGeo.computeVertexNormals();
    const apronMat = new THREE.MeshStandardMaterial({
      color: deep ? '#14313a' : '#29463f',
      roughness: 1,
      metalness: 0,
    });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.y = 0;
    apron.receiveShadow = false;
    apron.frustumCulled = false;
    apron.name = 'abyssal-apron';
    this.worldGroup.add(apron);

    // --- Rocks (instanced) ------------------------------------------------
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94, metalness: 0.03, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, layout.rocks.length);
    const rockRng = new RNG((seed ^ 0x0c0a1) >>> 0);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    layout.rocks.forEach((r, i) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rotX, r.rotY, r.rotZ);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      col.set(ROCK_PALETTE[r.colorIdx % ROCK_PALETTE.length]).multiplyScalar(rockRng.range(0.72, 1.02));
      rocks.setColorAt(i, col);
    });
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.castShadow = this.quality !== 'low';
    rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    rocks.name = 'rocks';
    this.worldGroup.add(rocks);

    // --- Corals (instanced stems + heads) ---------------------------------
    const coralRng = new RNG((seed ^ 0x0c0a2) >>> 0);
    const stems: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
    const heads: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
    const addStem = (origin: THREE.Vector3, rotY: number, dirLocal: THREE.Vector3, len: number, rad: number, color: THREE.Color) => {
      const dir = dirLocal.clone().applyAxisAngle(UP, rotY).normalize();
      const mid = origin.clone().addScaledVector(dir, len * 0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
      const matrix = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(rad, len, rad));
      stems.push({ matrix, color: color.clone() });
    };
    const addHead = (pos: THREE.Vector3, radius: number, flatY: number, color: THREE.Color) => {
      const matrix = new THREE.Matrix4().compose(pos, new THREE.Quaternion(), new THREE.Vector3(radius, radius * flatY, radius));
      heads.push({ matrix, color: color.clone() });
    };
    for (const c of layout.corals) {
      const baseColor = new THREE.Color(CORAL_PALETTE[c.colorIdx % CORAL_PALETTE.length]).multiplyScalar(coralRng.range(0.82, 1.06));
      const s = c.scale;
      const origin = new THREE.Vector3(c.x, c.y, c.z);
      if (c.type === 0) {
        // Branching coral: a trunk with 5–6 diverging arms and rounded tips.
        const trunkLen = s * 0.86;
        const trunkDir = new THREE.Vector3(c.tilt, 1, c.tilt * 0.6).normalize();
        addStem(origin, c.rotY, trunkDir, trunkLen, s * 0.105, baseColor);
        const trunkTop = origin.clone().add(trunkDir.clone().applyAxisAngle(UP, c.rotY).multiplyScalar(trunkLen));
        const arms = 5 + coralRng.int(0, 1);
        for (let a = 0; a < arms; a++) {
          const ang = (a / arms) * Math.PI * 2 + coralRng.range(-0.3, 0.3);
          const tilt = coralRng.range(0.48, 0.95);
          const dirLocal = new THREE.Vector3(Math.cos(ang) * Math.sin(tilt) * 0.72, Math.cos(tilt), Math.sin(ang) * Math.sin(tilt) * 0.72).normalize();
          const start = a < 2 ? trunkTop.clone().addScaledVector(trunkDir.clone().applyAxisAngle(UP, c.rotY), -trunkLen * 0.25) : trunkTop;
          const len = s * coralRng.range(0.48, 0.78);
          const armColor = baseColor.clone().lerp(new THREE.Color('#ffffff'), coralRng.range(0, 0.14));
          addStem(start, c.rotY, dirLocal, len, s * 0.074, armColor);
          const dirW = dirLocal.clone().applyAxisAngle(UP, c.rotY).normalize();
          const tip = start.clone().addScaledVector(dirW, len);
          addHead(tip, s * coralRng.range(0.1, 0.16), 0.9, armColor.clone().lerp(new THREE.Color('#fff0d6'), 0.18));
        }
        addHead(trunkTop, s * 0.16, 0.92, baseColor);
      } else if (c.type === 1) {
        // Sea fan: thin branches in a mostly vertical fan.
        addStem(origin, c.rotY, new THREE.Vector3(0, 1, 0), s * 0.3, s * 0.09, baseColor);
        const fanOrigin = origin.clone().add(new THREE.Vector3(0, s * 0.28, 0));
        const count = 9;
        for (let f = 0; f < count; f++) {
          const a = (f / (count - 1)) * 2 - 1; // -1..1
          const dirLocal = new THREE.Vector3(Math.sin(a * 1.08), Math.cos(a * 1.08), coralRng.range(-0.08, 0.22)).normalize();
          const len = s * (0.95 + coralRng.range(-0.18, 0.22)) * (1 - Math.abs(a) * 0.22);
          const color = baseColor.clone().lerp(new THREE.Color('#f6dccf'), coralRng.range(0.04, 0.2));
          addStem(fanOrigin, c.rotY, dirLocal, len, s * 0.05, color);
          const tip = fanOrigin.clone().addScaledVector(dirLocal.clone().applyAxisAngle(UP, c.rotY), len);
          addHead(tip, s * 0.075, 1.25, color);
        }
      } else if (c.type === 2) {
        // Brain coral dome.
        addHead(new THREE.Vector3(c.x, c.y + s * 0.42, c.z), s * 0.68, 0.68, baseColor);
        addHead(new THREE.Vector3(c.x + s * 0.22, c.y + s * 0.36, c.z + s * 0.1), s * 0.36, 0.72, baseColor.clone().lerp(new THREE.Color('#ffe6c2'), 0.12));
      } else {
        // Table coral: a stalk and a broad horizontal plate.
        addStem(origin, c.rotY, new THREE.Vector3(0, 1, 0), s * 0.6, s * 0.095, baseColor);
        addHead(new THREE.Vector3(c.x, c.y + s * 0.66, c.z), s * 1.0, 0.125, baseColor.clone().lerp(new THREE.Color('#f3d5b0'), 0.08));
        addHead(new THREE.Vector3(c.x + s * 0.34, c.y + s * 0.61, c.z - s * 0.2), s * 0.55, 0.12, baseColor);
      }
    }
    if (stems.length > 0) {
      const stemMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(1, 1, 1, 6),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78, metalness: 0.02 }),
        stems.length,
      );
      stems.forEach((s, i) => {
        stemMesh.setMatrixAt(i, s.matrix);
        stemMesh.setColorAt(i, s.color);
      });
      stemMesh.instanceMatrix.needsUpdate = true;
      if (stemMesh.instanceColor) stemMesh.instanceColor.needsUpdate = true;
      stemMesh.castShadow = this.quality !== 'low';
      stemMesh.receiveShadow = true;
      stemMesh.frustumCulled = false;
      this.worldGroup.add(stemMesh);
    }
    if (heads.length > 0) {
      const headMesh = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1, 1),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0.02, emissive: '#2a1a12', emissiveIntensity: 0.18 }),
        heads.length,
      );
      heads.forEach((h, i) => {
        headMesh.setMatrixAt(i, h.matrix);
        headMesh.setColorAt(i, h.color);
      });
      headMesh.instanceMatrix.needsUpdate = true;
      if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
      headMesh.castShadow = this.quality !== 'low';
      headMesh.receiveShadow = true;
      headMesh.frustumCulled = false;
      this.worldGroup.add(headMesh);
    }

    // --- Kelp forests and seagrass (instanced, vertex-shader sway) --------
    this.floraUniforms = { uTime: { value: 0 }, uSway: { value: 1 }, uCurrent: { value: 0.12 } };
    const floraGeo = new THREE.PlaneGeometry(1, 1, 1, 10);
    floraGeo.translate(0, 0.5, 0);
    const floraMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.82,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94,
    });
    const floraUniforms = this.floraUniforms;
    floraMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = floraUniforms.uTime;
      shader.uniforms.uSway = floraUniforms.uSway;
      shader.uniforms.uCurrent = floraUniforms.uCurrent;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\nuniform float uTime;\nuniform float uSway;\nuniform float uCurrent;',
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 iOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 iOrigin = vec3(0.0);
        #endif
        float hgt = clamp(position.y, 0.0, 1.0);
        float flPh = iOrigin.x * 0.21 + iOrigin.z * 0.17;
        transformed.x += sin(uTime * 0.78 + flPh + position.y * 2.4) * 0.26 * hgt * hgt * uSway;
        transformed.z += cos(uTime * 0.61 + flPh * 1.3 + position.y * 1.8) * 0.14 * hgt * hgt * uSway;
        transformed.x += sin(uTime * 0.24 + flPh * 0.4) * 0.22 * hgt * uCurrent;
        `,
      );
    };
    floraMat.customProgramCacheKey = () => 'deep-blue-flora-sway-v2';
    const flora = new THREE.InstancedMesh(floraGeo, floraMat, layout.kelp.length);
    const floraRng = new RNG((seed ^ 0x0c0a3) >>> 0);
    layout.kelp.forEach((k, i) => {
      dummy.position.set(k.x, k.y - 0.05, k.z);
      dummy.rotation.set(0, k.rotY, 0);
      dummy.scale.set(k.width, k.height, 1);
      dummy.updateMatrix();
      flora.setMatrixAt(i, dummy.matrix);
      col.set(FLORA_PALETTE[k.colorIdx % FLORA_PALETTE.length]).multiplyScalar(floraRng.range(0.78, 1.06));
      flora.setColorAt(i, col);
    });
    flora.instanceMatrix.needsUpdate = true;
    if (flora.instanceColor) flora.instanceColor.needsUpdate = true;
    flora.receiveShadow = true;
    flora.frustumCulled = false;
    flora.name = 'flora';
    this.worldGroup.add(flora);

    // --- Suspended particles -------------------------------------------------
    const particleCount = this.quality === 'high' ? 1500 : this.quality === 'balanced' ? 900 : 420;
    const pPositions = new Float32Array(particleCount * 3);
    const pPhases = new Float32Array(particleCount);
    const pSizes = new Float32Array(particleCount);
    const particleRng = new RNG((seed ^ 0x0b0b1e) >>> 0);
    const pRegionBottom = deep ? floorCenter - 14 : -depth + 1;
    const pRegionTop = deep ? topY + 6 : -1;
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = particleRng.range(-width * 0.62, width * 0.62);
      pPositions[i * 3 + 1] = particleRng.range(pRegionBottom, pRegionTop);
      pPositions[i * 3 + 2] = particleRng.range(-length * 0.62, length * 0.62);
      pPhases[i] = particleRng.range(0, Math.PI * 2);
      pSizes[i] = particleRng.range(0.45, 1.7);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhases, 1));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSizes, 1));
    this.particleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uColor: { value: new THREE.Color(deep ? '#9dc5c4' : '#d7dfcf') },
    };
    const pMat = new THREE.ShaderMaterial({
      uniforms: this.particleUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aPhase; attribute float aSize;
        uniform float uTime; uniform float uPixelRatio;
        varying float vFade;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.11 + aPhase + position.y * 0.2) * 1.8;
          p.y += sin(uTime * 0.085 + aPhase * 1.8 + position.x * 0.15) * 0.8;
          p.z += cos(uTime * 0.095 + aPhase + position.y * 0.3) * 1.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (95.0 / max(1.0, -mv.z)), 1.0, 22.0);
          vFade = smoothstep(110.0, 6.0, -mv.z) * 0.75 + 0.12;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(uColor, a * 0.52 * vFade);
        }
      `,
    });
    const points = new THREE.Points(pGeo, pMat);
    points.frustumCulled = false;
    points.renderOrder = 3;
    points.name = 'particles';
    this.worldGroup.add(points);

    // --- Surface ceiling (visible from the upper-water camera) --------------
    this.surfaceUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0.25 },
      uColor: { value: new THREE.Color('#9ce7ec') },
    };
    const surfaceMat = new THREE.ShaderMaterial({
      uniforms: this.surfaceUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime; uniform float uIntensity; uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float w1 = sin(vUv.x * 46.0 + uTime * 0.45 + sin(vUv.y * 17.0 + uTime * 0.2) * 2.2);
          float w2 = sin(vUv.y * 52.0 - uTime * 0.36 + sin(vUv.x * 14.0) * 1.7);
          float glint = pow(max(0.0, w1 * w2), 3.0) * 0.9 + 0.07;
          float vig = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x) * smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
          float a = clamp(glint * vig * uIntensity, 0.0, 1.0);
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.3, length * 1.3), surfaceMat);
    surface.rotation.x = Math.PI / 2;
    surface.position.y = -0.08;
    surface.frustumCulled = false;
    surface.renderOrder = 2;
    surface.name = 'surface';
    this.worldGroup.add(surface);

    // --- Volumetric-looking shafts of light (shallow water) ------------------
    if (!deep) {
      const shaftRng = new RNG((seed ^ 0x5aaf7) >>> 0);
      const shaftGeo = new THREE.PlaneGeometry(1, 1);
      const shaftCount = this.quality === 'low' ? 5 : 9;
      for (let i = 0; i < shaftCount; i++) {
        const phase = shaftRng.range(0, 100);
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uPhase: { value: phase },
            uOpacity: { value: 0.12 },
            uColor: { value: new THREE.Color('#b6f1eb') },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
          `,
          fragmentShader: `
            uniform float uTime; uniform float uPhase; uniform float uOpacity; uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
              float edge = smoothstep(0.0, 0.26, vUv.x) * smoothstep(1.0, 0.74, vUv.x);
              float streaks = 0.55 + 0.45 * sin(vUv.x * 21.0 + uTime * 0.22 + uPhase + sin(vUv.x * 6.0 + uTime * 0.1 + uPhase) * 2.0);
              float fade = pow(clamp(vUv.y, 0.0, 1.0), 1.35);
              float a = edge * streaks * fade * uOpacity;
              gl_FragColor = vec4(uColor * a, a);
            }
          `,
        });
        const mesh = new THREE.Mesh(shaftGeo, mat);
        const w = shaftRng.range(7, 14) * (width / 100);
        const h = depth * 1.08;
        mesh.scale.set(w, h, 1);
        mesh.position.set(shaftRng.range(-width * 0.3, width * 0.3), -depth * 0.5, shaftRng.range(-length * 0.3, length * 0.3));
        mesh.rotation.y = shaftRng.range(0, Math.PI);
        mesh.rotation.z = shaftRng.range(-0.13, 0.13);
        mesh.renderOrder = 2;
        mesh.frustumCulled = false;
        mesh.name = `light-shaft-${i}`;
        this.worldGroup.add(mesh);
        this.shaftMaterials.push({ mat, phase });
      }
    }

    // Clear stale organism visuals when dimensions/quality change.
    if (!preserveCamera) {
      for (const visual of this.visuals.values()) this.organismRoot.remove(visual.group);
      this.visuals.clear();
      this.selectedPos = null;
    }

    if (!preserveCamera) {
      const goal = this.goalForPreset('overview');
      this.setCameraImmediate(goal.pos, goal.target);
    }
  }

  // -------------------------------------------------------------------------
  // Environment and dynamic objects
  // -------------------------------------------------------------------------

  private applyEnvironment(env: LiveEnvironment, time: number): void {
    this.env = env;
    if (!this.layout) return;
    const { depth } = this.layout.params;
    const shallow = depth <= 80;
    const light = env.light;
    const clarity = env.clarity;
    const turbidity = 1 - clarity;

    this.sun.intensity = (1.05 + light * 2.35) * (shallow ? 1 : 0.68);
    this.sun.color.set(env.pollution > 0.25 ? '#d8cfae' : '#f4e3c0');
    this.hemi.intensity = 0.9 + light * 0.3;
    this.hemi.color.set(env.pollution > 0.3 ? '#a9c2ae' : '#a8d8da');
    this.ambient.intensity = 0.55 + light * 0.16;
    this.point.intensity = 13 + light * 10;
    this.point.color.set('#5fa59a');

    // Fog thickens with turbidity, pollution and depth; open water reads as
    // luminous petrol blue rather than black.
    const fresh = shallow ? new THREE.Color('#0e4150') : new THREE.Color('#0a2633');
    const murky = new THREE.Color('#414f3f');
    this.fog.color.copy(fresh).lerp(murky, THREE.MathUtils.clamp(turbidity * 0.72 + env.pollution * 0.7, 0, 1));
    this.backgroundColor.copy(this.fog.color).multiplyScalar(0.62);
    this.fog.density = (shallow ? 0.0068 : 0.009) + turbidity * 0.021 + env.pollution * 0.012;

    if (this.causticsUniforms) {
      const lightAtFloor = Math.exp(-depth / (40 + clarity * 90));
      this.causticsUniforms.uIntensity.value = shallow ? light * clarity * (1 - env.pollution * 0.75) * 0.38 : clampNumber(lightAtFloor * light * 1.0, 0, 0.2);
    }
    for (const { mat } of this.shaftMaterials) {
      mat.uniforms.uOpacity.value = light * (0.35 + 0.65 * clarity) * (1 - env.pollution * 0.6) * 0.24;
    }
    if (this.surfaceUniforms) {
      this.surfaceUniforms.uIntensity.value = 0.1 + light * (shallow ? 0.38 : 0.08);
    }
    if (this.floraUniforms) {
      this.floraUniforms.uCurrent.value = env.currentSpeed * (shallow ? 1 : 0.6);
    }
    // Tint exposure subtly with light, but never below a visible floor.
    this.renderer.toneMappingExposure = 1.08 + Math.min(0.12, light * 0.1);
    void time;
  }

  private syncOrganisms(snapshot: Snapshot): void {
    const seen = new Set<number>();
    const detail = this.quality === 'high' ? 2 : this.quality === 'balanced' ? 1 : 0;
    for (const state of snapshot.organisms) {
      seen.add(state.id);
      let visual = this.visuals.get(state.id);
      if (!visual) {
        visual = new OrganismVisual(state.morph, state.speciesColor, detail, state.id);
        this.visuals.set(state.id, visual);
        this.organismRoot.add(visual.group);
      }
      const pose: VisualPose = {
        x: state.x,
        y: state.y,
        z: state.z,
        yaw: state.yaw,
        pitch: state.pitch,
        roll: state.roll,
        phase: state.phase,
        stroke: state.stroke,
        steer: state.steer,
        trim: state.trim,
        heave: state.heave,
        burst: state.burst,
      };
      visual.updatePose(pose);
    }
    if (this.visuals.size !== seen.size) {
      for (const [id, visual] of this.visuals) {
        if (!seen.has(id)) {
          this.organismRoot.remove(visual.group);
          this.visuals.delete(id);
        }
      }
    }
  }

  private syncSelection(snapshot: Snapshot): void {
    const sel = snapshot.selected;
    this.selectedId = sel?.detail.id ?? null;
    if (!sel) {
      this.ring.visible = false;
      this.selectedPos = null;
      this.follow = false;
      return;
    }
    const state = snapshot.organisms.find((o) => o.id === sel.detail.id);
    if (!state) {
      this.ring.visible = false;
      this.selectedPos = null;
      return;
    }
    const wasNull = this.selectedPos === null;
    this.selectedPos = this.selectedPos ?? new THREE.Vector3();
    this.selectedPos.set(state.x, state.y, state.z);
    if (wasNull && this.follow) this.lastFollowPos.copy(this.selectedPos);
    const visual = this.visuals.get(state.id);
    const r = visual ? visual.getRingRadius() : 0.7;
    this.ring.visible = true;
    this.ring.position.set(state.x, state.y - Math.max(0.3, r * 0.22), state.z);
    this.ring.scale.setScalar(r * (1 + 0.05 * Math.sin(this.elapsed * 3.2)));
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.62 + 0.2 * Math.sin(this.elapsed * 2.4);
  }

  private getFoodCache(id: number): { offsets: Float32Array; phases: Float32Array } {
    let entry = this.foodCache.get(id);
    if (!entry) {
      const rng = new RNG((Math.imul(id, 2654435761) ^ 0x9e3779b9) >>> 0);
      const maxCount = 22;
      const offsets = new Float32Array(maxCount * 3);
      const phases = new Float32Array(maxCount);
      for (let i = 0; i < maxCount; i++) {
        // Cube-root radial distribution sampled uniformly inside a unit ball.
        const theta = rng.range(0, Math.PI * 2);
        const cosPhi = rng.range(-1, 1);
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const radius = Math.cbrt(rng.next()) * 0.94;
        offsets[i * 3] = radius * sinPhi * Math.cos(theta);
        offsets[i * 3 + 1] = radius * cosPhi * 0.72;
        offsets[i * 3 + 2] = radius * sinPhi * Math.sin(theta);
        phases[i] = rng.range(0, Math.PI * 2);
      }
      entry = { offsets, phases };
      this.foodCache.set(id, entry);
    }
    return entry;
  }

  private updateFood(snapshot: Snapshot, time: number): void {
    let index = 0;
    const dummy = this.foodDummy;
    for (const patch of snapshot.foods) {
      const baseCount = FOOD_BASE_COUNT[patch.kind];
      const count = Math.max(1, Math.min(baseCount, Math.ceil(patch.ratio * baseCount)));
      const cache = this.getFoodCache(patch.id);
      const baseColor = FOOD_COLORS[patch.kind];
      const sizeBase = FOOD_BASE_SIZE[patch.kind] * (0.72 + 0.5 * patch.ratio);
      for (let i = 0; i < count && index < MAX_FOOD_INSTANCES; i++, index++) {
        const ox = cache.offsets[i * 3];
        const oy = cache.offsets[i * 3 + 1];
        const oz = cache.offsets[i * 3 + 2];
        const ph = cache.phases[i];
        const drift = Math.sin(time * 0.42 + ph) * 0.08 + 1;
        const px = patch.x + ox * patch.radius * drift + Math.sin(time * 0.17 + ph * 0.5) * 0.35;
        const py = patch.y + oy * patch.radius * (0.92 + 0.06 * Math.sin(time * 0.35 + ph * 1.3));
        const pz = patch.z + oz * patch.radius * drift + Math.cos(time * 0.14 + ph * 0.6) * 0.35;
        const pulse = 0.72 + 0.38 * Math.sin(time * 1.4 + ph * 2.1);
        const s = sizeBase * pulse;
        dummy.position.set(px, py, pz);
        dummy.scale.setScalar(Math.max(0.001, s));
        dummy.updateMatrix();
        this.foodMesh.setMatrixAt(index, dummy.matrix);
        this.foodColor.copy(baseColor).multiplyScalar(0.42 + 0.58 * patch.ratio);
        this.foodMesh.setColorAt(index, this.foodColor);
      }
    }
    this.foodMesh.count = index;
    this.foodMesh.instanceMatrix.needsUpdate = true;
    if (this.foodMesh.instanceColor) this.foodMesh.instanceColor.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // Camera
  // -------------------------------------------------------------------------

  private goalForPreset(preset: CameraPreset): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const layout = this.layout!;
    const { width, length, depth } = layout.params;
    const shallow = depth <= 80;
    const centerFloorY = floorHeight(layout, 0, 0);
    const topY = layout.habitat.maxSpawnY;
    if (preset === 'closeup') {
      const p = this.selectedPos ?? this.lastFollowPos.clone().set(0, (centerFloorY + topY) * 0.5, 0);
      const lift = shallow ? 0.75 : 0.6;
      return {
        pos: new THREE.Vector3(p.x + 1.65, p.y + lift, p.z + 2.55),
        target: new THREE.Vector3(p.x, p.y, p.z),
      };
    }
    if (preset === 'seabed') {
      const target = new THREE.Vector3(0, centerFloorY + 3.4, 0);
      const pos = new THREE.Vector3(width * 0.24, centerFloorY + (shallow ? 8.0 : 10.5), length * 0.27);
      return { pos, target };
    }
    if (preset === 'surface') {
      const target = new THREE.Vector3(0, shallow ? -8.8 : topY - 9, 0);
      const pos = new THREE.Vector3(width * 0.15, shallow ? -2.0 : topY - 1.8, length * 0.25);
      return { pos, target };
    }
    // Overview: the build step evaluates orbit candidates against the actual
    // obstacle layout and keeps the angle with the clearest line of sight.
    return { pos: this.overviewPos.clone(), target: this.overviewTarget.clone() };
  }

  /**
   * Choose an overview camera orbit whose sight-line to the reef centre is
   * least obstructed by boulders, cave arches and coral heads. This is done
   * once per world build (candidate count is small), not per frame.
   */
  private computeOverviewView(layout: WorldLayout, floorCenter: number, topY: number, shallow: boolean): void {
    const { width, length, depth } = layout.params;
    const midY = (floorCenter + topY) * 0.5;
    const target = shallow ? new THREE.Vector3(0, midY - 3.2, 0) : new THREE.Vector3(0, midY - 2.4, 0);
    const camY = shallow ? Math.max(-4.4, Math.min(-1.9, midY + depth * 0.37)) : midY + Math.min(32, 15 + depth * 0.06);
    const rx = width * 0.43;
    const rz = length * 0.58;
    const candidates = 20;
    let bestScore = Infinity;
    let bestPos: THREE.Vector3 | null = null;
    const dir = new THREE.Vector3();
    const rel = new THREE.Vector3();
    for (let i = 0; i < candidates; i++) {
      const a = (i / candidates) * Math.PI * 2 + 0.22;
      const pos = new THREE.Vector3(Math.cos(a) * rx, camY, Math.sin(a) * rz);
      let score = 0;
      dir.copy(target).sub(pos);
      const len = dir.length();
      dir.divideScalar(len || 1);
      for (const obs of layout.obstacles) {
        // Avoid starting inside or right beside a solid obstacle.
        const camDist = pos.distanceTo(new THREE.Vector3(obs.x, obs.y, obs.z));
        if (camDist < obs.radius * 2.4 + 2.2) score += 14 * (1 - camDist / (obs.radius * 2.4 + 2.2));
        // Closest approach of the eye→reef ray to each obstacle, weighted
        // toward foreground blockers which occlude the largest solid angle.
        rel.set(obs.x - pos.x, obs.y - pos.y, obs.z - pos.z);
        const t = rel.dot(dir) / len;
        if (t > 0.03 && t < 0.95) {
          const cx = pos.x + dir.x * len * t;
          const cy = pos.y + dir.y * len * t;
          const cz = pos.z + dir.z * len * t;
          const d = Math.hypot(obs.x - cx, obs.y - cy, obs.z - cz);
          const clearance = obs.radius * 1.65 + 1.2;
          if (d < clearance) {
            const k = 1 - d / clearance;
            score += k * k * (1.1 - t * 0.55) * 7.5;
          }
        }
      }
      // Prefer the camera over open water near the corner axes, and a slightly
      // higher three-quarter angle over a flat horizon.
      score += Math.abs(Math.sin(a * 2)) * 0.16;
      if (score < bestScore) {
        bestScore = score;
        bestPos = pos;
      }
    }
    if (!bestPos) bestPos = new THREE.Vector3(Math.cos(0.72) * rx, camY, Math.sin(0.72) * rz);
    this.overviewPos.copy(bestPos);
    this.overviewTarget.copy(target);
  }

  private setCameraImmediate(pos: THREE.Vector3, target: THREE.Vector3): void {
    this.camera.position.copy(pos);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
    this.controls.update();
  }

  private startCameraMove(goal: { pos: THREE.Vector3; target: THREE.Vector3 }, instant = false): void {
    if (instant) {
      this.tween = null;
      this.controls.enabled = true;
      this.setCameraImmediate(goal.pos, goal.target);
      return;
    }
    this.tween = {
      fromPos: this.camera.position.clone(),
      toPos: goal.pos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: goal.target.clone(),
      start: performance.now(),
      duration: 1000,
    };
    this.controls.enabled = false;
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.placementMode) return;
    // Throttled hover cursor feedback.
    if (e.buttons !== 0) return;
    const now = performance.now();
    if (now - this.lastHoverCheck < 80) return;
    this.lastHoverCheck = now;
    const hit = this.pickOrganism(e.clientX, e.clientY);
    this.renderer.domElement.classList.toggle('hover-organism', hit !== null);
  };

  private lastHoverCheck = 0;

  private onPointerLeave = (): void => {
    this.renderer.domElement.classList.remove('hover-organism');
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0 || !this.pointerDownPos) return;
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    this.pointerDownPos = null;
    if (moved > 5) return;
    if (this.placementMode) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
      if (this.terrainMesh) {
        const hits = ray.intersectObject(this.terrainMesh, false);
        if (hits.length > 0 && hits[0].point) {
          const p = hits[0].point;
          this.callbacks.onPlaceFood([p.x, p.y + 2.2, p.z]);
        }
      }
      return;
    }
    const id = this.pickOrganism(e.clientX, e.clientY);
    if (id !== null) this.callbacks.onSelect(id);
  };

  private pickOrganism(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    const ray = new THREE.Raycaster();
    ray.params.Points = { threshold: 1 };
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = ray.intersectObjects(this.organismRoot.children, true);
    for (const hit of hits) {
      const id = hit.object.userData?.organismId;
      if (typeof id === 'number' && this.visuals.has(id)) return id;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Frame loop
  // -------------------------------------------------------------------------

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;
    const time = this.snapshot?.time ?? this.elapsed;

    // Camera tween or follow.
    if (this.tween) {
      const t = Math.min(1, (performance.now() - this.tween.start) / this.tween.duration);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.tween.fromPos, this.tween.toPos, e);
      this.controls.target.lerpVectors(this.tween.fromTarget, this.tween.toTarget, e);
      this.camera.lookAt(this.controls.target);
      if (t >= 1) {
        this.tween = null;
        this.controls.enabled = true;
      }
    } else if (this.follow && this.selectedPos) {
      const dx = this.selectedPos.x - this.lastFollowPos.x;
      const dy = this.selectedPos.y - this.lastFollowPos.y;
      const dz = this.selectedPos.z - this.lastFollowPos.z;
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
      this.controls.target.x += dx;
      this.controls.target.y += dy;
      this.controls.target.z += dz;
      this.lastFollowPos.copy(this.selectedPos);
      this.controls.update();
    } else {
      this.controls.update();
    }

    // Animation uniforms.
    this.dome.position.copy(this.camera.position);
    const t = this.elapsed;
    if (this.causticsUniforms) this.causticsUniforms.uTime.value = t;
    if (this.floraUniforms) this.floraUniforms.uTime.value = t;
    if (this.surfaceUniforms) this.surfaceUniforms.uTime.value = t;
    if (this.particleUniforms) this.particleUniforms.uTime.value = t;
    for (const s of this.shaftMaterials) s.mat.uniforms.uTime.value = t;

    // Selection ring pulse.
    if (this.ring.visible) {
      const mat = this.ring.material as THREE.MeshBasicMaterial;
      const base = this.selectedPos ? 1 : 0;
      mat.opacity = 0.6 + 0.2 * Math.sin(t * 2.4) + base;
    }

    this.renderer.render(this.scene, this.camera);

    // FPS and HUD updates (throttled).
    this.frames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.fps = this.frames / this.fpsAccum;
      this.frames = 0;
      this.fpsAccum = 0;
    }
    const now = performance.now();
    if (now - this.lastHudTime > 120) {
      this.lastHudTime = now;
      const camDepth = Math.max(0, -this.camera.position.y);
      const tgtDepth = Math.max(0, -this.controls.target.y);
      this.callbacks.onHud({
        cameraDepth: camDepth,
        targetX: this.controls.target.x,
        targetY: this.controls.target.y,
        targetZ: this.controls.target.z,
        targetDepth: tgtDepth,
        zoneName: depthZone(camDepth).name,
        fps: this.fps,
        follow: this.follow,
      });
    }
    void time;
  };
}

function clampNumber(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
