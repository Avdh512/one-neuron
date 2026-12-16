import * as THREE from 'three';
import { clamp } from '../ai/constants';
import type { OrganismSnapshot, SelectedDetails } from '../core/types';
import { buildOrganismModel, OrganismModel } from './organismModel';

/**
 * A small independent WebGL close-up view for the selected organism. It uses
 * the same procedural model builder as the world, on its own canvas, so the
 * inspector can orbit a specimen while the main camera stays in the world.
 */
export class InspectorView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private spin = new THREE.Group();
  private model: OrganismModel | null = null;
  private ring: THREE.Mesh;
  private currentKey = '';
  private baseScale = 1;
  private modelHeight = 0.2;
  private azimuth = 0;
  private elevation = 0.16;
  private distance = 3.1;
  private autoSpin = 0.3;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private visible = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
    this.camera.position.set(0, 0.55, 3.1);
    this.camera.lookAt(0, -0.02, 0);

    const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x26332b, 1.6);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff3df, 3.2);
    key.position.set(2.6, 3.4, 3.2);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fd8cf, 2.3);
    rim.position.set(-3.2, 1.2, -2.4);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight(0xf0c58f, 0.9);
    fill.position.set(-1.5, -1.2, 2.5);
    this.scene.add(fill);

    this.scene.add(this.spin);
    const ringGeo = new THREE.RingGeometry(0.98, 1.015, 72);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x8ed9ad, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.ring.position.y = -0.72;
    this.scene.add(this.ring);

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.autoSpin = 0;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.azimuth -= dx * 0.0085;
      this.elevation = clamp(this.elevation + dy * 0.006, -0.55, 0.9);
    });
    const endDrag = (e: PointerEvent) => {
      this.dragging = false;
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.distance = clamp(this.distance + e.deltaY * 0.0022, 1.7, 4.8);
      },
      { passive: false },
    );
    canvas.addEventListener('dblclick', () => {
      this.elevation = 0.16;
      this.distance = 3.1;
      this.azimuth = 0;
    });
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w < 2 || h < 2) return;
    const cw = this.renderer.domElement.width / this.renderer.getPixelRatio();
    const ch = this.renderer.domElement.height / this.renderer.getPixelRatio();
    if (Math.abs(cw - w) > 1 || Math.abs(ch - h) > 1) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  private rebuild(details: SelectedDetails): void {
    if (this.model) {
      this.spin.remove(this.model.root);
      this.model.dispose();
      this.model = null;
    }
    const adult = details.adultDerived;
    const model = buildOrganismModel(details.genome.morph, adult, { castShadow: false });
    const d = adult;
    const spanExtent = d.appendageCount > 0 ? 2 * (d.maxWingSpan + d.width * 0.5) : d.width;
    const extent = Math.max(d.length, spanExtent, d.height * 1.6, 0.34);
    this.baseScale = 1.52 / extent;
    this.modelHeight = d.height;
    // Model is built from the adult genetic plan; live growth scales it in update().
    model.root.scale.setScalar(this.baseScale);
    model.root.position.set(0, 0, 0);
    this.spin.add(model.root);
    this.model = model;
    const ringR = Math.max(0.5, extent * 0.62);
    this.ring.scale.setScalar(clamp(ringR, 0.55, 1.15));
    this.ring.position.y = -0.36;
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.renderer.clear();
  }

  update(details: SelectedDetails | null, snap: OrganismSnapshot | null, dt: number, visible: boolean): void {
    this.visible = visible;
    if (!details || !snap || !visible) {
      if (visible && !details) this.renderer.clear();
      return;
    }
    const key = `${details.organismId}|${details.genome.id}|${details.genome.neurons.length}|${details.genome.connections.length}|${details.genome.morph.appendages.length}`;
    if (key !== this.currentKey) {
      this.currentKey = key;
      this.rebuild(details);
    }
    if (!this.model) return;
    const growth = clamp(snap.growth, 0.4, 1.25);
    this.model.root.scale.setScalar(this.baseScale * growth);
    // Keep the grown body visually seated over the floor ring.
    const scaledHeight = this.modelHeight * this.baseScale * growth;
    this.model.root.position.y = -scaledHeight * 0.42 - 0.12;
    this.ring.position.y = -scaledHeight * 0.78 - 0.32;
    this.model.applyPose({
      yaw: 0,
      pitch: 0,
      roll: 0,
      flapDrive: snap.flapDrive,
      flapPhase: snap.flapPhase,
      sweep: snap.sweep,
      wingAngleCmd: snap.wingAngleCmd,
    });
    if (this.autoSpin > 0) this.azimuth += this.autoSpin * dt;
    this.spin.rotation.y = this.azimuth;
    const targetY = 0.2 + Math.sin(this.elevation) * this.distance;
    const targetZ = Math.cos(this.elevation) * this.distance;
    this.camera.position.lerp(new THREE.Vector3(0, targetY, targetZ), 1 - Math.exp(-dt * 10));
    this.camera.lookAt(0, -0.02, 0);
    this.resize();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.model) {
      this.spin.remove(this.model.root);
      this.model.dispose();
    }
    this.renderer.dispose();
  }
}
