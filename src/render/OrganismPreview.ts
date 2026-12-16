import * as THREE from 'three';
import { OrganismVisual } from './organismMesh';
import type { Morphology, OrganismRenderState } from '../simulation/types';

/**
 * Close-up 3D organism viewer for the inspector. Drag to rotate, wheel to zoom.
 * The same procedural visual used in the ocean is shown here under studio-like
 * lighting so morphology can be examined from any direction.
 */
export class OrganismPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private pivot = new THREE.Group();
  private visual: OrganismVisual | null = null;
  private currentId: number | null = null;
  private currentColor = '';
  private baseDistance = 2.4;
  private distance = 2.4;
  private targetDistance = 2.4;
  private autoRotate = true;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private raf = 0;
  private clock = new THREE.Clock();
  private lastState: OrganismRenderState | null = null;
  private phase = 0;
  private resizeObserver: ResizeObserver;
  private canvas: HTMLCanvasElement;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'preview-canvas';
    this.canvas.setAttribute('aria-label', 'Interactive 3D close-up of the selected organism');
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x000000, 0);

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 60);
    this.scene.add(this.pivot);

    const hemi = new THREE.HemisphereLight('#c8e2da', '#0c1d22', 0.85);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#f7e7c8', 1.7);
    key.position.set(2.5, 3.2, 3.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#7fb7ae', 1.1);
    rim.position.set(-3, 1.2, -2.6);
    this.scene.add(rim);
    const fill = new THREE.PointLight('#e0b980', 1.3, 8, 2);
    fill.position.set(-1.6, -1.2, 2.2);
    this.scene.add(fill);

    // Subtle reference disc under the specimen.
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.728, 64),
      new THREE.MeshBasicMaterial({ color: '#dab980', transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.62;
    this.scene.add(disc);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('dblclick', this.resetView);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.clock.start();
    this.loop();
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(100, parent.clientWidth);
    const h = Math.max(100, parent.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.autoRotate = false;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.canvas.classList.add('dragging');
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.pivot.rotation.y += dx * 0.009;
    this.pivot.rotation.x = THREE.MathUtils.clamp(this.pivot.rotation.x + dy * 0.007, -0.9, 0.9);
  };

  private onPointerUp = (): void => {
    this.dragging = false;
    this.canvas.classList.remove('dragging');
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance * (1 + Math.sign(e.deltaY) * 0.09), 0.85, 5.6);
  };

  private resetView = (): void => {
    this.pivot.rotation.set(0, 0, 0);
    this.autoRotate = true;
    this.targetDistance = this.baseDistance;
  };

  setOrganism(id: number | null, morph: Morphology | null, color: string): void {
    if (id === null || !morph) {
      if (this.visual) {
        this.pivot.remove(this.visual.group);
        this.visual = null;
      }
      this.currentId = null;
      this.canvas.classList.add('empty');
      return;
    }
    this.canvas.classList.remove('empty');
    if (this.currentId === id && this.currentColor === color && this.visual) return;
    if (this.visual) this.pivot.remove(this.visual.group);
    this.currentId = id;
    this.currentColor = color;
    this.visual = new OrganismVisual(morph, color, 2, id);
    this.visual.group.userData.organismId = 999999; // never picked as an ocean organism
    this.pivot.add(this.visual.group);
    const L = morph.length;
    this.baseDistance = Math.max(1.25, 1.05 + L * (1.5 + morph.tailLength * 0.75));
    this.distance = this.baseDistance;
    this.targetDistance = this.baseDistance;
    this.pivot.rotation.set(0.05, 0.4, 0);
  }

  updateState(state: OrganismRenderState | null): void {
    this.lastState = state;
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.canvas.offsetParent === null) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.autoRotate) this.pivot.rotation.y += dt * 0.32;
    this.distance += (this.targetDistance - this.distance) * Math.min(1, dt * 8);
    this.camera.position.set(0, 0.18, this.distance);
    this.camera.lookAt(0, 0.02, 0);
    if (this.visual) {
      const s = this.lastState;
      this.phase += dt * (1.8 + (s?.stroke ?? 0.35) * 4.2 + (s?.burst ?? 0) * 4.5);
      const stroke = s ? Math.max(0.12, s.stroke) : 0.34;
      this.visual.updatePose({
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        roll: Math.sin(this.phase * 0.3) * 0.035,
        phase: this.phase,
        stroke,
        steer: s ? s.steer * 0.4 : Math.sin(this.phase * 0.2) * 0.15,
        trim: 0,
        heave: 0,
        burst: s?.burst ?? 0,
      });
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.dispose();
  }
}
