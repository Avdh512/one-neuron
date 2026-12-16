import type { AnalyticsBundle, OrganismRenderState, Snapshot } from '../simulation/types';
import type { AppBridge } from './appBridge';
import { escapeHtml, fmt, fmtInt, fmtPct } from './format';
import { icon } from './icons';

type OrgFilter = 'all' | 'prey' | 'predator' | 'juvenile' | 'complex';
type OrgSort = 'fitness' | 'age' | 'energy' | 'speed' | 'neurons' | 'id';

/** Organisms tab: filterable, sortable table of every living organism. */
export class OrganismsWorkspace {
  readonly root: HTMLDivElement;
  private bridge: AppBridge;
  private snapshot: Snapshot | null = null;
  private analytics: AnalyticsBundle | null = null;
  private filter: OrgFilter = 'all';
  private sort: OrgSort = 'fitness';
  private query = '';
  private lastRender = 0;
  private visible = false;

  constructor(parent: HTMLElement, bridge: AppBridge) {
    this.bridge = bridge;
    this.root = document.createElement('div');
    this.root.className = 'ws organisms-ws';
    this.root.hidden = true;
    this.root.innerHTML = `
      <header class="ws-header">
        <div>
          <span class="eyebrow">POPULATION</span>
          <h1>Organisms</h1>
          <p>Every living body in the water column. Each row is an individual with its own genome, neural network and measured history.</p>
        </div>
        <div class="ws-actions"><span class="pill live" id="org-count"><i></i>0 living</span></div>
      </header>
      <div class="stat-grid six" id="org-stats"></div>
      <div class="ws-toolbar">
        <div class="search-box">${icon('search', 15)}<input id="org-search" type="search" placeholder="Search ID, species, role…" autocomplete="off" /></div>
        <div class="filter-chips" id="org-filters">
          <button type="button" data-filter="all" class="active">All</button>
          <button type="button" data-filter="prey">Prey</button>
          <button type="button" data-filter="predator">Predators</button>
          <button type="button" data-filter="juvenile">Juveniles &lt; 18 s</button>
          <button type="button" data-filter="complex">≥ 2 neurons</button>
        </div>
        <select class="db-select compact" id="org-sort" aria-label="Sort organisms">
          <option value="fitness">Sort: Fitness</option>
          <option value="age">Sort: Age</option>
          <option value="energy">Sort: Energy</option>
          <option value="speed">Sort: Speed</option>
          <option value="neurons">Sort: Neurons</option>
          <option value="id">Sort: ID</option>
        </select>
      </div>
      <div class="table-wrap panel">
        <table class="db-table org-table">
          <thead><tr>
            <th>ID</th><th>Species</th><th>Gen</th><th>Age</th><th>Energy</th><th>Fitness</th><th>Speed</th><th>Neurons</th><th>Senses</th><th>Role</th><th class="right">Actions</th>
          </tr></thead>
          <tbody id="org-tbody"></tbody>
        </table>
        <div class="empty-state" id="org-empty" hidden></div>
      </div>`;
    parent.appendChild(this.root);
    this.bind();
  }

