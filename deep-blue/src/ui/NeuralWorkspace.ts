import type { AnalyticsBundle, NetworkDetails, SelectedBundle, Snapshot } from '../simulation/types';
import type { AppBridge } from './appBridge';
import { escapeHtml, fmt, fmtPct } from './format';
import { icon } from './icons';
import { NeuralGraph } from './neuralGraph';
import type { NeuralSelection } from './neuralGraph';

/** Neural Networks tab: live graph, neuron/connection inspection, comparison, ancestor history. */
export class NeuralWorkspace {
  readonly root: HTMLDivElement;
  private bridge: AppBridge;
  private graph: NeuralGraph;
  private snapshot: Snapshot | null = null;
  private analytics: AnalyticsBundle | null = null;
  private selection: NeuralSelection | null = null;
  private visible = false;
  private lastRender = 0;
  private compareKey = '';
  private ancestorKey = '';
  private selectedOrgKey = '';

  constructor(parent: HTMLElement, bridge: AppBridge) {
    this.bridge = bridge;
    this.root = document.createElement('div');
    this.root.className = 'ws neural-ws';
    this.root.hidden = true;
    this.root.innerHTML = `
      <header class="ws-header neural-header">
        <div>
          <span class="eyebrow">NEUROEVOLUTION</span>
          <h1>Neural Networks</h1>
          <p>What each organism actually computes. Inputs are local senses only; outputs are continuous motor commands. Hidden→hidden edges are recurrent with a one-step delay.</p>
        </div>
        <div class="ws-actions">
          <select class="db-select compact" id="neu-compare" aria-label="Compare with another organism"><option value="">Compare: off</option></select>
          <button class="btn small subtle" id="neu-reset-view" type="button">${icon('maximize', 13)} Reset view</button>
        </div>
      </header>
      <div class="neural-layout">
        <div class="neural-main">
          <div class="neural-crumb">
            <span class="live-dot" id="neu-live-dot"></span>
            <span id="neu-crumb">No organism selected</span>
            <button class="link-btn" id="neu-back" type="button" hidden>${icon('chevronLeft', 12)} Back to live network</button>
          </div>
          <div class="neural-graph-wrap" id="neural-graph"></div>
          <div class="ancestor-panel">
            <div class="ancestor-head"><span>NETWORK HISTORY</span><small>Click an ancestor card to view its preserved genome and resting signals.</small></div>
            <div class="ancestor-strip" id="neu-ancestors"></div>
          </div>
        </div>
        <aside class="neural-aside">
          <section class="side-panel">
            <h3>${icon('cpu', 13)} Network inspector</h3>
            <div id="neu-stats"></div>
          </section>
          <section class="side-panel">
            <h3>${icon('crosshair', 13)} Selected element</h3>
            <div id="neu-element"></div>
          </section>
          <section class="side-panel">
            <h3>${icon('activity', 13)} Motor outputs</h3>
            <div id="neu-outputs"></div>
          </section>
          <section class="side-panel">
            <h3>${icon('dna', 13)} Mutation history</h3>
            <div id="neu-mutations"></div>
          </section>
        </aside>
      </div>`;
    parent.appendChild(this.root);
    this.graph = new NeuralGraph(this.root.querySelector<HTMLElement>('#neural-graph')!);
    this.graph.onSelect = (sel) => {
      this.selection = sel;
      this.graph.setSelection(sel);
      this.renderElement();
    };
    this.bind();
  }

