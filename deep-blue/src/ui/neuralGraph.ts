import type { NetworkDetails, NetworkEdge, NetworkNode } from '../simulation/types';

export interface NeuralSelection {
  network: 'primary' | 'compare';
  kind: 'node' | 'edge';
  nodeId?: number;
  edgeInnovation?: number;
}

interface PaneLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  nodes: Map<number, { x: number; y: number; node: NetworkNode }>;
  edges: { edge: NetworkEdge; pts: { x: number; y: number }[]; cx: number; cy: number }[];
}

interface PaneState {
  network: NetworkDetails;
  label: string;
  sublabel: string;
  pane: PaneLayout;
}

/**
 * Scientific neural-network graph rendered on a 2D canvas. Supports pan/zoom,
 * node and connection selection, live activation highlighting, signal pulses
 * and a side-by-side comparison pane.
 */
export class NeuralGraph {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;
  private primary: NetworkDetails | null = null;
  private compare: NetworkDetails | null = null;
  private selection: NeuralSelection | null = null;
  private hover: { network: 'primary' | 'compare'; kind: 'node' | 'edge'; id: number } | null = null;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private dragging = false;
  private dragStart = { x: 0, y: 0, panX: 0, panY: 0 };
  private pointerDown = { x: 0, y: 0 };
  private moved = 0;
  private layouts: { primary: PaneState | null; compare: PaneState | null } = { primary: null, compare: null };
  private width = 600;
  private height = 420;
  private raf = 0;
  private resizeObserver: ResizeObserver;
  onSelect: ((sel: NeuralSelection | null) => void) | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'neural-canvas';
    this.canvas.setAttribute('aria-label', 'Interactive neural network graph. Drag to pan, scroll to zoom, click a neuron or connection to inspect.');
    container.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', () => {
      this.hover = null;
    });
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('dblclick', () => this.resetView());
    this.loop();
  }

  private resize(): void {
    const w = Math.max(280, this.container.clientWidth);
    const h = Math.max(260, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setNetworks(primary: NetworkDetails | null, compare: NetworkDetails | null): void {
    this.primary = primary;
    this.compare = compare;
    if (!primary) {
      this.layouts = { primary: null, compare: null };
    }
  }

  setSelection(sel: NeuralSelection | null): void {
    this.selection = sel;
  }

  resetView(): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
  }

  getZoom(): number {
    return this.zoom;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = Math.exp(-e.deltaY * 0.0012);
    const next = Math.max(0.55, Math.min(3.2, this.zoom * factor));
    const k = next / this.zoom;
    this.panX = mx - (mx - this.panX) * k;
    this.panY = my - (my - this.panY) * k;
    this.zoom = next;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.dragging = true;
    this.moved = 0;
    this.pointerDown = { x: e.clientX, y: e.clientY };
    this.dragStart = { x: e.clientX, y: e.clientY, panX: this.panX, panY: this.panY };
    this.canvas.classList.add('dragging');
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (this.dragging) {
      const dx = e.clientX - this.dragStart.x;
      const dy = e.clientY - this.dragStart.y;
      this.moved = Math.max(this.moved, Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y));
      if (this.moved > 4) {
        this.panX = this.dragStart.panX + dx;
        this.panY = this.dragStart.panY + dy;
      }
      return;
    }
    this.hover = this.hitTest(x, y);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.canvas.classList.remove('dragging');
    if (this.moved > 4) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = this.hitTest(x, y);
    if (!hit) {
      this.selection = null;
      this.onSelect?.(null);
      return;
    }
    const sel: NeuralSelection =
      hit.kind === 'node'
        ? { network: hit.network, kind: 'node', nodeId: hit.id }
        : { network: hit.network, kind: 'edge', edgeInnovation: hit.id };
    this.selection = sel;
    this.onSelect?.(sel);
  };

  private hitTest(x: number, y: number): { network: 'primary' | 'compare'; kind: 'node' | 'edge'; id: number } | null {
    for (const key of ['primary', 'compare'] as const) {
      const state = this.layouts[key];
      if (!state) continue;
      const pane = state.pane;
      if (x < pane.x || x > pane.x + pane.w || y < pane.y || y > pane.y + pane.h) continue;
      let bestNode: { id: number; d: number } | null = null;
      for (const [id, n] of pane.nodes) {
        const d = Math.hypot(x - n.x, y - n.y);
        if (d < 18 && (!bestNode || d < bestNode.d)) bestNode = { id, d };
      }
      if (bestNode) return { network: key, kind: 'node', id: bestNode.id };
      let bestEdge: { id: number; d: number } | null = null;
      for (const e of pane.edges) {
        if (!e.edge.enabled) continue;
        for (let i = 0; i < e.pts.length - 1; i++) {
          const d = distToSegment(x, y, e.pts[i].x, e.pts[i].y, e.pts[i + 1].x, e.pts[i + 1].y);
          if (d < 6 && (!bestEdge || d < bestEdge.d)) bestEdge = { id: e.edge.innovation, d };
        }
      }
      if (bestEdge) return { network: key, kind: 'edge', id: bestEdge.id };
    }
    return null;
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.canvas.offsetParent === null) return;
    this.render();
  };

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const now = performance.now() / 1000;
    ctx.clearRect(0, 0, w, h);

    if (!this.primary) {
      ctx.fillStyle = 'rgba(236,229,213,0.62)';
      ctx.font = '500 13px Manrope, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Select an organism to inspect its neural network.', w / 2, h / 2);
      return;
    }

    const compareOn = !!this.compare;
    const pad = 10;
    const gap = compareOn ? 10 : 0;
    const fullW = compareOn ? (w - pad * 2 - gap) / 2 : w - pad * 2;
    const top = pad;
    const paneH = h - pad * 2;
    const primaryPane: PaneLayout = { x: pad, y: top, w: fullW, h: paneH, nodes: new Map(), edges: [] };
    this.layouts.primary = {
      network: this.primary,
      label: this.primary.isAncestor ? 'ANCESTOR SNAPSHOT' : 'LIVE NETWORK',
      sublabel: `#${this.primary.organismId} · Gen ${this.primary.generation}${this.primary.isAncestor ? ' · resting signals' : ''}`,
      pane: primaryPane,
    };
    let comparePane: PaneLayout | null = null;
    if (compareOn && this.compare) {
      comparePane = { x: pad + fullW + gap, y: top, w: fullW, h: paneH, nodes: new Map(), edges: [] };
      this.layouts.compare = {
        network: this.compare,
        label: 'COMPARISON',
        sublabel: `#${this.compare.organismId} · Gen ${this.compare.generation}`,
        pane: comparePane,
      };
    } else {
      this.layouts.compare = null;
    }
    this.drawPane(primaryPane, this.primary, this.zoom, this.panX, this.panY);
    if (comparePane && this.compare) this.drawPane(comparePane, this.compare, this.zoom, this.panX, this.panY);

    // Headers and legends are drawn in screen space, outside the zoom transform.
    this.drawHeader(pad, top, fullW, this.layouts.primary);
    if (comparePane && this.compare) this.drawHeader(pad + fullW + gap, top, fullW, this.layouts.compare);
    this.drawLegend(w, h);
    void now;
  }

  private drawPane(pane: PaneLayout, network: NetworkDetails, zoom: number, panX: number, panY: number): void {
    const ctx = this.ctx;
    const x = pane.x;
    const y = pane.y;
    const w = pane.w;
    const h = pane.h;
    const headerH = 52;
    const footerH = 30;

    // Pane background.
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = 'rgba(18, 34, 37, 0.96)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236, 229, 213, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();

    // Subtle scientific grid.
    ctx.strokeStyle = 'rgba(236, 229, 213, 0.055)';
    ctx.lineWidth = 1;
    for (let gx = x + 24; gx < x + w; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, y);
      ctx.lineTo(gx + 0.5, y + h);
      ctx.stroke();
    }
    for (let gy = y + 24; gy < y + h; gy += 32) {
      ctx.beginPath();
      ctx.moveTo(x, gy + 0.5);
      ctx.lineTo(x + w, gy + 0.5);
      ctx.stroke();
    }

    const innerX = x + 10;
    const innerY = y + headerH;
    const innerW = w - 20;
    const innerH = h - headerH - footerH;
    const cx = innerX + innerW / 2;
    const cy = innerY + innerH / 2;

    ctx.translate(cx + panX, cy + panY);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -cy);

    const nodes = network.nodes;
    const inputs = nodes.filter((n) => n.kind === 'input' && n.enabled);
    const hidden = nodes.filter((n) => n.kind === 'hidden');
    const outputs = nodes.filter((n) => n.kind === 'output');
    const colX = { input: innerX + 94, output: innerX + innerW - 82 };
    const pos = new Map<number, { x: number; y: number; node: NetworkNode }>();

    const spreadY = (count: number, top: number, bottom: number, index: number): number => {
      if (count <= 1) return (top + bottom) / 2;
      const usable = bottom - top;
      const step = usable / Math.max(1, count - 1);
      const spacing = Math.min(step, 34);
      const total = spacing * (count - 1);
      return (top + bottom) / 2 - total / 2 + index * spacing;
    };
    const topY = innerY + 14;
    const bottomY = innerY + innerH - 14;
    inputs.forEach((n, i) => {
      pos.set(n.id, { x: colX.input, y: spreadY(inputs.length, topY, bottomY, i), node: n });
    });
    outputs.forEach((n, i) => {
      pos.set(n.id, { x: colX.output, y: spreadY(outputs.length, topY + 8, bottomY - 8, i), node: n });
    });
    if (hidden.length > 0) {
      const columns = hidden.length <= 3 ? 1 : hidden.length <= 8 ? 2 : 3;
      const leftX = colX.input + 108;
      const rightX = colX.output - 108;
      for (let c = 0; c < columns; c++) {
        const colNodes = hidden.filter((_, i) => i % columns === c);
        const colXPos = columns === 1 ? (leftX + rightX) / 2 : leftX + ((rightX - leftX) * c) / (columns - 1);
        colNodes.forEach((n, i) => {
          pos.set(n.id, { x: colXPos, y: spreadY(colNodes.length, topY + 16, bottomY - 16, i), node: n });
        });
      }
    }

    // Edges behind nodes.
    const edgesLayout: { edge: NetworkEdge; pts: { x: number; y: number }[]; cx: number; cy: number }[] = [];
    const selectedEdge = this.selection?.kind === 'edge' && this.selection.network === this.activePaneKey(network) ? this.selection.edgeInnovation : null;
    for (const edge of network.edges) {
      const a = pos.get(edge.from);
      const b = pos.get(edge.to);
      if (!a || !b) continue;
      let pts: { x: number; y: number }[];
      let cx: number;
      let cy: number;
      if (edge.recurrent) {
        // Recurrent hidden→hidden edges arc above or below the body.
        const bend = (a.y <= b.y ? -1 : 1) * (34 + 16 * (Math.abs(a.x - b.x) / 120));
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 + bend;
        cx = mx;
        cy = my;
        pts = sampleQuadratic(a.x, a.y, mx, my, b.x, b.y, 14);
      } else {
        const dx = Math.max(26, Math.abs(b.x - a.x) * 0.45);
        cx = a.x + dx;
        cy = a.y;
        pts = sampleCubic(a.x, a.y, a.x + dx, a.y, b.x - dx, b.y, b.x, b.y, 16);
      }
      edgesLayout.push({ edge, pts, cx, cy });
      const isSelected = selectedEdge === edge.innovation;
      if (!edge.enabled) {
        ctx.save();
        ctx.strokeStyle = 'rgba(236, 229, 213, 0.2)';
        ctx.lineWidth = 0.8;
        ctx.setLineDash([3, 4]);
        strokePolyline(ctx, pts);
        ctx.restore();
        continue;
      }
      const w = edge.effectiveWeight;
      const mag = Math.max(0, Math.min(1, Math.abs(w) / 2.4));
      const active = Math.min(1, Math.abs(edge.signal) * 2.2);
      const color = w >= 0 ? [136, 196, 181] : [221, 141, 111];
      const alpha = 0.26 + mag * 0.52 + active * 0.18;
      ctx.strokeStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${Math.min(0.95, alpha)})`;
      ctx.lineWidth = (0.7 + mag * 2.1) * (isSelected ? 1.9 : 1);
      if (edge.learned !== 0) ctx.setLineDash([6, 3]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (active > 0.08) {
        // Travelling signal pulse along the connection.
        const t = (performance.now() / 1000 * 0.55 + (edge.innovation % 17) * 0.13) % 1;
        const p = pointOnPolyline(pts, t);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2 + active * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${0.35 + active * 0.55})`;
        ctx.shadowColor = `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.9)`;
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      if (isSelected) {
        ctx.strokeStyle = 'rgba(236,229,213,0.72)';
        ctx.lineWidth = 1;
        strokePolyline(ctx, pts);
      }
    }

    // Nodes.
    for (const [id, p] of pos) {
      const n = p.node;
      const v = Math.max(-1, Math.min(1, n.value));
      const activity = Math.min(1, Math.abs(v));
      const isSelected =
        this.selection?.kind === 'node' && this.selection.network === this.activePaneKey(network) && this.selection.nodeId === id;
      const colors: Record<string, [string, string]> = {
        input: ['#93b3bd', '#a9c7d1'],
        hidden: ['#6b9f91', '#88c4b5'],
        output: ['#b69867', '#d2ad72'],
      };
      const [strokeCol, fillCol] = colors[n.kind];
      const shape = n.kind === 'hidden' ? 'circle' : 'roundrect';
      const size = n.kind === 'hidden' ? 15 : 18;
      ctx.save();
      if (activity > 0.06) {
        ctx.shadowColor = fillCol;
        ctx.shadowBlur = 6 + activity * 16;
      }
      ctx.beginPath();
      if (shape === 'circle') ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      else roundRect(ctx, p.x - size, p.y - size + 1, size * 2, size * 2 - 2, 7);
      ctx.fillStyle = `rgba(18, 34, 37, 0.98)`;
      ctx.fill();
      ctx.shadowBlur = 0;
      if (activity > 0.04) {
        ctx.fillStyle = hexToRgba(fillCol, 0.08 + activity * 0.24);
        ctx.fill();
      }
      ctx.strokeStyle = isSelected ? '#f2ead9' : strokeCol;
      ctx.lineWidth = isSelected ? 2.2 : 1.5;
      ctx.stroke();
      if (isSelected) {
        ctx.strokeStyle = 'rgba(221,141,111,0.42)';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
      // Small inner mark: sign / magnitude indicator.
      ctx.fillStyle = v >= 0 ? '#9fdccd' : '#f0ac96';
      ctx.beginPath();
      if (shape === 'circle') ctx.arc(p.x, p.y, 2 + activity * 4, 0, Math.PI * 2);
      else {
        const bw = Math.max(2, (size - 4) * activity);
        ctx.roundRect(p.x - (size - 4) / 2, p.y - 1.5, bw, 3, 1.5);
      }
      ctx.fill();
      ctx.restore();

      ctx.textBaseline = 'middle';
      if (n.kind === 'input') {
        ctx.textAlign = 'right';
        ctx.font = '500 10.5px Manrope, sans-serif';
        ctx.fillStyle = 'rgba(236, 229, 213, 0.92)';
        ctx.fillText(n.label, p.x - size - 8, p.y - 1);
        ctx.font = '500 8.5px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(154, 166, 158, 0.9)';
        ctx.fillText(v.toFixed(2), p.x - size - 8, p.y + 9);
      } else if (n.kind === 'hidden') {
        ctx.textAlign = 'center';
        ctx.font = '600 8.5px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(250, 246, 237, 0.95)';
        ctx.fillText(n.label.replace('H', ''), p.x, p.y + 0.5);
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(154, 166, 158, 0.95)';
        ctx.fillText(v.toFixed(2), p.x, p.y + size + 9);
      } else {
        ctx.textAlign = 'left';
        ctx.font = '600 10.5px Manrope, sans-serif';
        ctx.fillStyle = 'rgba(236, 229, 213, 0.94)';
        ctx.fillText(n.label, p.x + size + 8, p.y - 1);
        ctx.font = '500 8.5px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(154, 166, 158, 0.92)';
        ctx.fillText(v.toFixed(2), p.x + size + 8, p.y + 9);
      }
    }
    ctx.restore();

    pane.nodes = pos;
    pane.edges = edgesLayout;
  }

  private activePaneKey(network: NetworkDetails): 'primary' | 'compare' {
    return this.layouts.compare?.network === network ? 'compare' : 'primary';
  }

  private drawHeader(x: number, y: number, w: number, state: PaneState | null): void {
    if (!state) return;
    const ctx = this.ctx;
    const n = state.network;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.fillStyle = '#dd8d6f';
    ctx.fillText(state.label.split('').join(' '), x + 18, y + 22);
    ctx.font = 'italic 500 16px "Newsreader Variable", Georgia, serif';
    ctx.fillStyle = 'rgba(236, 229, 213, 0.95)';
    ctx.fillText(state.sublabel, x + 18, y + 40);
    // Species and counts at right.
    ctx.textAlign = 'right';
    ctx.font = 'italic 500 15px "Newsreader Variable", Georgia, serif';
    ctx.fillStyle = n.speciesColor;
    ctx.fillText(n.speciesName, x + w - 18, y + 23);
    ctx.fillStyle = 'rgba(154, 166, 158, 0.95)';
    ctx.font = '500 8.5px "JetBrains Mono", monospace';
    ctx.fillText(`${n.neuronCount} neurons · ${n.enabledConnectionCount}/${n.connectionCount} conn · ${n.sensorCount} senses`, x + w - 18, y + 40);
    ctx.restore();
  }

  private drawLegend(w: number, h: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '400 8px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    let x = 22;
    const y = h - 13;
    ctx.fillStyle = 'rgba(154, 166, 158, 0.9)';
    ctx.textAlign = 'left';
    ctx.fillText('DRAG PAN  ·  SCROLL ZOOM  ·  CLICK NODE / CONNECTION  ·  DOUBLE-CLICK RESET', x, y);
    ctx.textAlign = 'right';
    const xr = w - 20;
    ctx.font = '500 8px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(221,141,111,0.95)';
    ctx.fillText('NEGATIVE', xr - 72, y);
    ctx.fillStyle = 'rgba(136,196,181,0.95)';
    ctx.fillText('POSITIVE', xr, y);
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(136,196,181,0.95)';
    ctx.fillText('+', xr - 82, y);
    ctx.fillStyle = 'rgba(221,141,111,0.95)';
    ctx.fillText('−', xr - 156, y);
    void x;
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function sampleCubic(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, n: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
    const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    pts.push({ x, y });
  }
  return pts;
}

function sampleQuadratic(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push({ x: u * u * x0 + 2 * u * t * cx + t * t * x1, y: u * u * y0 + 2 * u * t * cy + t * t * y1 });
  }
  return pts;
}

function strokePolyline(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  ctx.stroke();
}

function pointOnPolyline(pts: { x: number; y: number }[], t: number): { x: number; y: number } {
  const f = Math.max(0, Math.min(0.9999, t)) * (pts.length - 1);
  const i = Math.floor(f);
  const local = f - i;
  const a = pts[i];
  const b = pts[Math.min(pts.length - 1, i + 1)];
  return { x: a.x + (b.x - a.x) * local, y: a.y + (b.y - a.y) * local };
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1e-6;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
