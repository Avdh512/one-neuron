import {
  ACTUATOR_INDEX,
  ACTUATOR_NODE_BASE,
  ACTIVATION_NAMES,
  ACTUATORS,
  ACT_LABEL,
  NEURON_NODE_MIN,
  SENSOR_COUNT,
  SENSORS,
  SENSOR_LABEL,
  clamp,
  isActuatorNode,
  isSensorNode,
} from '../ai/constants';
import { genomeStructureSignature } from '../ai/genome';
import type { SelectedDetails } from '../core/types';
import { speciesColorCss } from '../rendering/colors';
import { escapeXml } from './charts';
import { icon } from './icons';

function speciesColorHexOrCss(hue: number): string {
  return speciesColorCss(hue, 56, 62);
}

interface NodeRef {
  id: number;
  kind: 'sensor' | 'neuron' | 'actuator';
  index: number;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  el: SVGGElement;
  shape: SVGElement;
  valueEl: SVGElement;
}

interface EdgeRef {
  key: string;
  connIndex: number;
  from: number;
  to: number;
  weight: number;
  inherited: number;
  base: SVGPathElement;
  sig: SVGPathElement;
  hit: SVGPathElement;
}

interface Selection {
  kind: 'node' | 'edge';
  key: string;
}

function circleHex(hue: number): string {
  void hue;
  return '';
}

void circleHex;

/**
 * Interactive neural architecture visualizer (SVG). Supports drag-to-pan,
 * wheel zoom, zoom buttons, fit-to-view and inspection of nodes and edges.
 * Positive and negative weights use distinct colours; animated dashed flow
 * and node fills encode live signal intensity.
 */