  private bind(): void {
    const compare = this.root.querySelector<HTMLSelectElement>('#neu-compare')!;
    compare.addEventListener('change', () => {
      this.bridge.setCompare(compare.value ? Number(compare.value) : null);
    });
    this.root.querySelector('#neu-reset-view')!.addEventListener('click', () => this.graph.resetView());
    this.root.querySelector('#neu-back')!.addEventListener('click', () => this.bridge.viewAncestor(null));
    this.root.querySelector('#neu-ancestors')!.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-ancestor]');
      if (!card) return;
      const raw = card.dataset.ancestor;
      this.bridge.viewAncestor(raw === 'live' ? null : Number(raw));
      this.clearSelection();
    });
  }

  private clearSelection(): void {
    this.selection = null;
    this.graph.setSelection(null);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.hidden = !visible;
    if (visible) this.render(true);
  }

  updateSnapshot(snapshot: Snapshot, analytics: AnalyticsBundle | null): void {
    this.snapshot = snapshot;
    this.analytics = analytics;
    if (!this.visible) return;
    const now = performance.now();
    if (now - this.lastRender < 180) return;
    this.lastRender = now;
    this.render(false);
  }

  updateAnalytics(analytics: AnalyticsBundle): void {
    this.analytics = analytics;
  }

  private render(force: boolean): void {
    const snap = this.snapshot;
    const sel = snap?.selected ?? null;
    const crumb = this.root.querySelector<HTMLElement>('#neu-crumb')!;
    if (!snap || !sel) {
      this.graph.setNetworks(null, null);
      crumb.textContent = 'No living organism selected';
      this.root.querySelector<HTMLElement>('#neu-stats')!.innerHTML = `<div class="empty-state small">Select a living organism in the ocean or the Organisms tab.</div>`;
      this.root.querySelector<HTMLElement>('#neu-element')!.innerHTML = `<div class="empty-state small">No network selected.</div>`;
      this.root.querySelector<HTMLElement>('#neu-outputs')!.innerHTML = '';
      this.root.querySelector<HTMLElement>('#neu-mutations')!.innerHTML = '';
      this.root.querySelector<HTMLElement>('#neu-ancestors')!.innerHTML = '';
      this.ancestorKey = '';
      return;
    }
    const network = sel.network;
    const compare = sel.compareNetwork;
    this.graph.setNetworks(network, compare);
    const dot = this.root.querySelector<HTMLElement>('#neu-live-dot')!;
    dot.classList.toggle('ancestor', network.isAncestor);
    crumb.textContent = network.isAncestor
      ? `Preserved ancestor #${network.organismId} · Generation ${network.generation} · ${network.speciesName}`
      : `Live network · Organism #${sel.detail.id} · Generation ${sel.detail.generation} · ${network.speciesName}`;
    const back = this.root.querySelector<HTMLButtonElement>('#neu-back')!;
    back.hidden = !network.isAncestor;
    if (this.selectedOrgKey !== `${sel.detail.id}:${network.organismId}`) {
      this.selectedOrgKey = `${sel.detail.id}:${network.organismId}`;
      this.clearSelection();
    }

    // Comparison selector.
    const speciesById = new Map((this.analytics?.species ?? []).map((sp) => [sp.id, sp]));
    const options = [`<option value="">Compare: off</option>`];
    for (const o of snap.organisms) {
      if (o.id === sel.detail.id) continue;
      const sp = speciesById.get(o.speciesId);
      options.push(`<option value="${o.id}" ${compare?.organismId === o.id ? 'selected' : ''}>#${o.id} · ${escapeHtml(sp?.name ?? `Species ${o.speciesId}`)} · gen ${o.generation}</option>`);
    }
    if (compare && !snap.organisms.some((o) => o.id === compare.organismId)) {
      options.push(`<option value="${compare.organismId}" selected>#${compare.organismId} (compare)</option>`);
    }
    const optKey = `${sel.detail.id}:${compare?.organismId ?? ''}:${snap.organisms.map((o) => o.id).join(',')}`;
    const compareEl = this.root.querySelector<HTMLSelectElement>('#neu-compare')!;
    if (optKey !== this.compareKey) {
      this.compareKey = optKey;
      compareEl.innerHTML = options.join('');
    } else {
      compareEl.value = compare ? String(compare.organismId) : '';
    }

    // Ancestor strip.
    const ancestorKey = `${sel.detail.id}:${sel.ancestors.map((a) => a.organismId).join(',')}:${network.organismId}`;
    if (force || ancestorKey !== this.ancestorKey) {
      this.ancestorKey = ancestorKey;
      const cards: string[] = [];
      cards.push(`<button type="button" class="ancestor-card ${!network.isAncestor ? 'active' : ''}" data-ancestor="live">
        <span class="ancestor-tag">CURRENT · GEN ${sel.detail.generation}</span>
        <strong>#${sel.detail.id}</strong>
        <small>${network.neuronCount} neuron${network.neuronCount === 1 ? '' : 's'} · ${network.enabledConnectionCount} conn · ${network.sensorCount} senses</small>
        <em>${escapeHtml(network.speciesName)}</em>
      </button>`);
      sel.ancestors.forEach((a, idx) => {
        cards.push(`<button type="button" class="ancestor-card ${network.organismId === a.organismId ? 'active' : ''}" data-ancestor="${a.organismId}">
          <span class="ancestor-tag">${idx === 0 ? 'PARENT' : idx === 1 ? 'GRANDPARENT' : `ANCESTOR ×${idx + 1}`} · GEN ${a.generation}</span>
          <strong>#${a.organismId}</strong>
          <small>${a.neuronCount} neuron${a.neuronCount === 1 ? '' : 's'} · ${a.connectionCount} conn · ${a.sensorCount} senses</small>
          <em>${escapeHtml(a.speciesName)}</em>
        </button>`);
      });
      if (sel.ancestors.length === 0) {
        cards.push(`<div class="ancestor-empty">No preserved ancestors yet. This organism belongs to a founding generation, so there is no earlier network to compare.</div>`);
      }
      this.root.querySelector<HTMLElement>('#neu-ancestors')!.innerHTML = cards.join('');
    }

    this.renderStats(network, compare);
    this.renderElement();
    this.renderOutputs(network);
    this.renderMutations(network);
  }

  private renderStats(network: NetworkDetails, compare: NetworkDetails | null): void {
    const hiddenNodes = network.nodes.filter((n) => n.kind === 'hidden').length;
    const optional = network.optionalSensorCount;
    const disabledEdges = network.connectionCount - network.enabledConnectionCount;
    const rows = `
      <div class="kv-grid">
        <div><span>Computational neurons</span><b>${hiddenNodes}</b></div>
        <div><span>Enabled connections</span><b>${network.enabledConnectionCount}<small> / ${network.connectionCount} genes</small></b></div>
        <div><span>Disabled genes</span><b>${disabledEdges}</b></div>
        <div><span>Evolved sensors</span><b>${optional}<small> optional</small></b></div>
        <div><span>Recent reward trace</span><b>${fmt(network.lastReward, 3)}</b></div>
        <div><span>Total |learned Δw|</span><b>${fmt(network.totalLearned, 3)}</b></div>
      </div>
      <p class="micro-note">${network.isAncestor ? 'Ancestor snapshot: no live sensor inputs; values shown are resting biases and projections.' : 'Weights shown are genetic + lifetime Hebbian offset. Dashed edges carry a learned change.'}</p>`;
    const compareHtml = compare
      ? `<div class="compare-net">
          <div class="compare-head"><span>Comparison · #${compare.organismId} · Gen ${compare.generation}</span></div>
          <table class="mini-table"><thead><tr><th></th><th>Viewing</th><th>Compare</th></tr></thead><tbody>
            <tr><td>Neurons</td><td>${network.neuronCount}</td><td>${compare.neuronCount}</td></tr>
            <tr><td>Enabled conn.</td><td>${network.enabledConnectionCount}</td><td>${compare.enabledConnectionCount}</td></tr>
            <tr><td>Sensors (optional)</td><td>${network.sensorCount} (${network.optionalSensorCount})</td><td>${compare.sensorCount} (${compare.optionalSensorCount})</td></tr>
            <tr><td>Mutations</td><td>${network.mutationCount}</td><td>${compare.mutationCount}</td></tr>
          </tbody></table>
          <p class="micro-note">${escapeHtml(compare.speciesName)} · side-by-side graph on the right. Counts are not intelligence ratings.</p>
        </div>`
      : '';
    this.root.querySelector<HTMLElement>('#neu-stats')!.innerHTML = rows + compareHtml;
  }

  private renderElement(): void {
    const host = this.root.querySelector<HTMLElement>('#neu-element');
    const sel = this.snapshot?.selected;
    if (!host) return;
    if (!sel || !this.selection) {
      host.innerHTML = `<div class="empty-state small">Click a neuron or a connection in the graph to inspect its values, weights and innovation.</div>`;
      return;
    }
    const network = this.selection.network === 'compare' ? sel.compareNetwork : sel.network;
    if (!network) {
      host.innerHTML = `<div class="empty-state small">Comparison network is no longer available.</div>`;
      return;
    }
    if (this.selection.kind === 'node' && this.selection.nodeId !== undefined) {
      const node = network.nodes.find((n) => n.id === this.selection!.nodeId);
      if (!node) {
        host.innerHTML = `<div class="empty-state small">Selected node is not part of this network (it may have been removed by a mutation).</div>`;
        return;
      }
      const incoming = network.edges.filter((e) => e.to === node.id && e.enabled).length;
      const outgoing = network.edges.filter((e) => e.from === node.id && e.enabled).length;
      host.innerHTML = `
        <div class="element-head"><span class="badge ${node.kind}">${node.kind}</span><strong>${escapeHtml(node.label)}</strong><code>${escapeHtml(node.key)}</code></div>
        <div class="kv-list">
          <div><span>Current value</span><b>${fmt(node.value, 4)}</b></div>
          ${node.activation ? `<div><span>Activation function</span><b>${node.activation}</b></div>` : ''}
          ${node.bias !== undefined ? `<div><span>Bias</span><b>${fmt(node.bias, 4)}</b></div>` : ''}
          ${node.kind === 'input' ? `<div><span>Sense enabled</span><b>${node.enabled ? 'yes' : 'no'}</b></div>` : ''}
          <div><span>Enabled in / out</span><b>${incoming} / ${outgoing}</b></div>
        </div>
        ${node.kind === 'input' ? `<p class="micro-note">${node.optionalSensor ? 'Optional evolved sense.' : 'Core sense — present in every organism.'} Input range conventions are documented in Help.</p>` : ''}`;
    } else if (this.selection.kind === 'edge' && this.selection.edgeInnovation !== undefined) {
      const edge = network.edges.find((e) => e.innovation === this.selection!.edgeInnovation);
      if (!edge) {
        host.innerHTML = `<div class="empty-state small">Selected connection is not part of this network (it may have been removed by a mutation).</div>`;
        return;
      }
      const fromNode = network.nodes.find((n) => n.id === edge.from);
      const toNode = network.nodes.find((n) => n.id === edge.to);
      host.innerHTML = `
        <div class="element-head"><span class="badge ${edge.recurrent ? 'hidden' : 'edge'}">${edge.recurrent ? 'recurrent' : 'feedforward'}</span><strong>${escapeHtml(fromNode?.label ?? `#${edge.from}`)} → ${escapeHtml(toNode?.label ?? `#${edge.to}`)}</strong><code>innov ${edge.innovation}</code></div>
        <div class="kv-list">
          <div><span>Genetic weight</span><b class="${edge.weight >= 0 ? 'pos' : 'neg'}">${edge.weight >= 0 ? '+' : ''}${fmt(edge.weight, 4)}</b></div>
          <div><span>Learned offset (Hebbian)</span><b class="${edge.learned >= 0 ? 'pos' : 'neg'}">${edge.learned >= 0 ? '+' : ''}${fmt(edge.learned, 4)}</b></div>
          <div><span>Effective weight</span><b>${fmt(edge.effectiveWeight, 4)}</b></div>
          <div><span>Signal (w · pre · post)</span><b>${fmt(edge.signal, 4)}</b></div>
          <div><span>Gene enabled</span><b>${edge.enabled ? 'yes' : 'no (disabled by mutation)'}</b></div>
        </div>
        <p class="micro-note">${edge.recurrent ? 'Hidden→hidden edges use the previous step’s activation, so recurrent loops are always bounded and deterministic.' : 'Feedforward edge (instantaneous within a step).'} Positive weights are teal; negative weights are rose.</p>`;
    }
  }

  private renderOutputs(network: NetworkDetails): void {
    const host = this.root.querySelector<HTMLElement>('#neu-outputs');
    if (!host) return;
    host.innerHTML =
      (network.isAncestor ? `<p class="micro-note">Resting projection values for this ancestor snapshot.</p>` : '') +
      network.outputs
        .map((o) => {
          const pct = o.key === 'stroke' || o.key === 'burst' ? o.value * 100 : (o.value * 0.5 + 0.5) * 100;
          return `<div class="output-row"><span>${o.label}</span><div class="bar thin"><span class="bar-fill out-${o.key}" style="width:${Math.max(0, Math.min(100, pct))}%"></span></div><b>${fmt(o.value, 2)}</b></div>`;
        })
        .join('') + `<p class="micro-note">Learning trace: reward ${fmt(network.lastReward, 3)} · Hebbian offset ${fmt(network.totalLearned, 3)}</p>`;
  }

  private renderMutations(network: NetworkDetails): void {
    const host = this.root.querySelector<HTMLElement>('#neu-mutations');
    if (!host) return;
    const notes = network.mutationHistory.length ? network.mutationHistory : ['Founder genome — no mutation events'];
    host.innerHTML =
      `<div class="micro-note">Genome G-${network.genomeId} · mutation count ${network.mutationCount}</div>` +
      notes.map((n) => `<div class="mutation-item">${icon('gitBranch', 11)}<span>${escapeHtml(n)}</span></div>`).join('');
  }
}