  private bind(): void {
    this.root.querySelector('#org-search')!.addEventListener('input', (e) => {
      this.query = (e.target as HTMLInputElement).value.trim().toLowerCase();
      this.renderTable();
    });
    this.root.querySelector('#org-filters')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-filter]');
      if (!btn) return;
      this.filter = btn.dataset.filter as OrgFilter;
      this.root.querySelectorAll('#org-filters button').forEach((b) => b.classList.toggle('active', b === btn));
      this.renderTable();
    });
    const sort = this.root.querySelector<HTMLSelectElement>('#org-sort')!;
    sort.addEventListener('change', () => {
      this.sort = sort.value as OrgSort;
      this.renderTable();
    });
    this.root.querySelector('#org-tbody')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (!btn) return;
      const id = Number(btn.dataset.id);
      if (btn.dataset.act === 'inspect') this.bridge.inspectInOcean(id);
      else if (btn.dataset.act === 'neural') {
        this.bridge.selectOrganism(id);
        this.bridge.setTab('neural');
      }
    });
    this.root.querySelector('#org-empty')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-reseed]');
      if (btn) this.bridge.addPrimitiveFounders(12);
    });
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
    if (now - this.lastRender < 450) return;
    this.lastRender = now;
    this.render(false);
  }

  updateAnalytics(analytics: AnalyticsBundle): void {
    this.analytics = analytics;
  }

  private render(force: boolean): void {
    const snap = this.snapshot;
    if (!snap) return;
    void force;
    const s = snap.summary;
    const count = this.root.querySelector<HTMLElement>('#org-count');
    if (count) count.innerHTML = `<i></i>${s.population} living`;
    const stats = this.root.querySelector<HTMLElement>('#org-stats');
    if (stats) {
      const cards: [string, string, string][] = [
        ['Living organisms', fmtInt(s.population), `${s.births} births · ${s.deaths} deaths`],
        ['Species', `${s.speciesCount}`, `${s.extinctSpecies} extinct of ${s.speciesEver} ever`],
        ['Neural complexity', fmt(s.avgNeurons, 2), `max ${s.maxNeurons} neurons · ${fmt(s.avgConnections, 1)} conn`],
        ['Mean swimming speed', `${fmt(s.avgSpeed, 2)} m/s`, `max ${fmt(s.maxSpeed, 2)} m/s`],
        ['Mean energy reserve', fmtPct(s.avgEnergy, 0), `mean fitness ${fmt(s.avgFitness, 1)}`],
        ['Food stock', `${fmtInt(s.foodStock)}`, `${s.foodPatches} active patches`],
      ];
      stats.innerHTML = cards
        .map(([label, value, sub]) => `<div class="stat-card"><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>`)
        .join('');
    }
    this.renderTable();
  }

  private renderTable(): void {
    const snap = this.snapshot;
    const tbody = this.root.querySelector<HTMLElement>('#org-tbody');
    const empty = this.root.querySelector<HTMLElement>('#org-empty');
    if (!snap || !tbody || !empty) return;
    if (snap.summary.population === 0) {
      tbody.innerHTML = '';
      empty.hidden = false;
      empty.innerHTML = `<div class="empty-icon">${icon('alert', 24)}</div><h3>The ocean is empty</h3><p>No living organisms remain. This is an allowed outcome — the ecosystem collapsed. You can inspect the event log, change conditions, reset the experiment, or introduce a fresh batch of primitive one-neuron founders.</p><button class="btn primary" type="button" data-reseed="12">${icon('plus', 14)} Re-seed 12 primitive founders</button>`;
      return;
    }
    empty.hidden = true;
    const speciesById = new Map((this.analytics?.species ?? []).map((sp) => [sp.id, sp]));
    const q = this.query;
    const list = snap.organisms.filter((o) => {
      if (this.filter === 'prey' && o.role !== 'prey') return false;
      if (this.filter === 'predator' && o.role !== 'predator') return false;
      if (this.filter === 'juvenile' && o.age >= 18) return false;
      if (this.filter === 'complex' && o.neuronCount < 2) return false;
      if (q) {
        const spName = speciesById.get(o.speciesId)?.name.toLowerCase() ?? '';
        if (!`#${o.id} ${o.id} ${o.role} ${spName} ${o.generation}`.includes(q)) return false;
      }
      return true;
    });
    list.sort((a, b) => {
      switch (this.sort) {
        case 'age': return b.age - a.age;
        case 'energy': return b.energyRatio - a.energyRatio;
        case 'speed': return b.speed - a.speed;
        case 'neurons': return b.neuronCount - a.neuronCount || b.connectionCount - a.connectionCount;
        case 'id': return a.id - b.id;
        case 'fitness':
        default: return b.fitness - a.fitness;
      }
    });
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11"><div class="empty-state small">No living organisms match these filters.</div></td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map((o) => {
        const sp = speciesById.get(o.speciesId);
        const name = sp?.name ?? `Species #${o.speciesId}`;
        const color = sp?.color ?? o.speciesColor;
        const energyPct = Math.max(0, Math.min(100, o.energyRatio * 100));
        return `<tr data-id="${o.id}">
          <td class="mono strong">#${o.id}</td>
          <td><span class="sp-cell"><i class="species-dot" style="background:${color}"></i>${escapeHtml(name)}</span></td>
          <td class="mono">${o.generation}</td>
          <td class="mono">${fmt(o.age, 0)} s</td>
          <td><div class="cell-bar"><div class="bar thin"><span class="bar-fill energy" style="width:${energyPct}%"></span></div><span class="mono">${Math.round(energyPct)}%</span></div></td>
          <td class="mono strong">${fmt(o.fitness, 1)}</td>
          <td class="mono">${fmt(o.speed, 2)} m/s</td>
          <td class="mono">${o.neuronCount}<small class="dim"> · ${o.connectionCount} c</small></td>
          <td class="mono">${o.sensorCount}</td>
          <td><span class="badge ${o.role}">${o.role}</span></td>
          <td class="right nowrap">
            <button class="btn tiny" type="button" data-act="inspect" data-id="${o.id}" title="Inspect in 3D ocean">${icon('eye', 12)} Inspect</button>
            <button class="btn tiny subtle" type="button" data-act="neural" data-id="${o.id}" title="Open neural visualizer">${icon('network', 12)} Net</button>
          </td>
        </tr>`;
      })
      .join('');
    void this.bucket;
  }

  private bucket: OrganismRenderState | null = null;
}