export class NeuralView {
  private root: HTMLElement;
  private svg: SVGSVGElement;
  private stage: HTMLElement;
  private panGroup: SVGGElement;
  private infoEl: HTMLElement;
  private metaEl: HTMLElement;
  private emptyEl: HTMLElement;
  private contentEl: HTMLElement;
  private details: SelectedDetails | null = null;
  private structureKey = '';
  private nodes = new Map<number, NodeRef>();
  private edges: EdgeRef[] = [];
  private tx = 0;
  private ty = 0;
  private k = 1;
  private pendingFit = true;
  private viewW = 0;
  private viewH = 0;
  private selection: Selection | null = null;
  private dragging = false;
  private dragMoved = false;
  private dragStart = { x: 0, y: 0, tx: 0, ty: 0 };
  private lastSizeW = 0;
  private lastSizeH = 0;
  private onSelectOrganism?: () => void;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
      <div class="view-shell neural-shell">
        <div class="view-head">
          <div>
            <div class="eyebrow">Neural architecture</div>
            <div class="view-title-row"><h2 class="view-title">Live network</h2><span class="view-badge">NEAT phenotype</span></div>
          </div>
          <div class="view-meta" data-nv="meta"></div>
        </div>
        <div class="nv-content" data-nv="content">
          <div class="nv-stage" data-nv="stage">
            <svg class="neural-svg" data-nv="svg" xmlns="http://www.w3.org/2000/svg"></svg>
            <div class="nv-legend">
              <span><i class="dot pos"></i>excitatory weight</span>
              <span><i class="dot neg"></i>inhibitory weight</span>
              <span><i class="flow"></i>signal intensity</span>
            </div>
            <div class="nv-controls">
              <button type="button" class="icon-btn" data-nv="zoom-in" title="Zoom in">${icon('plus', 15)}</button>
              <button type="button" class="icon-btn" data-nv="zoom-out" title="Zoom out"><span class="minus-glyph">−</span></button>
              <button type="button" class="icon-btn" data-nv="fit" title="Fit network">${icon('target', 15)}</button>
            </div>
            <div class="nv-info" data-nv="info"></div>
            <div class="nv-hint">drag to pan · scroll to zoom · click a node or connection</div>
          </div>
          <div class="view-empty" data-nv="empty">
            <div class="empty-orb">${icon('network', 26)}</div>
            <div class="empty-title">No organism selected</div>
            <p>Pick a living organism from the 3D world or the Species browser to trace its live neural signals.</p>
          </div>
        </div>
      </div>`;
    this.stage = root.querySelector('[data-nv="stage"]') as HTMLElement;
    this.contentEl = root.querySelector('[data-nv="content"]') as HTMLElement;
    this.svg = root.querySelector('[data-nv="svg"]') as SVGSVGElement;
    this.panGroup = root.querySelector('.neural-pan') as SVGGElement;
    this.infoEl = root.querySelector('[data-nv="info"]') as HTMLElement;
    this.metaEl = root.querySelector('[data-nv="meta"]') as HTMLElement;
    this.emptyEl = root.querySelector('[data-nv="empty"]') as HTMLElement;

    (root.querySelector('[data-nv="zoom-in"]') as HTMLElement).addEventListener('click', () => this.zoomAt(1.25));
    (root.querySelector('[data-nv="zoom-out"]') as HTMLElement).addEventListener('click', () => this.zoomAt(0.8));
    (root.querySelector('[data-nv="fit"]') as HTMLElement).addEventListener('click', () => {
      this.pendingFit = true;
      this.fit();
    });

    this.svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0012);
      const rect = this.svg.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * this.viewW;
      const my = ((e.clientY - rect.top) / Math.max(1, rect.height)) * this.viewH;
      this.zoomAt(factor, mx, my);
    }, { passive: false });
    this.svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.svg.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.svg.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.svg.addEventListener('pointercancel', (e) => this.onPointerUp(e));
    this.svg.addEventListener('pointerleave', () => {
      this.dragging = false;
    });
    this.infoEl.innerHTML = '<span class="muted">Click a node or connection to inspect it.</span>';
  }

  setData(details: SelectedDetails | null, onSelectOrganism?: () => void): void {
    this.onSelectOrganism = onSelectOrganism;
    this.details = details;
    this.syncSize();
    if (!details) {
      this.contentEl.classList.add('is-empty');
      this.emptyEl.style.display = '';
      this.metaEl.innerHTML = '';
      this.structureKey = '';
      return;
    }
    this.contentEl.classList.remove('is-empty');
    this.emptyEl.style.display = 'none';
    const key = `${details.organismId}|${genomeStructureSignature(details.genome)}`;
    if (key !== this.structureKey) {
      this.structureKey = key;
      this.selection = null;
      this.pendingFit = true;
      this.build(details);
    }
    this.updateValues(details);
    this.updateMeta(details);
    if (this.pendingFit && this.viewW > 0) this.fit();
    this.applyTransform();
    this.refreshInfo();
  }

  private syncSize(): void {
    const r = this.stage.getBoundingClientRect();
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    if (w < 10 || h < 10) return;
    if (w !== this.lastSizeW || h !== this.lastSizeH) {
      this.lastSizeW = w;
      this.lastSizeH = h;
      this.viewW = w;
      this.viewH = h;
      this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      if (this.pendingFit) this.fit();
    }
  }

  private build(details: SelectedDetails): void {
    const genome = details.genome;
    const conns = genome.connections;
    const effective = details.effectiveWeights;
    const inherited = details.inheritedWeights;

    // Active sensors and actuators (those wired into the network).
    const sensorIds = new Set<number>();
    const actuatorIds = new Set<number>();
    for (const c of conns) {
      if (isSensorNode(c.from)) sensorIds.add(c.from);
      if (isActuatorNode(c.to)) actuatorIds.add(c.to);
    }
    const sensors = Array.from(sensorIds).sort((a, b) => a - b);
    const actuators = Array.from(actuatorIds).sort((a, b) => a - b);

    // Topological-ish layers for neurons (iterate a few times; cycles are capped).
    const nIdx = new Map<number, number>();
    genome.neurons.forEach((n, i) => nIdx.set(n.id, i));
    const layers = new Array<number>(genome.neurons.length).fill(0);
    const hasNeuronIncoming = new Array<boolean>(genome.neurons.length).fill(false);
    for (const c of conns) {
      const ti = nIdx.get(c.to);
      if (ti === undefined) continue;
      const fi = nIdx.get(c.from);
      if (fi === undefined) {
        layers[ti] = Math.max(layers[ti], 0);
      } else {
        hasNeuronIncoming[ti] = true;
      }
    }
    for (const [id, i] of nIdx) {
      layers[i] = hasNeuronIncoming[i] ? 1 : 0;
      void id;
    }
    for (let iter = 0; iter < 10; iter++) {
      let changed = false;
      for (const c of conns) {
        const fi = nIdx.get(c.from);
        const ti = nIdx.get(c.to);
        if (fi === undefined || ti === undefined) continue;
        const nl = Math.min(5, layers[fi] + 1);
        if (nl > layers[ti] && iter < 5) {
          layers[ti] = nl;
          changed = true;
        }
      }
      if (!changed) break;
    }
    const maxLayer = genome.neurons.length > 0 ? Math.max(...layers) : 0;
    const layerCount = Math.max(1, maxLayer + 1);

    // Layout.
    const sensorW = 136;
    const actuatorW = 124;
    const neuronD = 50;
    const sensorGap = 40;
    const neuronGap = 68;
    const actuatorGap = 42;
    const left = 26;
    const top = 44;
    const colGap = 172;
    const neuronX0 = left + sensorW + colGap;
    const actuatorX = neuronX0 + (genome.neurons.length > 0 ? (layerCount - 1) * colGap + neuronD + 132 : 150);

    const sensorPos = new Map<number, { x: number; y: number }>();
    const sColH = Math.max(0, sensors.length - 1) * sensorGap;
    const maxColH = Math.max(
      sColH,
      Math.max(0, actuators.length - 1) * actuatorGap,
      this.columnCounts(layers, layerCount).reduce((m, c) => Math.max(m, Math.max(0, c - 1) * neuronGap), 0),
    );
    sensors.forEach((id, i) => {
      const y = top + (maxColH - sColH) / 2 + i * sensorGap + 16;
      sensorPos.set(id, { x: left + sensorW / 2, y });
    });
    const neuronPos = new Map<number, { x: number; y: number }>();
    for (let l = 0; l < layerCount; l++) {
      const idsInLayer = genome.neurons.map((n, i) => ({ n, i })).filter((x) => layers[x.i] === l);
      const colH = Math.max(0, idsInLayer.length - 1) * neuronGap;
      idsInLayer.forEach((x, k) => {
        neuronPos.set(x.n.id, {
          x: neuronX0 + l * colGap + neuronD / 2,
          y: top + (maxColH - colH) / 2 + k * neuronGap + 16,
        });
      });
    }
    const actuatorPos = new Map<number, { x: number; y: number }>();
    const aColH = Math.max(0, actuators.length - 1) * actuatorGap;
    actuators.forEach((id, i) => {
      actuatorPos.set(id, { x: actuatorX + actuatorW / 2, y: top + (maxColH - aColH) / 2 + i * actuatorGap + 16 });
    });

    // Build node markup.
    let markup = '<defs><filter id="nv-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    markup += '<g class="neural-pan">';
    // Edges first (below nodes).
    conns.forEach((c, ci) => {
      const w = effective[ci] ?? c.weight;
      const inh = inherited[ci] ?? w;
      const key = `${c.innov}:${c.from}>${c.to}`;
      const fromPos = this.portOut(c.from, sensorPos, neuronPos, actuatorPos);
      const toPos = this.portIn(c.to, sensorPos, neuronPos, actuatorPos, actuatorW);
      if (!fromPos || !toPos) return;
      const path = this.edgePath(fromPos.x, fromPos.y, toPos.x, toPos.y, c.from, c.to, neuronPos);
      const cls = w >= 0 ? 'pos' : 'neg';
      const sw = 1.0 + clamp(Math.abs(w) / 4, 0, 1.4) * 2.0;
      markup += `<g class="nv-edge ${cls}" data-edge="${ci}">
        <path class="nv-edge-hit" d="${path}" />
        <path class="nv-edge-base" d="${path}" stroke="${w >= 0 ? '#7bcf9d' : '#df8176'}" stroke-width="${sw.toFixed(2)}" />
        <path class="nv-edge-signal" data-sig="${ci}" d="${path}" stroke="${w >= 0 ? '#b6f4cd' : '#ffb1a6'}" stroke-width="${(sw + 1.2).toFixed(2)}" />
      </g>`;
      void key;
      void inh;
    });
    // Sensor nodes.
    for (const id of sensors) {
      const p = sensorPos.get(id)!;
      const label = SENSOR_LABEL[SENSORS[id]];
      markup += `<g class="nv-node sensor" data-node="${id}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
        <rect class="nv-body" x="${-sensorW / 2}" y="-15" width="${sensorW}" height="30" rx="8" />
        <circle class="nv-port" cx="${sensorW / 2}" cy="0" r="3.4" />
        <text class="nv-label" x="${-sensorW / 2 + 11}" y="-1">${label}</text>
        <text class="nv-value" data-val="${id}" x="${-sensorW / 2 + 11}" y="11">0.00</text>
      </g>`;
    }
    // Neuron nodes.
    for (const n of genome.neurons) {
      const p = neuronPos.get(n.id)!;
      const idx = nIdx.get(n.id)!;
      markup += `<g class="nv-node neuron" data-node="${n.id}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
        <circle class="nv-halo" r="29" />
        <circle class="nv-body" r="23" />
        <text class="nv-neuron-id" y="4">N${idx + 1}</text>
        <text class="nv-value" data-val="${n.id}" y="38" text-anchor="middle">0.00</text>
      </g>`;
    }
    // Actuator nodes.
    for (const id of actuators) {
      const p = actuatorPos.get(id)!;
      const idx = id - ACTUATOR_NODE_BASE;
      const label = ACT_LABEL[ACTUATORS[idx]];
      markup += `<g class="nv-node actuator" data-node="${id}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
        <rect class="nv-body" x="${-actuatorW / 2}" y="-15" width="${actuatorW}" height="30" rx="4" />
        <circle class="nv-port" cx="${-actuatorW / 2}" cy="0" r="3.4" />
        <text class="nv-label" x="${-actuatorW / 2 + 11}" y="-1">${label}</text>
        <text class="nv-value" data-val="${id}" x="${-actuatorW / 2 + 11}" y="11">0.00</text>
      </g>`;
    }
    markup += '</g>';

    const svgNS = 'http://www.w3.org/2000/svg';
    this.svg.innerHTML = markup;
    this.panGroup = this.svg.querySelector('.neural-pan') as SVGGElement;

    // Cache references.
    this.nodes.clear();
    const nodeEls = Array.from(this.svg.querySelectorAll<SVGGElement>('.nv-node'));
    for (const el of nodeEls) {
      const id = Number(el.dataset.node);
      let kind: NodeRef['kind'] = 'sensor';
      let index = id;
      let label = SENSOR_LABEL[SENSORS[id]];
      let x = 0;
      let y = 0;
      let w = sensorW;
      let h = 30;
      if (isSensorNode(id)) {
        kind = 'sensor';
        index = id;
        const p = sensorPos.get(id)!;
        x = p.x;
        y = p.y;
      } else if (isActuatorNode(id)) {
        kind = 'actuator';
        index = id - ACTUATOR_NODE_BASE;
        label = ACT_LABEL[ACTUATORS[index]];
        const p = actuatorPos.get(id)!;
        x = p.x;
        y = p.y;
        w = actuatorW;
      } else {
        kind = 'neuron';
        index = nIdx.get(id) ?? 0;
        label = `Neuron N${index + 1}`;
        const p = neuronPos.get(id)!;
        x = p.x;
        y = p.y;
        w = neuronD;
        h = neuronD;
      }
      const shape = el.querySelector('.nv-body') as SVGElement;
      const valueEl = el.querySelector('.nv-value') as SVGElement;
      this.nodes.set(id, { id, kind, index, label, x, y, w, h, el, shape, valueEl });
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selection = { kind: 'node', key: String(id) };
        this.refreshInfo();
        this.highlight();
      });
    }

    this.edges = [];
    const edgeEls = Array.from(this.svg.querySelectorAll<SVGGElement>('.nv-edge'));
    for (const g of edgeEls) {
      const ci = Number(g.dataset.edge);
      const c = conns[ci];
      if (!c) continue;
      const base = g.querySelector('.nv-edge-base') as SVGPathElement;
      const sig = g.querySelector('.nv-edge-signal') as SVGPathElement;
      const hit = g.querySelector('.nv-edge-hit') as SVGPathElement;
      const key = `${c.innov}:${c.from}>${c.to}`;
      this.edges.push({
        key,
        connIndex: ci,
        from: c.from,
        to: c.to,
        weight: effective[ci] ?? c.weight,
        inherited: inherited[ci] ?? c.weight,
        base,
        sig,
        hit,
      });
      g.addEventListener('pointerdown', (e) => e.stopPropagation());
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selection = { kind: 'edge', key: String(ci) };
        this.refreshInfo();
        this.highlight();
      });
    }

    // Bounds for fit.
    const xs: number[] = [];
    const ys: number[] = [];
    for (const n of this.nodes.values()) {
      xs.push(n.x - n.w / 2, n.x + n.w / 2);
      ys.push(n.y - n.h / 2, n.y + n.h / 2);
    }
    if (xs.length === 0) {
      xs.push(0, 700);
      ys.push(0, 420);
    }
    (this as unknown as { _bounds: { minX: number; maxX: number; minY: number; maxY: number } })._bounds = {
      minX: Math.min(...xs) - 36,
      maxX: Math.max(...xs) + 36,
      minY: Math.min(...ys) - 44,
      maxY: Math.max(...ys) + 44,
    };
    void svgNS;
    this.highlight();
  }

  private columnCounts(layers: number[], layerCount: number): number[] {
    const counts = new Array<number>(layerCount).fill(0);
    for (const l of layers) counts[Math.min(layerCount - 1, l)]++;
    return counts;
  }

  private portOut(
    id: number,
    sensorPos: Map<number, { x: number; y: number }>,
    neuronPos: Map<number, { x: number; y: number }>,
    actuatorPos: Map<number, { x: number; y: number }>,
  ): { x: number; y: number } | null {
    if (isSensorNode(id)) {
      const p = sensorPos.get(id);
      return p ? { x: p.x + 68, y: p.y } : null;
    }
    const np = neuronPos.get(id);
    if (np) return { x: np.x + 25, y: np.y };
    const ap = actuatorPos.get(id);
    return ap ? { x: ap.x + 62, y: ap.y } : null;
  }

  private portIn(
    id: number,
    sensorPos: Map<number, { x: number; y: number }>,
    neuronPos: Map<number, { x: number; y: number }>,
    actuatorPos: Map<number, { x: number; y: number }>,
    actuatorW: number,
  ): { x: number; y: number } | null {
    const np = neuronPos.get(id);
    if (np) return { x: np.x - 25, y: np.y };
    const ap = actuatorPos.get(id);
    if (ap) return { x: ap.x - actuatorW / 2, y: ap.y };
    const sp = sensorPos.get(id);
    return sp ? { x: sp.x - 68, y: sp.y } : null;
  }

  private edgePath(sx: number, sy: number, tx: number, ty: number, from: number, to: number, neuronPos: Map<number, { x: number; y: number }>): string {
    const isNeuronToNeuron = from >= NEURON_NODE_MIN && to >= NEURON_NODE_MIN && neuronPos.has(from) && neuronPos.has(to);
    if (isNeuronToNeuron) {
      const fp = neuronPos.get(from)!;
      const tp = neuronPos.get(to)!;
      const back = fp.x >= tp.x - 20;
      if (back) {
        const lift = 58 + Math.min(90, Math.abs(fp.x - tp.x) * 0.18);
        const sx2 = fp.x + 18;
        const sy2 = fp.y - 20;
        const tx2 = tp.x - 16;
        const ty2 = tp.y - 21;
        return `M ${sx2.toFixed(1)} ${sy2.toFixed(1)} C ${(sx2 + 70).toFixed(1)} ${(sy2 - lift).toFixed(1)}, ${(tx2 - 70).toFixed(1)} ${(ty2 - lift).toFixed(1)}, ${tx2.toFixed(1)} ${ty2.toFixed(1)}`;
      }
    }
    const dx = Math.max(38, Math.abs(tx - sx) * 0.45);
    return `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + dx).toFixed(1)} ${sy.toFixed(1)}, ${(tx - dx).toFixed(1)} ${ty.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`;
  }

  private getBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    return (this as unknown as { _bounds: { minX: number; maxX: number; minY: number; maxY: number } })._bounds ?? { minX: 0, maxX: 720, minY: 0, maxY: 420 };
  }

  private fit(): void {
    if (this.viewW < 10 || this.viewH < 10) return;
    const b = this.getBounds();
    const bw = Math.max(1, b.maxX - b.minX);
    const bh = Math.max(1, b.maxY - b.minY);
    const k = clamp(Math.min((this.viewW - 36) / bw, (this.viewH - 36) / bh), 0.32, 1.35);
    this.k = k;
    this.tx = (this.viewW - bw * k) / 2 - b.minX * k;
    this.ty = (this.viewH - bh * k) / 2 - b.minY * k;
    this.pendingFit = false;
    this.applyTransform();
  }

  private zoomAt(factor: number, mx?: number, my?: number): void {
    const cx = mx ?? this.viewW / 2;
    const cy = my ?? this.viewH / 2;
    const newK = clamp(this.k * factor, 0.3, 3.6);
    const ratio = newK / this.k;
    this.tx = cx - (cx - this.tx) * ratio;
    this.ty = cy - (cy - this.ty) * ratio;
    this.k = newK;
    this.pendingFit = false;
    this.applyTransform();
  }

  private applyTransform(): void {
    if (!this.panGroup) return;
    this.panGroup.setAttribute('transform', `translate(${this.tx.toFixed(2)} ${this.ty.toFixed(2)}) scale(${this.k.toFixed(4)})`);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.dragging = true;
    this.dragMoved = false;
    this.dragStart = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty };
    this.svg.setPointerCapture?.(e.pointerId);
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.dragging) return;
    const dx = e.clientX - this.dragStart.x;
    const dy = e.clientY - this.dragStart.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) this.dragMoved = true;
    this.tx = this.dragStart.tx + dx;
    this.ty = this.dragStart.ty + dy;
    this.pendingFit = false;
    this.applyTransform();
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    try {
      this.svg.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    if (!this.dragMoved && e.target === this.svg) {
      this.selection = null;
      this.refreshInfo();
      this.highlight();
    }
  }

  private nodeValue(id: number, d: SelectedDetails): number {
    if (isSensorNode(id)) return d.activations.sensors[id] ?? 0;
    if (isActuatorNode(id)) return d.activations.actuators[id - ACTUATOR_NODE_BASE] ?? 0;
    const idx = d.genome.neurons.findIndex((n) => n.id === id);
    return idx >= 0 ? d.activations.neurons[idx] ?? 0 : 0;
  }

  private updateValues(d: SelectedDetails): void {
    for (const n of this.nodes.values()) {
      const v = this.nodeValue(n.id, d);
      n.valueEl.textContent = `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
      const a = clamp(Math.abs(v), 0, 1);
      let fill: string;
      if (n.kind === 'neuron') {
        fill = v >= 0 ? `rgba(126, 207, 157, ${(0.1 + 0.58 * a).toFixed(3)})` : `rgba(223, 129, 118, ${(0.1 + 0.58 * a).toFixed(3)})`;
      } else if (n.kind === 'sensor') {
        fill = v >= 0 ? `rgba(104, 180, 185, ${(0.1 + 0.46 * a).toFixed(3)})` : `rgba(223, 129, 118, ${(0.08 + 0.42 * a).toFixed(3)})`;
      } else {
        fill = v >= 0 ? `rgba(126, 207, 157, ${(0.1 + 0.48 * a).toFixed(3)})` : `rgba(223, 129, 118, ${(0.1 + 0.48 * a).toFixed(3)})`;
      }
      n.shape.style.fill = fill;
      n.el.classList.toggle('active', a > 0.1);
    }
    for (const e of this.edges) {
      const ci = e.connIndex;
      const c = d.genome.connections[ci];
      if (!c) continue;
      e.weight = d.effectiveWeights[ci] ?? c.weight;
      e.inherited = d.inheritedWeights[ci] ?? e.weight;
      const srcVal = this.nodeValue(e.from, d);
      const signal = clamp(Math.abs(e.weight * srcVal) * 0.9, 0, 1);
      const pos = e.weight >= 0;
      e.base.setAttribute('stroke', pos ? '#7bcf9d' : '#df8176');
      e.sig.setAttribute('stroke', pos ? '#c5f7d8' : '#ffb6ab');
      const sw = 1.0 + clamp(Math.abs(e.weight) / 4, 0, 1.4) * 2.0;
      e.base.setAttribute('stroke-width', sw.toFixed(2));
      e.sig.setAttribute('stroke-width', (sw + 1.4).toFixed(2));
      e.base.style.opacity = String((0.28 + 0.35 * clamp(Math.abs(e.weight) / 5, 0, 1)).toFixed(2));
      e.sig.style.opacity = String((Math.max(0, signal) * 0.9).toFixed(2));
      e.sig.style.animationDuration = `${clamp(1.6 - signal * 0.9, 0.55, 1.6).toFixed(2)}s`;
      e.sig.style.animationDirection = pos ? 'normal' : 'reverse';
      e.sig.style.display = signal > 0.015 ? '' : 'none';
    }
  }

  private updateMeta(d: SelectedDetails): void {
    const g = d.genome;
    let sumSq = 0;
    for (let i = 0; i < d.learnedDeltas.length; i++) sumSq += d.learnedDeltas[i] * d.learnedDeltas[i];
    const rms = d.learnedDeltas.length > 0 ? Math.sqrt(sumSq / d.learnedDeltas.length) : 0;
    this.metaEl.innerHTML = `
      <span class="chip"><i class="dot" style="background:${speciesColorHexOrCss(d.genome.morph.hue)}"></i>${escapeXml(d.name)}</span>
      <span class="meta-item mono">${d.organismId}</span>
      <span class="meta-item"><b>${g.neurons.length}</b> neuron${g.neurons.length === 1 ? '' : 's'}</span>
      <span class="meta-item"><b>${g.connections.length}</b> connection${g.connections.length === 1 ? '' : 's'}</span>
      <span class="meta-item" title="RMS change from lifetime plasticity. Inherited genome is unchanged.">lifetime Δw <b>${rms.toFixed(3)}</b></span>`;
  }

  private highlight(): void {
    for (const n of this.nodes.values()) {
      n.el.classList.toggle('selected', this.selection?.kind === 'node' && this.selection.key === String(n.id));
    }
    for (const e of this.edges) {
      e.base.parentElement?.classList.toggle('selected', this.selection?.kind === 'edge' && this.selection.key === String(e.connIndex));
    }
  }

  private nameForNode(id: number): string {
    const n = this.nodes.get(id);
    if (n) return n.label;
    if (isSensorNode(id)) return SENSOR_LABEL[SENSORS[id]];
    if (isActuatorNode(id)) return ACT_LABEL[ACTUATORS[id - ACTUATOR_NODE_BASE]];
    return `Neuron ${id}`;
  }

  private refreshInfo(): void {
    const d = this.details;
    if (!d) return;
    if (!this.selection) {
      this.infoEl.innerHTML = `<span class="muted">Nodes show live activation · edges show weight &amp; signal. Dashed flow speed and opacity scale with |weight × source activation|.</span>`;
      return;
    }
    if (this.selection.kind === 'node') {
      const n = this.nodes.get(Number(this.selection.key));
      if (!n) return;
      const v = this.nodeValue(n.id, d);
      if (n.kind === 'neuron') {
        const gene = d.genome.neurons[n.index];
        const incoming = d.genome.connections.filter((c) => c.to === n.id).length;
        const outgoing = d.genome.connections.filter((c) => c.from === n.id).length;
        this.infoEl.innerHTML = `
          <div class="nv-info-head"><i class="dot neuron"></i>${n.label} <span class="mono muted">node ${n.id}</span></div>
          <div class="nv-info-grid">
            <span>Activation</span><b>${v >= 0 ? '+' : ''}${v.toFixed(4)}</b>
            <span>Function</span><b>${ACTIVATION_NAMES[gene.activation] ?? 'tanh'}</b>
            <span>Bias</span><b>${gene.bias.toFixed(3)}</b>
            <span>Edges</span><b>${incoming} in · ${outgoing} out</b>
          </div>`;
      } else if (n.kind === 'sensor') {
        const outgoing = d.genome.connections.filter((c) => c.from === n.id).length;
        this.infoEl.innerHTML = `
          <div class="nv-info-head"><i class="dot sensor"></i>${n.label} <span class="mono muted">sensor S-${String(n.index).padStart(2, '0')}</span></div>
          <div class="nv-info-grid">
            <span>Current signal</span><b>${v >= 0 ? '+' : ''}${v.toFixed(4)}</b>
            <span>Outgoing edges</span><b>${outgoing}</b>
            <span>Role</span><b>world / body sense</b>
          </div>`;
      } else {
        const incoming = d.genome.connections.filter((c) => c.to === n.id).length;
        this.infoEl.innerHTML = `
          <div class="nv-info-head"><i class="dot actuator"></i>${n.label} <span class="mono muted">motor readout · bias ${(d.genome.outputBias[n.index] ?? 0).toFixed(2)}</span></div>
          <div class="nv-info-grid">
            <span>Output (tanh)</span><b>${v >= 0 ? '+' : ''}${v.toFixed(4)}</b>
            <span>Incoming edges</span><b>${incoming}</b>
            <span>Role</span><b>physical action drive</b>
          </div>`;
      }
    } else {
      const ci = Number(this.selection.key);
      const e = this.edges.find((x) => x.connIndex === ci);
      if (!e) return;
      const conn = d.genome.connections[ci];
      if (!conn) return;
      const delta = e.weight - e.inherited;
      const srcVal = this.nodeValue(e.from, d);
      const signal = e.weight * srcVal;
      this.infoEl.innerHTML = `
        <div class="nv-info-head"><i class="dot ${e.weight >= 0 ? 'pos' : 'neg'}"></i>${this.nameForNode(e.from)} <span class="arrow-sep">→</span> ${this.nameForNode(e.to)}</div>
        <div class="nv-info-grid">
          <span>Weight (effective)</span><b>${e.weight >= 0 ? '+' : ''}${e.weight.toFixed(4)}</b>
          <span>Inherited genome</span><b>${e.inherited.toFixed(4)}</b>
          <span>Lifetime Δw</span><b>${delta >= 0 ? '+' : ''}${delta.toFixed(4)}</b>
          <span>Signal (w × input)</span><b>${signal >= 0 ? '+' : ''}${signal.toFixed(4)}</b>
          <span>Innovation</span><b>#${conn.innov}</b>
        </div>`;
    }
  }
}
