import { EVENT_INFO, MODE_BY_ID, MODE_INFO } from '../simulation/config';
import type { AnalyticsBundle, ExperimentMode, Snapshot } from '../simulation/types';
import type { StoredExperiment } from '../storage/ExperimentStore';
import type { AppBridge } from './appBridge';
import { escapeHtml, fmt, fmtDate, fmtPct, fmtTime } from './format';
import { icon } from './icons';

/** Experiments tab: scenario presets, environmental events, adaptive mode, saves, exports, comparison. */
export class ExperimentsWorkspace {
  readonly root: HTMLDivElement;
  private bridge: AppBridge;
  private analytics: AnalyticsBundle | null = null;
  private snapshot: Snapshot | null = null;
  private visible = false;
  private records: StoredExperiment[] = [];
  private compareId: string | null = null;
  private savedLoaded = false;

  constructor(parent: HTMLElement, bridge: AppBridge) {
    this.bridge = bridge;
    this.root = document.createElement('div');
    this.root.className = 'ws experiments-ws';
    this.root.hidden = true;
    this.root.innerHTML = `
      <header class="ws-header">
        <div>
          <span class="eyebrow">EXPERIMENT CONTROL</span>
          <h1>Experiments</h1>
          <p>Create conditions, introduce disturbances, save checkpoints and compare runs. The organisms are never given a script — you change the world and observe what follows.</p>
        </div>
        <div class="ws-actions"><span class="pill live" id="exp-current-pill"><i></i>Natural Evolution</span></div>
      </header>
      <div class="exp-scroll">
        <section class="exp-section">
          <div class="section-title"><div><span class="eyebrow">STARTING CONDITIONS</span><h3>Simulation modes</h3></div><span class="panel-note">Starting a mode creates a new experiment with a fresh random seed. Save first if you want to keep this run.</span></div>
          <div class="mode-grid" id="exp-modes">
            ${MODE_INFO.map(
              (m) => `<article class="mode-card" data-mode="${m.id}">
                <div class="mode-head"><span class="mode-glyph">${m.id === 'natural' ? icon('waves', 18) : m.id === 'laboratory' ? icon('flask', 18) : m.id === 'predator-prey' ? icon('organisms', 18) : icon('layers', 18)}</span><div><h3>${m.name}</h3><span class="mode-tagline">${m.tagline}</span></div><span class="badge ghost current-badge">Current</span></div>
                <p>${m.description}</p>
                <ul class="mode-list">${m.setup.map((x) => `<li>${x}</li>`).join('')}</ul>
                <div class="mode-observe"><span>What to watch</span>${m.observe.map((x) => `<em>${x}</em>`).join('')}</div>
                <button class="btn full subtle" type="button" data-mode="${m.id}">${icon('play', 12)} Start ${m.name}</button>
              </article>`,
            ).join('')}
          </div>
        </section>

        <div class="exp-two-col">
          <section class="panel events-panel">
            <div class="panel-head"><div><span class="eyebrow">ENVIRONMENTAL EVENTS</span><h3>Perturb the ecosystem</h3></div></div>
            <p class="panel-lead">Each button applies a real environmental modifier or intervention. Timed effects stack with your baseline settings and expire on their own; the effective values appear in Water &amp; Light.</p>
            <div class="event-grid">
              ${EVENT_INFO.map((ev) => `<button type="button" class="event-btn" data-event="${ev.kind}" title="${escapeHtml(ev.description)}"><span class="event-glyph">${ev.glyph}</span><span class="event-copy"><strong>${ev.label}</strong><small>${ev.duration > 0 ? `${ev.duration} s timed` : 'Instant intervention'}</small></span></button>`).join('')}
            </div>
            <div class="active-events-box">
              <span class="mini-label">ACTIVE TRANSIENT EVENTS</span>
              <div id="exp-active-events" class="active-events-list"><span class="muted-mini">None active.</span></div>
            </div>
          </section>

          <div class="exp-col">
            <section class="panel adaptive-panel">
              <div class="panel-head"><div><span class="eyebrow">OPTIONAL FEEDBACK</span><h3>Adaptive environment</h3></div><span class="badge" id="exp-adaptive-badge">Off</span></div>
              <p class="panel-lead">Performance-driven only — the engine never looks at generation number. Every assessment interval it measures the last window, then makes at most one adjustment.</p>
              <ul class="rule-list">
                <li><b>Well-fed &amp; crowded:</b> mean reserve &gt; 66%, population ≥ 72% of carrying capacity and sustained births → food abundance × 0.93.</li>
                <li><b>Effective swimmers:</b> mean speed &gt; 0.52 m/s and mean reserve &gt; 42% with births → current speed + 0.05 m/s.</li>
                <li><b>Population stressed:</b> mean reserve &lt; 28% or population &lt; 40% of capacity → food × 1.06, current × 0.93, difficulty eased.</li>
              </ul>
              <div class="adaptive-live" id="exp-adaptive-live"></div>
              <button class="btn full subtle" type="button" data-action="toggle-adaptive" id="exp-adaptive-toggle">${icon('sliders', 14)} Enable adaptive mode</button>
            </section>

            <section class="panel manage-panel">
              <div class="panel-head"><div><span class="eyebrow">DATA &amp; STATE</span><h3>Experiment management</h3></div></div>
              <div class="manage-grid">
                <button class="btn subtle" type="button" data-action="save-now">${icon('save', 14)} Save now</button>
                <button class="btn subtle" type="button" data-action="checkpoint">${icon('copy', 14)} Save checkpoint</button>
                <button class="btn subtle" type="button" data-action="duplicate">${icon('copy', 14)} Duplicate run</button>
                <button class="btn subtle" type="button" data-action="rename">${icon('edit', 14)} Rename</button>
                <button class="btn subtle" type="button" data-action="new">${icon('plus', 14)} New experiment</button>
                <button class="btn subtle danger" type="button" data-action="reset">${icon('reset', 14)} Reset experiment</button>
              </div>
              <div class="export-row">
                <span class="mini-label">EXPORT</span>
                <button class="btn small subtle" type="button" data-action="export-csv">${icon('download', 13)} Analytics CSV</button>
                <button class="btn small subtle" type="button" data-action="export-genome">${icon('dna', 13)} Selected genome JSON</button>
                <button class="btn small subtle" type="button" data-action="export-lineage">${icon('gitBranch', 13)} Lineage JSON</button>
              </div>
              <p class="ctl-hint">Autosave stores the complete experiment in IndexedDB about every 25 seconds and on pause. Reopening the app resumes the last active experiment. Saving captures world, config, seed, RNG state, all living genomes, species, food, lineages, statistics and events.</p>
            </section>
          </div>
        </div>

        <section class="panel saved-panel">
          <div class="panel-head">
            <div><span class="eyebrow">RECORDS</span><h3>Saved experiments &amp; comparison</h3></div>
            <div class="panel-tools"><span class="panel-note" id="exp-saved-count">—</span><button class="btn small subtle" type="button" data-action="refresh-saved">${icon('reset', 12)} Refresh</button></div>
          </div>
          <div class="saved-list" id="exp-saved-list"><div class="empty-state small">Loading saved experiments…</div></div>
          <div id="exp-compare"></div>
        </section>

        <div class="honesty-card">
          ${icon('info', 16)}
          <div><strong>Scientific integrity.</strong><span>Saved comparisons show measured outputs only: time, population, species counts, fitness, neural counts, speed and food stock. A higher neuron count is not shown as “more intelligent”, and no evolutionary milestone is invented.</span></div>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.bind();
  }

  private bind(): void {
    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const modeBtn = target.closest<HTMLButtonElement>('button[data-mode]');
      if (modeBtn) {
        this.bridge.startNewExperiment(modeBtn.dataset.mode as ExperimentMode);
        return;
      }
      const evBtn = target.closest<HTMLButtonElement>('button[data-event]');
      if (evBtn) {
        this.bridge.triggerEvent(evBtn.dataset.event as never);
        return;
      }
      const actionBtn = target.closest<HTMLButtonElement>('button[data-action]');
      if (actionBtn) {
        this.handleAction(actionBtn.dataset.action ?? '');
        return;
      }
      const open = target.closest<HTMLButtonElement>('button[data-open]');
      if (open) {
        void this.bridge.loadExperiment(open.dataset.open!);
        return;
      }
      const dup = target.closest<HTMLButtonElement>('button[data-dup]');
      if (dup) {
        void this.duplicateFromList(dup.dataset.dup!);
        return;
      }
      const del = target.closest<HTMLButtonElement>('button[data-del]');
      if (del) {
        const id = del.dataset.del!;
        this.records = this.records.filter((r) => r.id !== id);
        if (this.compareId === id) this.compareId = null;
        void this.bridge.deleteExperiment(id).then(() => this.refreshSaved());
        this.renderSaved();
        return;
      }
      const cmp = target.closest<HTMLButtonElement>('button[data-compare]');
      if (cmp) {
        const id = cmp.dataset.compare!;
        this.compareId = this.compareId === id ? null : id;
        this.renderSaved();
      }
    });
  }

  private async duplicateFromList(id: string): Promise<void> {
    // Loading a saved record and duplicating it would replace the current run, so
    // duplication from the list is only offered through Load -> Duplicate. Here
    // we simply notify the user instead of silently discarding current work.
    void id;
    this.bridge.notify('Open the saved experiment first, then use Duplicate run to fork it.', 'info');
  }

  private handleAction(action: string): void {
    switch (action) {
      case 'toggle-adaptive': {
        const enabled = !!this.analytics?.config.adaptive.enabled;
        this.bridge.setAdaptive(!enabled);
        break;
      }
      case 'save-now':
        void this.bridge.saveCurrent().then(() => this.refreshSaved());
        break;
      case 'checkpoint':
        void this.bridge.saveCheckpoint().then(() => this.refreshSaved());
        break;
      case 'duplicate':
        this.bridge.duplicateCurrentExperiment();
        break;
      case 'rename':
        this.bridge.renameExperiment();
        break;
      case 'new':
        this.bridge.startNewExperiment('natural');
        break;
      case 'reset':
        this.bridge.resetCurrent();
        break;
      case 'export-csv':
        this.bridge.exportCSV();
        break;
      case 'export-genome':
        this.bridge.exportGenome();
        break;
      case 'export-lineage':
        this.bridge.exportLineage();
        break;
      case 'refresh-saved':
        void this.refreshSaved();
        break;
      default:
        break;
    }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.hidden = !visible;
    if (visible) {
      this.render();
      void this.refreshSaved();
    }
  }

  async refreshSaved(): Promise<void> {
    try {
      this.records = await this.bridge.getStoredExperiments();
      this.savedLoaded = true;
      if (this.compareId && !this.records.some((r) => r.id === this.compareId)) this.compareId = null;
      this.renderSaved();
    } catch {
      this.savedLoaded = true;
      this.records = [];
      this.renderSaved();
    }
  }

  updateSnapshot(snapshot: Snapshot, analytics: AnalyticsBundle | null): void {
    this.snapshot = snapshot;
    this.analytics = analytics;
    if (this.visible) this.render();
  }

  updateAnalytics(analytics: AnalyticsBundle): void {
    this.analytics = analytics;
    if (this.visible) this.render();
  }

  private render(): void {
    const a = this.analytics;
    const snap = this.snapshot;
    if (!a || !snap) return;
    const mode = snap.mode;
    this.root.querySelectorAll<HTMLElement>('.mode-card').forEach((card) => card.classList.toggle('active', card.dataset.mode === mode));
    const pill = this.root.querySelector<HTMLElement>('#exp-current-pill');
    if (pill) pill.innerHTML = `<i></i>${MODE_BY_ID[mode]?.name ?? mode}`;
    const s = a.summary;
    const activeBox = this.root.querySelector<HTMLElement>('#exp-active-events');
    if (activeBox) {
      activeBox.innerHTML = s.activeEvents.length
        ? s.activeEvents
            .map((ev) => `<span class="active-event-chip"><strong>${escapeHtml(ev.label)}</strong><span>${Math.ceil(ev.remaining)} s remaining</span><div class="bar thin"><span class="bar-fill event" style="width:${Math.max(0, Math.min(100, (ev.remaining / Math.max(1, ev.endTime - ev.startTime)) * 100))}%"></span></div></span>`)
            .join('')
        : `<span class="muted-mini">None active. Trigger an event above to stress-test the ecosystem.</span>`;
    }
    const adaptive = s.adaptive;
    const badge = this.root.querySelector<HTMLElement>('#exp-adaptive-badge');
    if (badge) {
      badge.textContent = adaptive.enabled ? 'On' : 'Off';
      badge.className = `badge ${adaptive.enabled ? 'living' : 'ghost'}`;
    }
    const live = this.root.querySelector<HTMLElement>('#exp-adaptive-live');
    if (live) {
      const last = adaptive.lastAssessmentTime != null ? `t = ${fmtTime(adaptive.lastAssessmentTime)}` : 'not yet';
      live.innerHTML = `
        <div><span>Difficulty score</span><b>${fmt(adaptive.difficulty, 1)}</b></div>
        <div><span>Last assessment</span><b>${last}</b></div>
        <p>${escapeHtml(adaptive.note)}</p>`;
    }
    const toggle = this.root.querySelector<HTMLButtonElement>('#exp-adaptive-toggle');
    if (toggle) toggle.innerHTML = `${icon('sliders', 14)} ${adaptive.enabled ? 'Disable adaptive mode' : 'Enable adaptive mode'}`;
  }

  private renderSaved(): void {
    const list = this.root.querySelector<HTMLElement>('#exp-saved-list');
    const count = this.root.querySelector<HTMLElement>('#exp-saved-count');
    if (!list) return;
    if (count) count.textContent = `${this.records.length} saved`;
    if (!this.savedLoaded) return;
    if (this.records.length === 0) {
      list.innerHTML = `<div class="empty-state small">No saved experiments yet. Use <b>Save now</b> or <b>Save checkpoint</b>; champions and runs are stored locally in IndexedDB.</div>`;
    } else {
      list.innerHTML = this.records
        .map((rec) => {
          const s = rec.summary;
          return `<div class="saved-row ${this.compareId === rec.id ? 'comparing' : ''}">
            <div class="saved-main">
              <span class="saved-name">${escapeHtml(rec.name)}</span>
              <span class="saved-meta">${MODE_BY_ID[rec.mode]?.name ?? rec.mode} · saved ${fmtDate(rec.updatedAt)} · seed ${s.seed}</span>
            </div>
            <div class="saved-stats">
              <span><small>SIM TIME</small><b>${fmtTime(s.time)}</b></span>
              <span><small>POP</small><b>${s.population}</b></span>
              <span><small>GEN</small><b>${s.generation}</b></span>
              <span><small>SPECIES</small><b>${s.speciesCount}</b></span>
              <span><small>AVG FIT</small><b>${fmt(s.avgFitness, 1)}</b></span>
              <span><small>AVG NEURONS</small><b>${fmt(s.avgNeurons, 2)}</b></span>
            </div>
            <div class="saved-actions">
              <button class="btn tiny" type="button" data-open="${rec.id}">${icon('folder', 12)} Load</button>
              <button class="btn tiny subtle" type="button" data-compare="${rec.id}">${icon('analytics', 12)} ${this.compareId === rec.id ? 'Hide compare' : 'Compare'}</button>
              <button class="btn tiny subtle danger" type="button" data-del="${rec.id}" title="Delete saved experiment">${icon('trash', 12)}</button>
            </div>
          </div>`;
        })
        .join('');
    }
    this.renderCompare();
  }

  private renderCompare(): void {
    const host = this.root.querySelector<HTMLElement>('#exp-compare');
    if (!host) return;
    const rec = this.compareId ? this.records.find((r) => r.id === this.compareId) : null;
    const snap = this.snapshot;
    const a = this.analytics;
    if (!rec || !snap || !a) {
      host.innerHTML = '';
      return;
    }
    const s = rec.summary;
    const cur = snap.summary;
    const rows: { label: string; saved: string; current: string; delta: number | null; unit: string; higher: 'good' | 'neutral' }[] = [
      { label: 'Simulation time', saved: fmtTime(s.time), current: fmtTime(cur.time), delta: null, unit: '', higher: 'neutral' },
      { label: 'Generation (max / current)', saved: `${s.maxGeneration} / ${s.generation}`, current: `${cur.maxGeneration} / ${cur.generation}`, delta: null, unit: '', higher: 'neutral' },
      { label: 'Living population', saved: `${s.population}`, current: `${cur.population}`, delta: cur.population - s.population, unit: '', higher: 'neutral' },
      { label: 'Living species', saved: `${s.speciesCount}`, current: `${cur.speciesCount}`, delta: cur.speciesCount - s.speciesCount, unit: '', higher: 'neutral' },
      { label: 'Extinct species', saved: `${s.extinctSpecies}`, current: `${cur.extinctSpecies}`, delta: cur.extinctSpecies - s.extinctSpecies, unit: '', higher: 'neutral' },
      { label: 'Mean fitness index', saved: fmt(s.avgFitness, 1), current: fmt(cur.avgFitness, 1), delta: cur.avgFitness - s.avgFitness, unit: '', higher: 'good' },
      { label: 'Best living fitness', saved: fmt(s.maxFitness, 1), current: fmt(cur.maxFitness, 1), delta: cur.maxFitness - s.maxFitness, unit: '', higher: 'good' },
      { label: 'Average neurons', saved: fmt(s.avgNeurons, 2), current: fmt(cur.avgNeurons, 2), delta: cur.avgNeurons - s.avgNeurons, unit: '', higher: 'neutral' },
      { label: 'Mean swimming speed', saved: `${fmt(s.avgSpeed, 2)} m/s`, current: `${fmt(cur.avgSpeed, 2)} m/s`, delta: cur.avgSpeed - s.avgSpeed, unit: ' m/s', higher: 'neutral' },
      { label: 'Food stock', saved: `${Math.round(s.foodStock)} kJ`, current: `${Math.round(cur.foodStock)} kJ`, delta: null, unit: '', higher: 'neutral' },
    ];
    host.innerHTML = `
      <div class="compare-panel">
        <div class="compare-panel-head"><div><span class="eyebrow">RUN COMPARISON</span><h3>Current run vs “${escapeHtml(rec.name)}”</h3></div><span class="panel-note">Both runs may be at different simulation times; compare trajectories rather than single snapshots.</span></div>
        <table class="db-table compare-table">
          <thead><tr><th>Metric</th><th>Saved run <small>${MODE_BY_ID[rec.mode]?.name ?? rec.mode} · seed ${s.seed}</small></th><th>Current run <small>${MODE_BY_ID[snap.mode]?.name ?? snap.mode} · seed ${snap.seed}</small></th><th>Difference (current − saved)</th></tr></thead>
          <tbody>${rows
            .map((r) => {
              let diff = '—';
              let cls = '';
              if (r.delta !== null) {
                const abs = Math.abs(r.delta);
                const sign = r.delta > 0 ? '+' : r.delta < 0 ? '−' : '±';
                const text = r.unit === ' m/s' ? Math.abs(r.delta).toFixed(2) : abs >= 10 || Number.isInteger(abs) ? Math.abs(r.delta).toFixed(0) : Math.abs(r.delta).toFixed(1);
                diff = `${sign}${text}${r.unit}`;
                cls = r.delta > 0 ? 'pos' : r.delta < 0 ? 'neg' : '';
              }
              return `<tr><td>${r.label}</td><td>${r.saved}</td><td class="strong">${r.current}</td><td class="mono ${cls}">${diff}</td></tr>`;
            })
            .join('')}</tbody>
        </table>
        <p class="micro-note">Diversity index: current ${fmtPct(cur.geneticDiversity, 0)} · saved run not stored in summary. This comparison reports measured outputs only and does not infer intelligence.</p>
      </div>`;
  }
}
