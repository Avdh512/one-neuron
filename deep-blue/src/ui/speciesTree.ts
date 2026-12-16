import type { SpeciesSummary } from '../simulation/types';

interface TreeNode {
  sp: SpeciesSummary;
  children: TreeNode[];
  leaf: number;
  x: number;
  y: number;
}

/**
 * Branching species phylogeny. X = generation of origin, Y = tree topology.
 * Extinct lineages remain visible as hollow nodes; living species glow in their
 * lineage colour. Click a node to select that species.
 */
export class SpeciesTree {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;
  private species: SpeciesSummary[] = [];
  private selectedId: number | null = null;
  private hoverId: number | null = null;
  private positions = new Map<number, { x: number; y: number; node: TreeNode }>();
  private nodes: TreeNode[] = [];
  private maxGen = 1;
  private width = 600;
  private height = 300;
  private resizeObserver: ResizeObserver;
  private raf = 0;
  private dirty = true;
  private rowHeight = 24;
  onSelect: ((id: number) => void) | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'species-tree-canvas';
    this.canvas.setAttribute('aria-label', 'Branching evolutionary tree of species. Click a node to inspect a species.');
    container.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
      this.dirty = true;
    });
    this.resizeObserver.observe(container);
    this.resize();
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerleave', () => {
      this.hoverId = null;
      this.dirty = true;
    });
    this.loop();
  }

  private resize(): void {
    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(200, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setData(species: SpeciesSummary[], selectedId: number | null, maxGen: number): void {
    this.species = species;
    this.selectedId = selectedId;
    this.maxGen = Math.max(1, maxGen, ...species.map((s) => s.originGeneration));
    this.computeLayout();
    this.dirty = true;
  }

  private computeLayout(): void {
    const list = this.species;
    const byId = new Map(list.map((s) => [s.id, s]));
    const nodeById = new Map<number, TreeNode>();
    for (const sp of list) nodeById.set(sp.id, { sp, children: [], leaf: 0, x: 0, y: 0 });
    const roots: TreeNode[] = [];
    for (const sp of list) {
      const node = nodeById.get(sp.id)!;
      const parent = sp.parentSpeciesId != null ? nodeById.get(sp.parentSpeciesId) : undefined;
      if (parent && parent !== node) parent.children.push(node);
      else roots.push(node);
    }
    roots.sort((a, b) => a.sp.originTime - b.sp.originTime || a.sp.id - b.sp.id);
    for (const n of nodeById.values()) n.children.sort((a, b) => a.sp.originTime - b.sp.originTime || a.sp.id - b.sp.id);

    let nextLeaf = 0;
    const visiting = new Set<number>();
    const assign = (n: TreeNode): number => {
      if (visiting.has(n.sp.id)) return (n.leaf = nextLeaf++);
      visiting.add(n.sp.id);
      if (n.children.length === 0) {
        n.leaf = nextLeaf++;
      } else {
        let sum = 0;
        for (const c of n.children) sum += assign(c);
        n.leaf = sum / n.children.length;
      }
      visiting.delete(n.sp.id);
      return n.leaf;
    };
    for (const r of roots) assign(r);
    this.nodes = roots;
    const leaves = Math.max(1, nextLeaf);
    const padL = 34;
    const padR = 26;
    const padT = 22;
    const padB = 54;
    const w = this.width;
    const h = this.height;
    const rowH = Math.max(18, Math.min(54, (h - padT - padB) / Math.max(1, leaves - 1)));
    this.rowHeight = rowH;
    const totalH = rowH * (leaves - 1);
    const top = padT + Math.max(0, (h - padT - padB - totalH) / 2);

    const xScale = (gen: number): number => {
      const t = Math.sqrt(Math.max(0, Math.min(1, gen / this.maxGen)));
      return padL + t * (w - padL - padR - 130);
    };
    const place = (n: TreeNode): void => {
      n.x = xScale(n.sp.originGeneration);
      n.y = top + n.leaf * rowH;
      this.positions.set(n.sp.id, { x: n.x, y: n.y, node: n });
      for (const c of n.children) place(c);
    };
    this.positions.clear();
    for (const r of roots) place(r);
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.canvas.offsetParent === null) return;
    if (this.dirty) {
      this.dirty = false;
      this.render();
    }
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
  }

  private hit(x: number, y: number): number | null {
    let best: { id: number; d: number } | null = null;
    for (const [id, p] of this.positions) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < 20 && (!best || d < best.d)) best = { id, d };
    }
    return best?.id ?? null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const id = this.hit(e.clientX - rect.left, e.clientY - rect.top);
    if (id !== null) this.onSelect?.(id);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const id = this.hit(e.clientX - rect.left, e.clientY - rect.top);
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.dirty = true;
      this.canvas.classList.toggle('hover-node', id !== null);
    }
  };

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);
    const padL = 34;
    const axisY = h - 38;

    // Axis grid and ticks.
    ctx.save();
    ctx.strokeStyle = 'rgba(236, 229, 213, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, 10);
    ctx.lineTo(padL, axisY);
    ctx.lineTo(w - 18, axisY);
    ctx.stroke();
    const ticks = Math.min(this.maxGen, 6);
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(236, 229, 213, 0.62)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i <= ticks; i++) {
      const gen = (this.maxGen * i) / ticks;
      const label = Number.isInteger(gen) ? `${gen}` : gen.toFixed(1);
      const x = padL + Math.sqrt(gen / this.maxGen) * (w - padL - 26 - 130);
      ctx.fillText(label, x, axisY + 5);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(154, 166, 158, 0.9)';
    ctx.fillText('generation of origin', padL, h - 13);
    ctx.textAlign = 'right';
    ctx.fillText('line thickness = living population', w - 18, h - 13);
    ctx.restore();

    // Links.
    const drawLinks = (n: TreeNode): void => {
      for (const c of n.children) {
        ctx.save();
        ctx.beginPath();
        const dx = Math.max(24, (c.x - n.x) * 0.5);
        ctx.moveTo(n.x, n.y);
        ctx.bezierCurveTo(n.x + dx, n.y, c.x - dx, c.y, c.x, c.y);
        ctx.strokeStyle = c.sp.extinct ? 'rgba(154, 166, 158, 0.42)' : hexA(c.sp.color, 0.7);
        ctx.lineWidth = c.sp.extinct ? 1.2 : 1.8;
        if (c.sp.extinct) ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.restore();
        drawLinks(c);
      }
    };
    for (const r of this.nodes) drawLinks(r);

    // Nodes.
    const living = this.species.filter((s) => !s.extinct).length;
    for (const n of this.nodes) {
      const visit = (node: TreeNode): void => {
        const sp = node.sp;
        const selected = sp.id === this.selectedId;
        const hovered = sp.id === this.hoverId;
        const r = sp.extinct ? 5 : Math.max(6, Math.min(12, 6.5 + Math.sqrt(sp.population) * 0.9));
        ctx.save();
        if (!sp.extinct) {
          ctx.shadowColor = hexA(sp.color, 0.55);
          ctx.shadowBlur = selected ? 12 : 5;
        }
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        if (sp.extinct) {
          ctx.fillStyle = 'rgba(18, 34, 37, 0.96)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(154, 166, 158, 0.65)';
          ctx.lineWidth = 1.4;
        } else {
          ctx.fillStyle = sp.color;
          ctx.fill();
          ctx.strokeStyle = selected || hovered ? '#f2ead9' : 'rgba(12, 23, 25, 0.95)';
          ctx.lineWidth = selected ? 2.4 : 1.6;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
        if (selected) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, r + 6, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(236, 229, 213, 0.42)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        if (sp.extinct) {
          // Extinction cross.
          ctx.strokeStyle = 'rgba(221, 141, 111, 0.85)';
          ctx.lineWidth = 1.2;
          const k = 2.6;
          ctx.beginPath();
          ctx.moveTo(node.x - k, node.y - k);
          ctx.lineTo(node.x + k, node.y + k);
          ctx.moveTo(node.x + k, node.y - k);
          ctx.lineTo(node.x - k, node.y + k);
          ctx.stroke();
        }
        // Labels for living, hovered or selected species. When the tree is
        // dense (compact drawer layout), only the active node keeps its label
        // so text never collides; the browser table lists every species.
        const showAllLabels = this.rowHeight >= 28 && living <= 18;
        if (selected || hovered || (!sp.extinct && showAllLabels)) {
          const label = sp.name;
          const sub = sp.extinct ? `extinct · gen ${sp.originGeneration}` : `n=${sp.population} · gen ${sp.originGeneration}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = `${selected || hovered ? 600 : 500} 10.5px Manrope, sans-serif`;
          ctx.fillStyle = selected || hovered ? '#f3ecdf' : sp.extinct ? 'rgba(154, 166, 158, 0.62)' : 'rgba(236, 229, 213, 0.92)';
          ctx.fillText(label, node.x + r + 8, node.y - 5);
          ctx.font = '500 8.5px "JetBrains Mono", monospace';
          ctx.fillStyle = sp.extinct ? 'rgba(154, 166, 158, 0.55)' : 'rgba(154, 166, 158, 0.88)';
          ctx.fillText(sub, node.x + r + 8, node.y + 7);
        }
        ctx.restore();
        for (const c of node.children) visit(c);
      };
      visit(n);
    }
  }
}

function hexA(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
