import type { AnalyticsBundle, Snapshot, SpeciesSummary } from '../simulation/types';
import type { AppBridge } from './appBridge';
import { escapeHtml, fmt, fmtPct, fmtTime } from './format';
import { icon } from './icons';
import { SpeciesTree } from './speciesTree';

type SpeciesFilter = 'all' | 'living' | 'extinct';

const TRAIT_BARS: { key: string; label: string; max: number; fmt: (v: number) => string }[] = [
  { key: 'length', label: 'Body length', max: 1.6, fmt: (v) => `${v.toFixed(2)} m` },
  { key: 'appendageCount', label: 'Appendages', max: 8, fmt: (v) => v.toFixed(1) },
  { key: 'tailSize', label: 'Tail muscle', max: 1, fmt: (v) => v.toFixed(2) },
  { key: 'finSize', label: 'Fin area', max: 1, fmt: (v) => v.toFixed(2) },
  { key: 'undulation', label: 'Undulatory drive', max: 1, fmt: (v) => v.toFixed(2) },
  { key: 'maxSpeed', label: 'Muscle power trait', max: 4.4, fmt: (v) => `×${v.toFixed(2)}` },
  { key: 'energyEfficiency', label: 'Assimilation efficiency', max: 1.5, fmt: (v) => `×${v.toFixed(2)}` },
  { key: 'metabolicRate', label: 'Metabolic rate', max: 1.5, fmt: (v) => `×${v.toFixed(2)}` },
  { key: 'camouflage', label: 'Camouflage', max: 1, fmt: (v) => v.toFixed(2) },
  { key: 'pressureTolerance', label: 'Pressure tolerance', max: 1, fmt: (v) => v.toFixed(2) },
  { key: 'temperatureTolerance', label: 'Thermal tolerance', max: 1, fmt: (v) => v.toFixed(2) },
  { key: 'predation', label: 'Predatory apparatus', max: 1, fmt: (v) => v.toFixed(2) },
];

/** Species tab: phylogenetic tree, species browser, traits, side-by-side species comparison. */
export class SpeciesWorkspace {
  readonly root: HTMLDivElement;
  private bridge: AppBridge;
  private tree: SpeciesTree;
  private analytics: AnalyticsBundle | null = null;
  private snapshot: Snapshot | null = null;
  private selectedId: number | null = null;
  private compareId: number | null = null;
  private filter: SpeciesFilter = 'all';
  private query = '';
  private visible = false;

  constructor(parent: HTMLElement, bridge: AppBridge) {
    this.bridge = bridge;
    this.root = document.createElement('div');
    this.root.className = 'ws species-ws';
    this.root.hidden = true;
    this.root.innerHTML = `
      <header class="ws-header">
        <div>
          <span class="eyebrow">LINEAGES</span>
          <h1>Species &amp; Lineage Explorer</h1>
          <p>Species are grouped by genomic compatibility across neural wiring, activation functions, evolved senses and morphology. Names are neutral labels — neural size is never treated as an intelligence rating.</p>
        </div>
        <div class="ws-actions"><span class="pill" id="sp-living-pill">0 living</span><span class="pill muted" id="sp-extinct-pill">0 extinct</span></div>
      </header>
      <div class="species-layout">
        <div class="species-main">
          <section class="panel tree-panel">
            <div class="panel-head">
              <div><span class="eyebrow">PHYLOGENY</span><h3>Branching evolutionary tree</h3></div>
              <span class="panel-note">X = generation of origin · Y = lineage topology · click any node</span>
            </div>
            <div class="species-tree" id="species-tree"></div>
          </section>
          <section class="panel table-panel">
            <div class="panel-head">
              <div><span class="eyebrow">BROWSER</span><h3>All species</h3></div>
              <div class="panel-tools">
                <div class="search-box small">${icon('search', 14)}<input id="sp-search" type="search" placeholder="Search species…" autocomplete="off" /></div>
                <div class="filter-chips" id="sp-filters">
                  <button type="button" data-filter="all" class="active">All</button>
                  <button type="button" data-filter="living">Living</button>
                  <button type="button" data-filter="extinct">Extinct</button>
                </div>
              </div>
            </div>
            <div class="table-wrap species-table-wrap">
              <table class="db-table species-table">
                <thead><tr>
                  <th>Species</th><th>Status</th><th>Pop.</th><th>Origin gen</th><th>Avg fitness</th><th>Best fitness</th><th>Avg neurons</th><th>Avg speed</th><th>Avg mass</th><th>Sensors</th><th>Role</th>
                </tr></thead>
                <tbody id="sp-tbody"></tbody>
              </table>
            </div>
          </section>
        </div>
        <aside class="species-aside" id="sp-aside"></aside>
      </div>`;
    parent.appendChild(this.root);
    this.tree = new SpeciesTree(this.root.querySelector<HTMLElement>('#species-tree')!);
    this.tree.onSelect = (id) => {
      this.selectedId = id;
      this.render();
    };
    this.bind();
  }

