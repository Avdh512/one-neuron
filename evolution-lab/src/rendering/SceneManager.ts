import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { clamp } from '../ai/constants';
import { terrainHeight, PLAY_RADIUS } from '../core/terrain';
import type { AltitudeChampion, OrganismSnapshot, ReplayFrame, Snapshot } from '../core/types';
import { deriveMorphologyFromParts } from '../organisms/Morphology';
import { WorldRenderer } from './WorldRenderer';
import { AppleRenderer } from './AppleRenderer';
import {
  OrganismModel,
  buildOrganismModel,
  applyPoseToModel,
} from './organismModel';
import { speciesColorCss } from './colors';

export type CameraMode = 'orbit' | 'follow' | 'free';

export interface PickResult {
  kind: 'apple' | 'organism' | 'ground' | 'none';
  id?: string;
  point?: THREE.Vector3;
}

interface OrganismView {
  id: string;
  model: OrganismModel;
  snap: OrganismSnapshot;
  targetPos: THREE.Vector3;
  shadow: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  spawnTime: number;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(4,10,6,0.88)');
  g.addColorStop(0.55, 'rgba(4,10,6,0.42)');
  g.addColorStop(1, 'rgba(4,10,6,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Three.js presentation layer: sky, terrain, actors, camera modes, picking and
 * labels. It only consumes immutable snapshots; it never advances simulation.
 */
export class SceneManager {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly world: WorldRenderer;
  readonly apples: AppleRenderer;
  cameraMode: CameraMode = 'orbit';
  lowPerf = false;
  showLabels = true;
  debugEnabled = false;
  onCameraModeChange: ((mode: CameraMode) => void) | null = null;

  private container: HTMLElement;
  private labelLayer: HTMLElement;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private actors = new THREE.Group();
  private views = new Map<string, OrganismView>();
  private shadowTexture: THREE.CanvasTexture;
  private shadowGeo: THREE.CircleGeometry;
  private selectionRing: THREE.Mesh;
  private selectionMat: THREE.MeshBasicMaterial;
  private gridHelper: THREE.GridHelper;
  private debugGroup = new THREE.Group();
  private debugVel: THREE.ArrowHelper;
  private debugLift: THREE.ArrowHelper;
  private debugHeading: THREE.ArrowHelper;
  private debugRadiusRing: THREE.Mesh;
  private debugLine: THREE.Line;
  private debugLineGeo: THREE.BufferGeometry;
  private snapshot: Snapshot | null = null;
  private lastSeed = -1;
  private lastRunId = -1;
  private lastHour = -999;
  private lastWorldKey = '';
  private width = 0;
  private height = 0;
  private wallTime = 0;

  // Camera state.
  private lastOrbitTarget = new THREE.Vector3(0, 2.2, 0);
  private focusTarget: THREE.Vector3 | null = null;
  private followSmooth = new THREE.Vector3(0, 2.2, 0);
  /** When true, the follow camera eases to a close overhead vantage on its target. */
  private followAttach = false;
  // Altitude champion replay state.
  private replayActive = false;
  private replayModel: OrganismModel | null = null;
  private replayFrames: ReplayFrame[] = [];
  private replayTrail: THREE.Line | null = null;
  private replayTrailPositions: Float32Array | null = null;
  private replayRing: THREE.Mesh | null = null;
  private replayDrop: THREE.Line | null = null;
  private replayFocus = new THREE.Vector3();
  private replayFollowDist = 3;
  private replaySaved: {
    mode: CameraMode;
    followAttach: boolean;
    camPos: THREE.Vector3;
    camQuat: THREE.Quaternion;
    target: THREE.Vector3;
    followSmooth: THREE.Vector3;
    focusTarget: THREE.Vector3 | null;
    enabled: boolean;
  } | null = null;
  private freeYaw = 0;
  private freePitch = 0;
  private keys = new Set<string>();
  private looking = false;
  private lastPointer = { x: 0, y: 0 };

  // Labels.
  private appleLabels = new Map<string, HTMLDivElement>();
  private organismLabel: HTMLDivElement;

  constructor(container: HTMLElement, labelLayer: HTMLElement) {
    this.container = container;
    this.labelLayer = labelLayer;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'world-canvas';
    this.canvas.setAttribute('aria-label', 'Evolution Lab 3D world');
    container.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.08, 900);
    this.camera.position.set(10.8, 5.3, 15.0);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, 3.0, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.8;
    this.controls.minDistance = 1.1;
    this.controls.maxDistance = 135;
    this.controls.maxPolarAngle = Math.PI * 0.497;
    this.controls.screenSpacePanning = false;
    this.controls.update();

    this.world = new WorldRenderer(this.scene);
    this.apples = new AppleRenderer(this.scene);
    this.scene.add(this.actors);

    this.shadowTexture = makeShadowTexture();
    this.shadowGeo = new THREE.CircleGeometry(1, 22);
    this.shadowGeo.rotateX(-Math.PI / 2);

    this.selectionMat = new THREE.MeshBasicMaterial({
      color: 0xa6edc0,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 56), this.selectionMat);
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 3;
    this.scene.add(this.selectionRing);

    // Metric ground grid (1 division = 1 metre, covering the 68 m play arena).
    this.gridHelper = new THREE.GridHelper(68, 68, 0x9ed4b3, 0x5b7e6a);
    const gridMat = this.gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.2;
    gridMat.depthWrite = false;
    this.gridHelper.position.y = 0.08;
    this.gridHelper.visible = false;
    this.gridHelper.renderOrder = 2;
    this.scene.add(this.gridHelper);

    // Physics debug helpers.
    this.debugVel = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 1, 0x72d0d0, 0.16, 0.08);
    this.debugLift = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, 0x9be8a5, 0.16, 0.08);
    this.debugHeading = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 1, 0xe6d28a, 0.14, 0.07);
    this.debugRadiusRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 40),
      new THREE.MeshBasicMaterial({ color: 0xe6b56d, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.debugRadiusRing.rotation.x = -Math.PI / 2;
    this.debugRadiusRing.visible = false;
    this.debugLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.debugLine = new THREE.Line(this.debugLineGeo, new THREE.LineBasicMaterial({ color: 0xe6c281, transparent: true, opacity: 0.55 }));
    this.debugLine.frustumCulled = false;
    this.debugGroup.add(this.debugVel, this.debugLift, this.debugHeading, this.debugRadiusRing, this.debugLine);
    this.debugGroup.visible = false;
    this.scene.add(this.debugGroup);

    this.organismLabel = document.createElement('div');
    this.organismLabel.className = 'world-label org-label';
    this.organismLabel.style.display = 'none';
    labelLayer.appendChild(this.organismLabel);

    // Resize handling via ResizeObserver; render() also checks defensively.
    const ro = new ResizeObserver(() => {
      this.resize();
    });
    ro.observe(container);

    // Free-camera controls and user camera interaction (detaches the auto-attached offset).
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.cameraMode === 'follow') this.followAttach = false;
      this.onCanvasPointerDown(e);
    });
    this.canvas.addEventListener('wheel', () => {
      if (this.cameraMode === 'follow') this.followAttach = false;
    }, { passive: true });
    this.controls.addEventListener('start', () => {
      if (this.cameraMode === 'follow') this.followAttach = false;
    });
    window.addEventListener('pointermove', (e) => this.onWindowPointerMove(e));
    window.addEventListener('pointerup', () => this.onWindowPointerUp());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    this.applyQuality();
  }

  private get domElement(): HTMLElement {
    return this.canvas;
  }

  // ---------------------------------------------------------------------------
  // Quality & sizing
  // ---------------------------------------------------------------------------

  private applyQuality(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowPerf ? 1 : 1.7));
    this.renderer.shadowMap.enabled = !this.lowPerf;
    this.world.updateEnvironment(this.world.currentHour);
    if (this.lowPerf) {
      this.composer = null;
      this.bloomPass = null;
    } else {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.62, 0.82);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }
    this.resize();
  }

  setLowPerformance(low: boolean): void {
    if (this.lowPerf === low) return;
    this.lowPerf = low;
    this.applyQuality();
  }

  setShowLabels(show: boolean): void {
    this.showLabels = show;
    this.labelLayer.style.display = show ? '' : 'none';
  }

  setDebug(enabled: boolean): void {
    this.debugEnabled = enabled;
    if (!enabled) this.debugGroup.visible = false;
  }

  setGrid(show: boolean): void {
    this.gridHelper.visible = show;
  }

  resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 2 || h < 2) return;
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(w, h);
      this.bloomPass?.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------------------
  // Camera modes
  // ---------------------------------------------------------------------------

  setCameraMode(mode: CameraMode): void {
    if (mode === this.cameraMode) return;
    const prev = this.cameraMode;
    this.cameraMode = mode;
    if (mode !== 'follow') this.followAttach = false;
    if (mode === 'free') {
      const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.freeYaw = euler.y;
      this.freePitch = euler.x;
      this.controls.enabled = false;
      this.applyFreeCameraRotation();
    } else {
      this.controls.enabled = true;
      if (prev === 'free') {
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        this.controls.target.copy(this.camera.position).addScaledVector(dir, 7);
      }
      if (mode === 'follow') {
        const org = this.getSelectedView();
        if (org) this.followSmooth.copy(org.model.root.position);
        // Entering Follow mode attaches the camera to the current selection.
        this.followAttach = true;
        this.controls.update();
      } else {
        this.controls.update();
      }
    }
    this.focusTarget = null;
    this.onCameraModeChange?.(mode);
  }

  private applyFreeCameraRotation(): void {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.freePitch, this.freeYaw, 0);
  }

  private onCanvasPointerDown(e: PointerEvent): void {
    if (this.cameraMode !== 'free' || e.button !== 0) return;
    this.looking = true;
    this.lastPointer = { x: e.clientX, y: e.clientY };
  }

  private onWindowPointerMove(e: PointerEvent): void {
    if (!this.looking || this.cameraMode !== 'free') return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer = { x: e.clientX, y: e.clientY };
    this.freeYaw -= dx * 0.0024;
    this.freePitch = clamp(this.freePitch - dy * 0.0021, -1.35, 1.2);
    this.applyFreeCameraRotation();
  }

  private onWindowPointerUp(): void {
    this.looking = false;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.cameraMode !== 'free') return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
      this.keys.add(e.code);
      e.preventDefault();
    }
  }

  /** Smoothly pan/focus the orbit or follow camera on a world point. */
  focusPoint(point: THREE.Vector3, follow = false): void {
    if (this.cameraMode === 'free') this.setCameraMode(follow ? 'follow' : 'orbit');
    if (follow) {
      this.setCameraMode('follow');
      if (this.cameraMode === 'follow') this.followSmooth.copy(point);
      return;
    }
    if (this.cameraMode === 'follow') this.cameraMode = 'orbit';
    this.focusTarget = point.clone();
  }

  /** Restore the default orbit framing over the meadow. */
  resetCamera(): void {
    if (this.cameraMode === 'free') {
      this.cameraMode = 'orbit';
      this.controls.enabled = true;
    }
    if (this.cameraMode === 'follow') this.cameraMode = 'orbit';
    this.controls.target.set(0, 3.0, 0);
    this.camera.position.set(10.8, 5.3, 15.0);
    this.focusTarget = null;
    this.followAttach = false;
    this.followSmooth.set(0, 3.0, 0);
    this.controls.update();
    this.onCameraModeChange?.(this.cameraMode);
  }

  /**
   * Point the camera at an organism. With follow=true the camera attaches to it:
   * it tracks and eases to a close overhead vantage sized to the creature. Any
   * manual drag/wheel detaches the offset easing while still tracking the target.
   */
  focusOnOrganism(id: string, follow: boolean): void {
    if (follow) {
      const wasFollow = this.cameraMode === 'follow';
      this.setCameraMode('follow');
      if (wasFollow) {
        this.followAttach = true;
        this.controls.enabled = true;
      }
      const v = this.views.get(id);
      if (v) this.followSmooth.copy(v.model.root.position);
    } else {
      if (this.cameraMode === 'follow' || this.cameraMode === 'free') this.setCameraMode('orbit');
      const v = this.views.get(id);
      if (v) this.focusPoint(v.model.root.position.clone());
    }
  }

  /** Suggested close, top-down-ish follow distance for the given organism. */
  private followDistanceFor(v: OrganismView): number {
    const d = v.model.derived;
    const span = d.appendageCount > 0 ? 2 * d.maxWingSpan + d.width : d.width;
    const size = Math.max(d.length, span, d.height * 1.4) * v.snap.growth;
    return clamp(size * 5.2 + 1.75, 2.5, 11);
  }

  // ---------------------------------------------------------------------------
  // Altitude champion replay (ghost actor + trajectory + attached camera)
  // ---------------------------------------------------------------------------

  isReplayActive(): boolean {
    return this.replayActive;
  }

  /** Enter replay: freeze-frame ghost built from the champion's frozen genome. */
  enterReplay(champion: AltitudeChampion): void {
    if (!champion.replay || champion.replay.length === 0) return;
    // Clean any previous replay visuals without restoring the camera twice.
    this.disposeReplayVisuals();
    this.replaySaved = {
      mode: this.cameraMode,
      followAttach: this.followAttach,
      camPos: this.camera.position.clone(),
      camQuat: this.camera.quaternion.clone(),
      target: this.controls.target.clone(),
      followSmooth: this.followSmooth.clone(),
      focusTarget: this.focusTarget ? this.focusTarget.clone() : null,
      enabled: this.controls.enabled,
    };
    const adultDerived = deriveMorphologyFromParts(champion.genome.morph);
    const model = buildOrganismModel(champion.genome.morph, adultDerived, { castShadow: false });
    this.actors.add(model.root);
    this.replayModel = model;
    this.replayFrames = champion.replay.map((f) => ({ ...f }));
    const maxPts = this.replayFrames.length + 2;
    this.replayTrailPositions = new Float32Array(maxPts * 3);
    const trailGeo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.replayTrailPositions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    trailGeo.setAttribute('position', attr);
    trailGeo.setDrawRange(0, 0);
    this.replayTrail = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: 0x94e7ff, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.replayTrail.frustumCulled = false;
    this.replayTrail.renderOrder = 4;
    this.scene.add(this.replayTrail);
    this.replayRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.0, 52),
      new THREE.MeshBasicMaterial({ color: 0x94e7ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.replayRing.rotation.x = -Math.PI / 2;
    this.replayRing.renderOrder = 4;
    this.scene.add(this.replayRing);
    const dropGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.replayDrop = new THREE.Line(
      dropGeo,
      new THREE.LineBasicMaterial({ color: 0x94e7ff, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.replayDrop.frustumCulled = false;
    this.scene.add(this.replayDrop);
    this.replayActive = true;
    // Force attached follow mode without losing the saved camera mode.
    if (this.cameraMode !== 'follow') this.setCameraMode('follow');
    this.followAttach = true;
    this.controls.enabled = true;
    this.selectionRing.visible = false;
    this.updateReplay(this.replayFrames[0].t);
  }

  /** Set replay time (relative seconds); interpolates ghost, trail and follow target. */
  updateReplay(time: number): { t: number; altitudeAGL: number; energy: number; growth: number; activity: string; onGround: boolean } | null {
    const frames = this.replayFrames;
    const model = this.replayModel;
    if (!this.replayActive || !model || frames.length === 0) return null;
    const t = clamp(time, frames[0].t, frames[frames.length - 1].t);
    let i = 0;
    while (i < frames.length - 2 && frames[i + 1].t <= t) i++;
    const a = frames[i];
    const b = frames[Math.min(frames.length - 1, i + 1)];
    const span = b.t - a.t;
    const u = span > 1e-6 ? clamp((t - a.t) / span, 0, 1) : 0;
    const yawA = a.yaw;
    let yawB = b.yaw;
    while (yawB - yawA > Math.PI) yawB -= Math.PI * 2;
    while (yawB - yawA < -Math.PI) yawB += Math.PI * 2;
    const sample = {
      t,
      x: a.x + (b.x - a.x) * u,
      y: a.y + (b.y - a.y) * u,
      z: a.z + (b.z - a.z) * u,
      yaw: yawA + (yawB - yawA) * u,
      pitch: a.pitch + (b.pitch - a.pitch) * u,
      roll: a.roll + (b.roll - a.roll) * u,
      growth: a.growth + (b.growth - a.growth) * u,
      energy: a.energy + (b.energy - a.energy) * u,
      altitudeAGL: a.altitudeAGL + (b.altitudeAGL - a.altitudeAGL) * u,
      flapDrive: a.flapDrive + (b.flapDrive - a.flapDrive) * u,
      flapPhase: a.flapPhase + (b.flapPhase - a.flapPhase) * u,
      sweep: a.sweep + (b.sweep - a.sweep) * u,
      wingAngleCmd: a.wingAngleCmd + (b.wingAngleCmd - a.wingAngleCmd) * u,
      activity: u < 0.5 ? a.activity : b.activity,
      onGround: u < 0.5 ? a.onGround : b.onGround,
    };
    model.root.position.set(sample.x, sample.y, sample.z);
    model.root.scale.setScalar(clamp(sample.growth, 0.35, 1.25));
    applyPoseToModel(model, sample);
    // Trail up to the playhead.
    if (this.replayTrail && this.replayTrailPositions) {
      const pos = this.replayTrailPositions;
      let count = 0;
      for (let k = 0; k <= i; k++) {
        pos[count * 3] = frames[k].x;
        pos[count * 3 + 1] = frames[k].y + 0.01;
        pos[count * 3 + 2] = frames[k].z;
        count++;
      }
      if (u > 0.001 && i < frames.length - 1) {
        pos[count * 3] = sample.x;
        pos[count * 3 + 1] = sample.y + 0.01;
        pos[count * 3 + 2] = sample.z;
        count++;
      }
      const attr = this.replayTrail.geometry.attributes.position as THREE.BufferAttribute;
      attr.needsUpdate = true;
      this.replayTrail.geometry.setDrawRange(0, Math.max(2, count));
      this.replayTrail.geometry.computeBoundingSphere();
    }
    const gy = terrainHeight(sample.x, sample.z, this.seedForReplay);
    const d = model.derived;
    if (this.replayRing) {
      this.replayRing.position.set(sample.x, gy + 0.065, sample.z);
      this.replayRing.scale.setScalar(Math.max(0.3, Math.max(d.length, d.width) * clamp(sample.growth, 0.35, 1.25) * 2.0));
    }
    if (this.replayDrop) {
      const posAttr = this.replayDrop.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.setXYZ(0, sample.x, sample.y - 0.02, sample.z);
      posAttr.setXYZ(1, sample.x, gy + 0.06, sample.z);
      posAttr.needsUpdate = true;
    }
    const spanW = d.appendageCount > 0 ? 2 * d.maxWingSpan + d.width : d.width;
    const size = Math.max(d.length, spanW, d.height * 1.4) * clamp(sample.growth, 0.35, 1.25);
    this.replayFollowDist = clamp(size * 5.2 + 1.75, 2.5, 11);
    this.replayFocus.set(sample.x, sample.y + Math.max(0.03, d.height * clamp(sample.growth, 0.35, 1.25) * 0.12), sample.z);
    return { t: sample.t, altitudeAGL: sample.altitudeAGL, energy: sample.energy, growth: sample.growth, activity: sample.activity, onGround: sample.onGround };
  }

  private seedForReplay = 1;

  setReplaySeed(seed: number): void {
    this.seedForReplay = seed;
  }

  private disposeReplayVisuals(): void {
    if (this.replayModel) {
      this.actors.remove(this.replayModel.root);
      this.replayModel.dispose();
      this.replayModel = null;
    }
    for (const [line, geoOwner] of [
      [this.replayTrail, true] as const,
      [this.replayDrop, true] as const,
    ]) {
      if (line) {
        this.scene.remove(line);
        if (geoOwner) line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      }
    }
    this.replayTrail = null;
    this.replayDrop = null;
    this.replayTrailPositions = null;
    if (this.replayRing) {
      this.scene.remove(this.replayRing);
      this.replayRing.geometry.dispose();
      (this.replayRing.material as THREE.Material).dispose();
      this.replayRing = null;
    }
    this.replayFrames = [];
  }

  /** Leave replay and restore the camera mode/view that was active before it. */
  exitReplay(): void {
    if (!this.replayActive) return;
    this.replayActive = false;
    this.disposeReplayVisuals();
    const saved = this.replaySaved;
    this.replaySaved = null;
    if (saved) {
      this.cameraMode = saved.mode;
      this.followAttach = saved.followAttach;
      this.camera.position.copy(saved.camPos);
      this.camera.quaternion.copy(saved.camQuat);
      if (saved.mode === 'free') this.camera.rotation.copy(new THREE.Euler().setFromQuaternion(saved.camQuat, 'YXZ'));
      this.controls.target.copy(saved.target);
      this.followSmooth.copy(saved.followSmooth);
      this.focusTarget = saved.focusTarget ? saved.focusTarget.clone() : null;
      this.controls.enabled = saved.enabled;
      this.controls.update();
      this.onCameraModeChange?.(this.cameraMode);
    }
  }

  private getSelectedView(): OrganismView | null {
    const id = this.snapshot?.selectedOrganismId;
    if (!id) return null;
    return this.views.get(id) ?? null;
  }

  private updateCamera(dt: number, snapshot: Snapshot, wall: number): void {
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 7);
    if (this.cameraMode === 'free') {
      const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 15 : 5.5) * dt;
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      if (this.keys.has('KeyW')) this.camera.position.addScaledVector(forward, speed);
      if (this.keys.has('KeyS')) this.camera.position.addScaledVector(forward, -speed);
      if (this.keys.has('KeyD')) this.camera.position.addScaledVector(right, speed);
      if (this.keys.has('KeyA')) this.camera.position.addScaledVector(right, -speed);
      if (this.keys.has('KeyE')) this.camera.position.y += speed;
      if (this.keys.has('KeyQ')) this.camera.position.y -= speed;
      const r = Math.hypot(this.camera.position.x, this.camera.position.z);
      if (r > 95) {
        this.camera.position.x *= 95 / r;
        this.camera.position.z *= 95 / r;
      }
      const ground = terrainHeight(this.camera.position.x, this.camera.position.z, snapshot.seed);
      this.camera.position.y = clamp(this.camera.position.y, ground + 0.6, 180);
      this.applyFreeCameraRotation();
      return;
    }

    if (this.cameraMode === 'follow') {
      let desired: THREE.Vector3 | null = null;
      let dist = 3;
      if (this.replayActive && this.replayModel) {
        desired = this.replayFocus.clone();
        dist = this.replayFollowDist;
      } else {
        const org = this.getSelectedView();
        if (org) {
          desired = org.model.root.position.clone();
          const visualHeight = org.model.derived.height * org.snap.growth;
          desired.y += Math.max(0.02, visualHeight * 0.12);
          dist = this.followDistanceFor(org);
        }
      }
      if (desired) {
        const targetK = 1 - Math.exp(-Math.min(dt, 0.1) * (this.followAttach ? 11 : 7));
        this.followSmooth.lerp(desired, targetK);
        // Move the orbit target and carry the camera by the same delta.
        const shift = this.followSmooth.clone().sub(this.controls.target);
        this.controls.target.add(shift);
        this.camera.position.add(shift);
        if (this.followAttach) {
          const desiredOffset = new THREE.Vector3(0, dist * 0.82, dist * 0.57);
          const offset = this.camera.position.clone().sub(this.controls.target);
          offset.lerp(desiredOffset, 1 - Math.exp(-Math.min(dt, 0.1) * 4.2));
          this.camera.position.copy(this.controls.target).add(offset);
        }
      }
    } else if (this.focusTarget) {
      const delta = this.focusTarget.clone().sub(this.controls.target);
      const step = delta.clone().multiplyScalar(k * 1.4);
      this.controls.target.add(step);
      this.camera.position.add(step);
      if (delta.length() < 0.05) this.focusTarget = null;
    }
    this.controls.update();
  }

  // ---------------------------------------------------------------------------
  // Actors & world sync
  // ---------------------------------------------------------------------------

  private ensureWorld(snapshot: Snapshot): void {
    if (this.lastSeed !== snapshot.seed || this.world.low !== this.lowPerf) {
      this.world.build(snapshot.seed, this.lowPerf);
      this.lastSeed = snapshot.seed;
      this.lastHour = -999;
      this.lastWorldKey = '';
    }
    if (snapshot.config.timeOfDay !== this.lastHour) {
      this.lastHour = snapshot.config.timeOfDay;
      this.world.updateEnvironment(this.lastHour);
    }
  }

  private createView(snap: OrganismSnapshot, wall: number): OrganismView {
    const derived = deriveMorphologyFromParts(snap.morph);
    const model = buildOrganismModel(snap.morph, derived, { castShadow: false });
    model.root.position.set(snap.pos.x, snap.pos.y, snap.pos.z);
    applyPoseToModel(model, snap);
    this.actors.add(model.root);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      color: 0x08110a,
    });
    const shadow = new THREE.Mesh(this.shadowGeo, shadowMat);
    shadow.renderOrder = 1;
    this.scene.add(shadow);
    return {
      id: snap.id,
      model,
      snap,
      targetPos: new THREE.Vector3(snap.pos.x, snap.pos.y, snap.pos.z),
      shadow,
      shadowMat,
      spawnTime: wall,
    };
  }

  private removeView(v: OrganismView): void {
    this.actors.remove(v.model.root);
    v.model.dispose();
    this.scene.remove(v.shadow);
    v.shadowMat.dispose();
  }

  private syncActors(snapshot: Snapshot, wall: number): void {
    const seen = new Set<string>();
    for (const snap of snapshot.organisms) {
      seen.add(snap.id);
      let v = this.views.get(snap.id);
      if (!v) {
        v = this.createView(snap, wall);
        this.views.set(snap.id, v);
      }
      v.snap = snap;
      v.targetPos.set(snap.pos.x, snap.pos.y, snap.pos.z);
    }
    for (const [id, v] of Array.from(this.views.entries())) {
      if (seen.has(id)) continue;
      this.removeView(v);
      this.views.delete(id);
    }
  }

  private updateActors(dt: number, snapshot: Snapshot, wall: number, time: number): void {
    const k = 1 - Math.exp(-Math.min(dt, 0.12) * 20);
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
    const selectedId = snapshot.selectedOrganismId;
    let selectedView: OrganismView | null = null;
    for (const v of this.views.values()) {
      const s = v.snap;
      const age = wall - v.spawnTime;
      const pop = age < 0.35 ? 0.55 + 0.45 * Math.min(1, age / 0.35) : 1;
      const growth = clamp(s.growth, 0.4, 1.25);
      v.model.root.position.lerp(v.targetPos, k);
      v.model.root.scale.setScalar(pop * growth);
      applyPoseToModel(v.model, s);
      // Ground blob shadow.
      const gy = terrainHeight(v.model.root.position.x, v.model.root.position.z, snapshot.seed);
      const alt = Math.max(0, v.model.root.position.y - gy);
      v.shadow.position.set(v.model.root.position.x, gy + 0.045, v.model.root.position.z);
      const baseR = Math.max(v.model.derived.length, v.model.derived.width) * growth * 0.95;
      const sr = baseR * (1 + Math.min(2.2, alt * 0.06));
      v.shadow.scale.set(sr * 2.2, 1, sr * 2.2);
      v.shadowMat.opacity = clamp(0.34 / (1 + alt * 0.28), 0.04, 0.34) * pop;
      if (v.id === selectedId) selectedView = v;
    }

    if (selectedView && !this.replayActive) {
      const d = selectedView.model.derived;
      const p = selectedView.model.root.position;
      const gy = terrainHeight(p.x, p.z, snapshot.seed);
      const alt = Math.max(0, p.y - gy);
      const r = Math.max(d.length, d.width) * (2.25 + 0.18 * pulse) * clamp(selectedView.snap.growth, 0.4, 1.2) + Math.min(0.6, alt * 0.04);
      this.selectionRing.visible = true;
      this.selectionRing.position.set(p.x, gy + 0.075, p.z);
      this.selectionRing.scale.setScalar(Math.max(0.42, r));
      this.selectionMat.opacity = 0.72 + 0.2 * pulse;
      this.selectionMat.color.setHSL(0.37 + 0.02 * pulse, 0.52, 0.7, THREE.SRGBColorSpace);
    } else {
      this.selectionRing.visible = false;
    }
  }

  private updateDebug(snapshot: Snapshot): void {
    const details = snapshot.selectedDetails;
    const v = this.getSelectedView();
    if (!this.debugEnabled || !details || !v || !snapshot.selectedOrganismId) {
      this.debugGroup.visible = false;
      return;
    }
    this.debugGroup.visible = true;
    const pos = v.model.root.position;
    const s = v.snap;
    const d = details.derived;
    const vel = new THREE.Vector3(s.vel.x, s.vel.y, s.vel.z);
    const speed = vel.length();
    this.debugVel.position.copy(pos);
    if (speed > 0.02) {
      this.debugVel.setDirection(vel.clone().normalize());
      this.debugVel.setLength(clamp(speed * 0.35, 0.3, 2.6), 0.14, 0.07);
      this.debugVel.visible = true;
    } else {
      this.debugVel.visible = false;
    }
    const liftRatio = details.debug.weight > 0.001 ? details.debug.aeroUpForce / details.debug.weight : 0;
    this.debugLift.position.copy(pos);
    this.debugLift.setDirection(new THREE.Vector3(0, 1, 0));
    this.debugLift.setLength(clamp(0.35 + liftRatio * 0.75, 0.25, 2.4), 0.16, 0.08);
    (this.debugLift.line.material as THREE.LineBasicMaterial).color.set(liftRatio >= 1 ? 0x9be8a5 : liftRatio > 0.2 ? 0xe6c281 : 0xe08578);
    this.debugLift.visible = true;
    const fwd = new THREE.Vector3(Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(s.yaw) * Math.cos(s.pitch));
    this.debugHeading.position.copy(pos);
    this.debugHeading.setDirection(fwd);
    this.debugHeading.setLength(0.65, 0.14, 0.07);
    this.debugHeading.visible = true;
    const gy = terrainHeight(pos.x, pos.z, snapshot.seed);
    const bodyR = Math.max(d.length, d.width) * 0.5 * clamp(snapshot.organisms.find((x) => x.id === s.id)?.growth ?? s.growth, 0.4, 1.2);
    this.debugRadiusRing.position.set(pos.x, gy + 0.055, pos.z);
    this.debugRadiusRing.scale.setScalar(Math.max(0.2, bodyR * 1.08));
    this.debugRadiusRing.visible = true;
    // Line from the selected organism to the nearest available apple.
    let best: { x: number; y: number; z: number } | null = null;
    let bestD = Infinity;
    for (const a of snapshot.apples) {
      if (!a.available) continue;
      const dd = (a.x - s.pos.x) ** 2 + (a.y - s.pos.y) ** 2 + (a.z - s.pos.z) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = a;
      }
    }
    if (best) {
      const arr = this.debugLineGeo.attributes.position as THREE.BufferAttribute;
      arr.setXYZ(0, pos.x, pos.y, pos.z);
      arr.setXYZ(1, best.x, best.y, best.z);
      arr.needsUpdate = true;
      this.debugLine.visible = true;
    } else {
      this.debugLine.visible = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Labels
  // ---------------------------------------------------------------------------

  private project(v: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const p = v.clone().project(this.camera);
    const visible = p.z > -1 && p.z < 1 && p.x > -1.15 && p.x < 1.15 && p.y > -1.15 && p.y < 1.15;
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height, visible };
  }

  private syncLabels(snapshot: Snapshot): void {
    const seen = new Set<string>();
    for (const a of snapshot.apples) {
      seen.add(a.id);
      let el = this.appleLabels.get(a.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'world-label apple-label';
        this.labelLayer.appendChild(el);
        this.appleLabels.set(a.id, el);
      }
      const hText = a.heightAGL < 10 ? a.heightAGL.toFixed(1) : a.heightAGL.toFixed(0);
      const text = a.available ? `${hText} m` : `↻ ${Math.max(0, a.regenTimer).toFixed(1)}s`;
      if (el.textContent !== text) el.textContent = text;
      el.dataset.tier = String(a.tier);
      el.classList.toggle('unavailable', !a.available);
      el.classList.toggle('selected', snapshot.selectedAppleId === a.id);
      el.classList.toggle('high', a.tier >= 5);
    }
    for (const [id, el] of Array.from(this.appleLabels.entries())) {
      if (seen.has(id)) continue;
      el.remove();
      this.appleLabels.delete(id);
    }
  }

  private updateLabelPositions(snapshot: Snapshot): void {
    if (!this.showLabels) return;
    for (const a of snapshot.apples) {
      const el = this.appleLabels.get(a.id);
      if (!el) continue;
      const anchor = new THREE.Vector3(a.x, a.y + a.radius * 1.65 + 0.26 + (a.id === snapshot.selectedAppleId ? 0.15 : 0), a.z);
      const p = this.project(anchor);
      if (!p.visible) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
    const id = snapshot.selectedOrganismId;
    const v = id ? this.views.get(id) : null;
    if (v) {
      const s = v.snap;
      const sp = snapshot.species.find((x) => x.id === s.speciesId);
      const spShort = sp ? `SP-${String(sp.id).padStart(2, '0')}` : `SP-${s.speciesId}`;
      const text = `${s.name} · ${spShort} · ${s.altitude.toFixed(2)} m AGL`;
      if (this.organismLabel.textContent !== text) this.organismLabel.textContent = text;
      const yOff = Math.max(v.model.derived.height * s.growth * 0.82, 0.13) + 0.2;
      const p = this.project(new THREE.Vector3(v.model.root.position.x, v.model.root.position.y + yOff, v.model.root.position.z));
      if (p.visible) {
        this.organismLabel.style.display = '';
        this.organismLabel.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        this.organismLabel.style.setProperty('--sp-color', speciesColorCss(sp?.colorHue ?? 0.35));
      } else {
        this.organismLabel.style.display = 'none';
      }
    } else {
      this.organismLabel.style.display = 'none';
    }
  }

  // ---------------------------------------------------------------------------
  // Picking
  // ---------------------------------------------------------------------------

  pick(clientX: number, clientY: number): PickResult {
    const snapshot = this.snapshot;
    if (!snapshot || this.width === 0) return { kind: 'none' };
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const dpr = 1;
    void dpr;
    let best: { kind: 'apple' | 'organism'; id: string; score: number } | null = null;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const pxPerMeter = (z: number) => this.height / (2 * Math.max(0.1, z) * tanHalf);

    for (const a of snapshot.apples) {
      const pr = this.project(new THREE.Vector3(a.x, a.y, a.z));
      if (!pr.visible) continue;
      const dist = this.camera.position.distanceTo(new THREE.Vector3(a.x, a.y, a.z));
      const rPx = clamp(a.radius * pxPerMeter(dist) * (a.available ? 2.2 : 1.4) + 12, 17, 72);
      const d = Math.hypot(pr.x - px, pr.y - py);
      if (d <= rPx) {
        const score = (d / rPx) * 0.8;
        if (!best || score < best.score) best = { kind: 'apple', id: a.id, score };
      }
    }
    for (const s of snapshot.organisms) {
      const v = this.views.get(s.id);
      const anchor = v ? v.model.root.position : new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z);
      const pr = this.project(anchor);
      if (!pr.visible) continue;
      const dist = this.camera.position.distanceTo(anchor);
      const bodyR = Math.max(s.morph.length, s.morph.width) * 0.5;
      const rPx = clamp(bodyR * pxPerMeter(dist) * 1.6 + 12, 15, 90);
      const d = Math.hypot(pr.x - px, pr.y - py);
      if (d <= rPx) {
        const score = (d / rPx) * 0.9;
        if (!best || score < best.score) best = { kind: 'organism', id: s.id, score };
      }
    }
    if (best) return { kind: best.kind, id: best.id };

    const gp = this.pickGround(clientX, clientY);
    if (gp) return { kind: 'ground', point: gp };
    return { kind: 'none' };
  }

  pickGround(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = this.world.pickTerrain(ray);
    if (hit) return hit.point.clone();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, p) && p.length() < 500) return p;
    return null;
  }

  // ---------------------------------------------------------------------------
  // Frame
  // ---------------------------------------------------------------------------

  render(snapshot: Snapshot, dt: number, wallTime: number): void {
    this.snapshot = snapshot;
    this.resize();
    if (this.width === 0 || this.height === 0) return;
    this.wallTime = wallTime;
    this.ensureWorld(snapshot);
    if (snapshot.runId !== this.lastRunId) {
      // A restarted or loaded experiment can legally reuse organism/apple IDs.
      // Drop every actor and food view so nothing stale carries over.
      this.lastRunId = snapshot.runId;
      for (const v of this.views.values()) this.removeView(v);
      this.views.clear();
      this.apples.clear();
      this.lastWorldKey = '';
      this.focusTarget = null;
      const org = snapshot.organisms.find((o) => o.id === snapshot.selectedOrganismId);
      this.followSmooth.set(org?.pos.x ?? 0, org?.pos.y ?? 3, org?.pos.z ?? 0);
    }
    const obstacleSig = snapshot.customObstacles
      .map((o) => `${o.id}:${o.kind}:${o.x.toFixed(2)}:${o.z.toFixed(2)}:${o.scale.toFixed(2)}`)
      .join('|');
    if (obstacleSig !== this.lastWorldKey) {
      this.lastWorldKey = obstacleSig;
      this.world.setCustomObstacles(snapshot.customObstacles);
    }
    this.apples.sync(snapshot.apples);
    this.apples.update(dt, wallTime, this.lowPerf);
    this.syncActors(snapshot, wallTime);
    this.syncLabels(snapshot);
    this.updateActors(dt, snapshot, wallTime, wallTime);
    this.updateCamera(dt, snapshot, wallTime);
    this.updateDebug(snapshot);
    this.world.update(dt);
    if (this.composer && !this.lowPerf) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.updateLabelPositions(snapshot);
  }

  getViewCount(): number {
    return this.views.size;
  }

  dispose(): void {
    this.controls.dispose();
    for (const v of this.views.values()) this.removeView(v);
    this.views.clear();
    this.apples.dispose();
    this.world.dispose();
    this.shadowTexture.dispose();
    this.shadowGeo.dispose();
    this.selectionMat.dispose();
    (this.selectionRing.geometry as THREE.BufferGeometry).dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

void PLAY_RADIUS;
