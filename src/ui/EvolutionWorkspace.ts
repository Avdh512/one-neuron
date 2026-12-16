import { FITNESS_WEIGHT_LABELS } from '../simulation/fitness';
import type { AnalyticsBundle, Snapshot } from '../simulation/types';
import type { AppBridge } from './appBridge';
import { escapeHtml, fmt, fmtPct, fmtTime } from './format';
import { icon } from './icons';

/** Evolution tab: how selection is implemented, live settings, lineage/extinction feed. */
export class EvolutionWorkspace {
  readonly root: HTMLDivElement;
  private bridge: AppBridge;
  private analytics: AnalyticsBundle | null = null;
  private snapshot: Snapshot | null = null;
  private visible = false;

  constructor(parent: HTMLElement, bridge: AppBridge) {
    this.bridge = bridge;
    this.root = document.createElement('div');
    this.root.className = 'ws evolution-ws';
    this.root.hidden = true;
    this.root.innerHTML = `
      <header class="ws-header">
        <div>
          <span class="eyebrow">EVOLUTIONARY ENGINE</span>
          <h1>Evolution</h1>
          <p>Selection is a continuous ecological process, not a generation script. Organisms earn energy, compete for reserves and mates, and pass on genomes only if they actually reproduce.</p>
        </div>
        <div class="ws-actions"><button class="btn small subtle" type="button" data-act="inspect-fittest">${icon('eye', 14)} Inspect fittest organism</button></div>
      </header>
      <div class="evo-scroll">
        <div class="stat-grid six" id="evo-stats"></div>
        <div class="evo-columns">
          <div class="evo-col">
            <section class="panel info-panel">
              <div class="panel-head"><div><span class="eyebrow">SELECTION</span><h3>How fitness is calculated</h3></div><span class="panel-note">bounded 0–100 index</span></div>
              <div class="weights-list">
                ${FITNESS_WEIGHT_LABELS.map((w) => `<div class="weight-row" title="${escapeHtml(w.description)}"><span class="weight-label">${w.label}</span><div class="bar thin"><span class="bar-fill weight" style="width:${Math.round(w.weight * 100)}%"></span></div><b>${Math.round(w.weight * 100)}%</b></div>`).join('')}
              </div>
              <ul class="principle-list">
                <li><b>No reward for bigger brains.</b> Extra neurons, connections and senses only add metabolic upkeep. Fitness never contains a complexity term.</li>
                <li><b>Spinning is not swimming.</b> Navigation multiplies path straightness by net displacement and is gated by food actually assimilated.</li>
                <li><b>Fitness-based reproduction gate.</b> In species with 6+ members, a parent must be at or above the species median fitness to breed when mature and sufficiently fuelled.</li>
                <li><b>Rare-lineage protection.</b> Underrepresented species get a small reproduction-reserve discount (−5); overrepresented species pay +6. No lineage is guaranteed to survive.</li>
                <li><b>Sexual crossover + asexual fallback.</b> A nearby, non-kin, same-species mate is chosen by fitness 82% of the time when available; otherwise the parent clones with mutation.</li>
                <li><b>No predetermined milestones.</b> Nothing unlocks at generation 10 or 100. If organisms fail to improve, the dashboard reports that honestly.</li>
              </ul>
            </section>
            <section class="panel">
              <div class="panel-head"><div><span class="eyebrow">PARAMETERS</span><h3>Current evolutionary settings</h3></div></div>
              <div class="kv-list" id="evo-settings"></div>
            </section>
          </div>
          <div class="evo-col">
            <section class="panel">
              <div class="panel-head"><div><span class="eyebrow">RECORD</span><h3>Speciation, extinction &amp; adaptive events</h3></div></div>
              <div class="evo-feed" id="evo-feed"></div>
            </section>
            <section class="panel">
              <div class="panel-head"><div><span class="eyebrow">WATCHLIST</span><h3>Living lineages</h3></div><span class="panel-note">ranked by population</span></div>
              <div class="lineage-list" id="evo-lineages"></div>
            </section>
            <div class="honesty-card">
              ${icon('info', 16)}
              <div><strong>Generation is a counter, not a difficulty setting.</strong><span>“Generation” is the highest generation-of-birth among living organisms. The environment changes only through your controls, timed events, or — when enabled — adaptive mode, which evaluates measured population performance over a window and never reads the generation number.</span></div>
            </div>
          </div>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act],button[data-species]');
      if (!btn || !this.snapshot) return;
      if (btn.dataset.act === 'inspect-fittest') {
        const best = [...this.snapshot.organisms].sort((a, b) => b.fitness - a.fitness)[0];
        if (best) this.bridge.inspectInOcean(best.id);
        else this.bridge.notify('No living organisms to inspect.', 'warn');
      } else if (btn.dataset.species) {
        const member = [...this.snapshot.organisms].filter((o) => o.speciesId === Number(btn.dataset.species)).sort((a, b) => b.fitness - a.fitness)[0];
        if (member) this.bridge.inspectInOcean(member.id);
        else this.bridge.notify('This species has no living member.', 'warn');
      }
    });
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.hidden = !visible;
    if (visible) this.render();
  }

  updateSnapshot(snapshot: Snapshot, analytics: AnalyticsBundle | null): void {
    this.snapshot = snapshot;
    this.analytics = analytics;
  }

  updateAnalytics(analytics: AnalyticsBundle): void {
    this.analytics = analytics;
    if (this.visible) this.render();
  }

  private render(): void {
    const a = this.analytics;
    const snap = this.snapshot;
    if (!a) return;
    const s = a.summary;
    const stats = this.root.querySelector<HTMLElement>('#evo-stats');
    if (stats) {
      const cards: [string, string, string][] = [
        ['Generation', `${s.generation}`, `peak generation ${s.maxGeneration}`],
        ['Mean fitness', fmt(s.avgFitness, 1), `best living ${fmt(s.maxFitness, 1)}`],
        ['Genetic diversity', fmtPct(s.geneticDiversity, 0), 'mean sample compatibility, normalised'],
        ['Mutation load', `${fmt(s.mutationFrequency, 2)}`, 'mutations per birth (cumulative)'],
        ['Budding speciation events', `${s.speciations}`, `${s.speciesEver} species have ever existed`],
        ['Extinction rate', fmtPct(s.extinctionRate, 0), `${s.extinctSpecies} extinct · ${s.speciesCount} living`],
      ];
      stats.innerHTML = cards.map(([l, v, sub]) => `<div class="stat-card"><span>${l}</span><strong>${v}</strong><small>${sub}</small></div>`).join('');
    }
    const set = this.root.querySelector<HTMLElement>('#evo-settings');
    if (set) {
      const c = a.config;
      const rows: [string, string][] = [
        ['Experiment mode', c.mode.replace('-', ' ')],
        ['Mutation rate', `${fmt(c.evolution.mutationRate, 2)} (weight gate ×0.55)`],
        ['Structural mutation rate', `${fmt(c.evolution.structuralMutationRate, 2)} per birth`],
        ['Weight step size', fmt(c.evolution.weightMutationPower, 2)],
        ['Speciation threshold', `${fmt(c.evolution.compatibilityThreshold, 2)} compatibility distance`],
        ['Lifetime learning', c.evolution.learningMode === 'hebbian' ? 'Reward-modulated Hebbian' : 'Off (control)'],
        ['Learning rate', fmt(c.evolution.learningRate, 3)],
        ['Learning inheritance', c.evolution.inheritanceMode === 'lamarckian' ? 'Lamarckian — 35% of learned offsets inherited' : 'Darwinian — genetic weights only'],
        ['Speciation', c.evolution.speciationEnabled ? 'enabled' : 'disabled'],
        ['Adaptive environment', c.adaptive.enabled ? `enabled — assess every ${c.adaptive.interval} s` : 'off'],
        ['Carrying capacity', `${c.population.carryingCapacity} organisms`],
        ['Reproduction reserve', `${fmt(c.population.reproductionThreshold, 0)} energy (adjusted ±5/6 by lineage rarity)`],
        ['Random seed', `${snap?.seed ?? '—'} (deterministic replay)`],
      ];
      set.innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${escapeHtml(v)}</b></div>`).join('');
    }
    const feed = this.root.querySelector<HTMLElement>('#evo-feed');
    if (feed) {
      const events = a.events
        .filter((ev) => ['speciation', 'extinction', 'adaptive', 'system', 'experiment'].includes(ev.kind))
        .slice(-16)
        .reverse();
      feed.innerHTML = events.length
        ? events
            .map(
              (ev) => `<div class="feed-item sev-${ev.severity}"><span class="feed-dot"></span><div><div class="feed-meta"><span class="log-kind">${escapeHtml(ev.kind)}</span><span>${fmtTime(ev.time)} · gen ${ev.generation}</span></div><p>${escapeHtml(ev.text)}</p></div></div>`,
            )
            .join('')
        : `<div class="empty-state small">No lineage events yet. Speciation and extinction records will appear here as they occur.</div>`;
    }
    const lin = this.root.querySelector<HTMLElement>('#evo-lineages');
    if (lin) {
      const living = a.species.filter((sp) => !sp.extinct).sort((x, y) => y.population - x.population || y.avgFitness - x.avgFitness).slice(0, 7);
      lin.innerHTML = living.length
        ? living
            .map((sp) => {
              const meta = a.species.find((s) => s.id === sp.id);
              void meta;
              return `<button type="button" class="lineage-row" data-species="${sp.id}" title="Inspect the fittest living member of this species">
                <span class="species-dot" style="background:${sp.color}"></span>
                <span class="lineage-name"><strong>${escapeHtml(sp.name)}</strong><small>origin gen ${sp.originGeneration} · ${sp.role}</small></span>
                <span class="lineage-num"><b>${sp.population}</b><small>avg fit ${fmt(sp.avgFitness, 1)}</small></span>
                <span class="lineage-num"><b>${fmt(sp.avgNeurons, 2)}</b><small>avg neurons</small></span>
                ${icon('chevronRight', 14)}
              </button>`;
            })
            .join('')
        : `<div class="empty-state small">No living species. Re-seed primitive founders or reset the experiment to continue.</div>`;
    }
  }
}