  private bind(): void {
    this.root.querySelector('#sp-search')!.addEventListener('input', (e) => {
      this.query = (e.target as HTMLInputElement).value.trim().toLowerCase();
      this.renderTable();
    });
    this.root.querySelector('#sp-filters')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-filter]');
      if (!btn) return;
      this.filter = btn.dataset.filter as SpeciesFilter;
      this.root.querySelectorAll('#sp-filters button').forEach((b) => b.classList.toggle('active', b === btn));
      this.renderTable();
    });
    const tbody = this.root.querySelector<HTMLElement>('#sp-tbody')!;
    tbody.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-id]');
      if (!row) return;
      this.selectedId = Number(row.dataset.id);
      this.render();
    });
    const aside = this.root.querySelector<HTMLElement>('#sp-aside')!;
    aside.addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement;
      if (sel.id === 'sp-compare') {
        this.compareId = sel.value ? Number(sel.value) : null;
        this.renderAside();
      }
    });
    aside.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (!btn) return;
      const sp = this.analytics?.species.find((s) => s.id === this.selectedId);
      if (!sp) return;
      if (btn.dataset.act === 'inspect-representative') {
        const target = this.snapshot?.organisms.find((o) => o.speciesId === sp.id);
        if (target) this.bridge.inspectInOcean(target.id);
        else this.bridge.notify('This species has no living representative.', 'warn');
      }
    });
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.hidden = !visible;
    if (visible) this.render();
  }

  updateSnapshot(snapshot: Snapshot): void {
    this.snapshot = snapshot;
  }

  updateAnalytics(analytics: AnalyticsBundle): void {
    this.analytics = analytics;
    if (this.visible) this.render();
  }

  private render(): void {
    const a = this.analytics;
    if (!a) return;
    const species = a.species;
    const living = species.filter((s) => !s.extinct).length;
    const extinct = species.length - living;
    const set = (id: string, text: string) => {
      const el = this.root.querySelector<HTMLElement>(`#${id}`);
      if (el) el.textContent = text;
    };
    set('sp-living-pill', `${living} living`);
    set('sp-extinct-pill', `${extinct} extinct`);
    if (species.length === 0) {
      this.root.querySelector<HTMLElement>('#sp-aside')!.innerHTML = `<div class="empty-state">No species recorded yet.</div>`;
      this.root.querySelector<HTMLElement>('#sp-tbody')!.innerHTML = `<tr><td colspan="11"><div class="empty-state small">No species recorded yet.</div></td></tr>`;
      return;
    }
    const selected = species.find((s) => s.id === this.selectedId) ?? this.defaultSpecies(species);
    this.selectedId = selected.id;
    if (this.compareId === selected.id || (this.compareId !== null && !species.some((s) => s.id === this.compareId))) {
      this.compareId = null;
    }
    this.tree.setData(species, selected.id, this.snapshot?.maxGeneration ?? a.history[a.history.length - 1]?.generation ?? 1);
    this.renderTable();
    this.renderAside();
  }

  private defaultSpecies(species: SpeciesSummary[]): SpeciesSummary {
    const living = species.filter((s) => !s.extinct);
    const pool = living.length ? living : species;
    return [...pool].sort((x, y) => y.population - x.population || y.originTime - x.originTime)[0];
  }

  private renderTable(): void {
    const a = this.analytics;
    const tbody = this.root.querySelector<HTMLElement>('#sp-tbody');
    if (!a || !tbody) return;
    const q = this.query;
    const list = a.species.filter((sp) => {
      if (this.filter === 'living' && sp.extinct) return false;
      if (this.filter === 'extinct' && !sp.extinct) return false;
      if (q && !`${sp.name} ${sp.id} ${sp.role} ${sp.parentSpeciesId ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11"><div class="empty-state small">No species match this filter.</div></td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map((sp) => {
        return `<tr data-id="${sp.id}" class="${sp.id === this.selectedId ? 'selected' : ''} ${sp.extinct ? 'muted-row' : ''}">
          <td><span class="sp-cell"><i class="species-dot" style="background:${sp.extinct ? '#6d7f88' : sp.color}"></i><span><strong>${escapeHtml(sp.name)}</strong><small class="dim">#${sp.id}</small></span></span></td>
          <td><span class="badge ${sp.extinct ? 'extinct' : 'living'}">${sp.extinct ? 'Extinct' : 'Living'}</span></td>
          <td class="mono strong">${sp.population}</td>
          <td class="mono">${sp.originGeneration}</td>
          <td class="mono">${fmt(sp.avgFitness, 1)}</td>
          <td class="mono">${fmt(sp.bestFitness, 1)}</td>
          <td class="mono">${fmt(sp.avgNeurons, 2)}</td>
          <td class="mono">${fmt(sp.avgSpeed, 2)} m/s</td>
          <td class="mono">${fmt(sp.avgMass, 2)} kg</td>
          <td class="mono">${fmt(sp.avgSensors, 1)}</td>
          <td><span class="badge ${sp.role}">${sp.role}</span></td>
        </tr>`;
      })
      .join('');
  }

  private renderAside(): void {
    const aside = this.root.querySelector<HTMLElement>('#sp-aside');
    const a = this.analytics;
    if (!aside || !a) return;
    const sp = a.species.find((s) => s.id === this.selectedId);
    if (!sp) return;
    const byId = new Map(a.species.map((s) => [s.id, s]));
    const parent = sp.parentSpeciesId != null ? byId.get(sp.parentSpeciesId) : null;
    const compare = this.compareId != null ? byId.get(this.compareId) ?? null : null;
    const compareOptions = [`<option value="">Compare with another species…</option>`]
      .concat(a.species.filter((s) => s.id !== sp.id).map((s) => `<option value="${s.id}" ${s.id === compare?.id ? 'selected' : ''}>${escapeHtml(s.name)}${s.extinct ? ' (extinct)' : ` · n=${s.population}`}</option>`))
      .join('');
    const traits = TRAIT_BARS.map((t) => {
      const value = sp.traits[t.key] ?? 0;
      const pct = Math.max(0, Math.min(100, (value / t.max) * 100));
      return `<div class="trait-bar-row"><span>${t.label}</span><div class="bar thin"><span class="bar-fill trait" style="width:${pct}%"></span></div><b>${t.fmt(value)}</b></div>`;
    }).join('');
    const cmpRows: [string, string, string][] = compare
      ? [
          ['Population', `${compare.population}`, `${sp.population}`],
          ['Average neurons', fmt(compare.avgNeurons, 2), fmt(sp.avgNeurons, 2)],
          ['Average connections', fmt(compare.avgConnections, 1), fmt(sp.avgConnections, 1)],
          ['Average sensors', fmt(compare.avgSensors, 1), fmt(sp.avgSensors, 1)],
          ['Average speed', `${fmt(compare.avgSpeed, 2)} m/s`, `${fmt(sp.avgSpeed, 2)} m/s`],
          ['Average mass', `${fmt(compare.avgMass, 2)} kg`, `${fmt(sp.avgMass, 2)} kg`],
          ['Avg / best fitness', `${fmt(compare.avgFitness, 1)} / ${fmt(compare.bestFitness, 1)}`, `${fmt(sp.avgFitness, 1)} / ${fmt(sp.bestFitness, 1)}`],
          ['Morphological diversity', fmt(compare.diversity, 3), fmt(sp.diversity, 3)],
          ['Origin generation', `${compare.originGeneration}`, `${sp.originGeneration}`],
          ['Status', compare.extinct ? 'Extinct' : 'Living', sp.extinct ? 'Extinct' : 'Living'],
        ]
      : [];
    const compareHtml = compare
      ? `<div class="compare-block">
          <div class="compare-title"><span class="species-dot" style="background:${compare.color}"></span><strong>${escapeHtml(compare.name)}</strong><span class="vs">vs</span><span class="species-dot" style="background:${sp.color}"></span><strong>${escapeHtml(sp.name)}</strong></div>
          <table class="mini-table"><thead><tr><th>Metric</th><th>${escapeHtml(compare.name.split(' ')[0])}</th><th>${escapeHtml(sp.name.split(' ')[0])}</th></tr></thead><tbody>
            ${cmpRows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="strong">${r[2]}</td></tr>`).join('')}
          </tbody></table>
        </div>`
      : '';
    aside.innerHTML = `
      <div class="sp-detail-head">
        <div>
          <span class="eyebrow">SPECIES PROFILE</span>
          <h2><span class="species-dot" style="background:${sp.extinct ? '#6d7f88' : sp.color}"></span>${escapeHtml(sp.name)}</h2>
          <div class="badges"><span class="badge ${sp.role}">${sp.role}</span><span class="badge ${sp.extinct ? 'extinct' : 'living'}">${sp.extinct ? 'Extinct' : 'Living'}</span><span class="badge ghost">Species #${sp.id}</span></div>
        </div>
      </div>
      <div class="sp-metrics">
        <div><span>Living population</span><strong>${sp.population}</strong><small>peak ${sp.peakPopulation}</small></div>
        <div><span>Average fitness</span><strong>${fmt(sp.avgFitness, 1)}</strong><small>best ${fmt(sp.bestFitness, 1)}</small></div>
        <div><span>Average neurons</span><strong>${fmt(sp.avgNeurons, 2)}</strong><small>${fmt(sp.avgConnections, 1)} connections</small></div>
        <div><span>Average speed</span><strong>${fmt(sp.avgSpeed, 2)}</strong><small>m/s · ${fmt(sp.avgMass, 2)} kg</small></div>
      </div>
      ${!sp.extinct ? `<button class="btn full subtle" type="button" data-act="inspect-representative">${icon('eye', 14)} Inspect first living member</button>` : ''}
      <section class="side-panel">
        <h3>Origin &amp; history</h3>
        <div class="kv-list">
          <div><span>Parent species</span><b>${parent ? escapeHtml(parent.name) : 'None — founding lineage'}</b></div>
          <div><span>Origin generation</span><b>${sp.originGeneration}</b></div>
          <div><span>Origin time</span><b>${fmtTime(sp.originTime)}</b></div>
          <div><span>Founder organism</span><b>#${sp.originOrganismId}</b></div>
          <div><span>Births recorded</span><b>${sp.totalBirths}</b></div>
          <div><span>Peak population</span><b>${sp.peakPopulation}</b></div>
          <div><span>Extinction</span><b>${sp.extinct && sp.extinctTime != null ? `t=${fmtTime(sp.extinctTime)} · gen ${sp.extinctGeneration ?? '—'}` : '—'}</b></div>
          <div><span>Within-species diversity</span><b>${fmt(sp.diversity, 3)} RMS</b></div>
        </div>
      </section>
      <section class="side-panel">
        <h3>Side-by-side comparison</h3>
        <select class="db-select" id="sp-compare">${compareOptions}</select>
        ${compareHtml}
      </section>
      <section class="side-panel">
        <h3>Average evolved traits</h3>
        <div class="trait-bars">${traits}</div>
        <p class="micro-note">Trait bars show averages across living members. Neural size is not an intelligence label.</p>
      </section>`;
  }
}
