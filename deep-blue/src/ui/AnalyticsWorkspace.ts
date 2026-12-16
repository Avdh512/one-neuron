import Chart from 'chart.js/auto';
import type { AnalyticsBundle, Snapshot, StatsSample } from '../simulation/types';
import type { AppBridge } from './appBridge';
import { fmt, fmtClock, fmtPct } from './format';
import { icon } from './icons';

type MetricGroup = 'all' | 'population' | 'neural' | 'behaviour' | 'evolution';

interface ChartDef {
  key: string;
  title: string;
  hint: string;
  group: Exclude<MetricGroup, 'all'>;
  xKind: 'time' | 'generation';
  unitSuffix: string;
  build: (samples: StatsSample[], a: AnalyticsBundle) => Record<string, unknown>[];
  stat: (samples: StatsSample[], a: AnalyticsBundle) => string;
  y1?: boolean;
}

const COLOR = {
  cyan: '#88c4b5',
  blue: '#8fa9bd',
  amber: '#d2ad72',
  rose: '#dd8d6f',
  violet: '#b8a3c6',
  green: '#a3b88d',
};

function rgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${alpha})`;
}

function line(label: string, color: string, data: { x: number; y: number }[], opts: { fill?: boolean; dash?: number[]; axis?: string; suffix?: string } = {}): Record<string, unknown> {
  return {
    label,
    data,
    borderColor: color,
    backgroundColor: opts.fill ? rgba(color, 0.11) : 'transparent',
    fill: !!opts.fill,
    tension: 0.28,
    pointRadius: 0,
    pointHoverRadius: 3,
    pointHoverBackgroundColor: color,
    borderWidth: 1.8,
    borderDash: opts.dash ?? [],
    yAxisID: opts.axis ?? 'y',
    unitSuffix: opts.suffix,
  };
}

const CHART_DEFS: ChartDef[] = [
  {
    key: 'population',
    title: 'Population over time',
    hint: 'Living organisms recorded at each one-second sample. Births and deaths accumulate in the summary below.',
    group: 'population',
    xKind: 'time',
    unitSuffix: '',
    build: (s) => [line('Living population', COLOR.cyan, s.map((p) => ({ x: p.time, y: p.population })), { fill: true })],
    stat: (s, a) => `${a.summary.population} living · ${a.summary.births} births / ${a.summary.deaths} deaths`,
  },
  {
    key: 'food',
    title: 'Food consumption & available stock',
    hint: 'Cumulative biomass consumed from patches (kJ taken) versus energy remaining in all patches. Regeneration only follows environmental rules.',
    group: 'population',
    xKind: 'time',
    unitSuffix: ' kJ',
    y1: true,
    build: (s) => [
      line('Cumulative food taken', COLOR.amber, s.map((p) => ({ x: p.time, y: p.foodConsumed })), { suffix: ' kJ' }),
      line('Available food stock', COLOR.cyan, s.map((p) => ({ x: p.time, y: p.foodStock })), { axis: 'y1', fill: true, suffix: ' kJ' }),
    ],
    stat: (s, a) => `${Math.round(s[s.length - 1]?.foodStock ?? a.summary.foodStock)} kJ stock · ${a.summary.foodPatches} patches`,
  },
  {
    key: 'neural',
    title: 'Average neural complexity vs generation',
    hint: 'Neuron counts only — more neurons are not rewarded and carry metabolic upkeep. Flat or noisy lines are a valid result.',
    group: 'neural',
    xKind: 'generation',
    unitSuffix: ' neurons',
    build: (s) => [
      line('Average neurons', COLOR.cyan, s.map((p) => ({ x: p.generation, y: p.avgNeurons })), { fill: true, suffix: ' neurons' }),
      line('Maximum neurons', COLOR.amber, s.map((p) => ({ x: p.generation, y: p.maxNeurons })), { dash: [4, 4], suffix: ' neurons' }),
    ],
    stat: (s) => {
      const maxN = Math.max(0, ...s.map((p) => p.maxNeurons));
      return `${fmt(s[s.length - 1]?.avgNeurons ?? 0, 2)} avg · ${maxN} max`;
    },
  },
  {
    key: 'speed',
    title: 'Average swimming speed vs generation',
    hint: 'Current ground speed from the physics model, averaged at each sample. Drift with currents contributes; compare against the current speed.',
    group: 'behaviour',
    xKind: 'generation',
    unitSuffix: ' m/s',
    build: (s) => [
      line('Average speed', COLOR.cyan, s.map((p) => ({ x: p.generation, y: p.avgSpeed })), { fill: true, suffix: ' m/s' }),
      line('Maximum speed', COLOR.amber, s.map((p) => ({ x: p.generation, y: p.maxSpeed })), { dash: [4, 4], suffix: ' m/s' }),
    ],
    stat: (s) => `${fmt(s[s.length - 1]?.avgSpeed ?? 0, 2)} m/s avg · ${fmt(s[s.length - 1]?.maxSpeed ?? 0, 2)} m/s max`,
  },
  {
    key: 'predatorprey',
    title: 'Predator–prey populations',
    hint: 'Predators are organisms whose evolved predatory apparatus ≥ 0.35; everyone else counts as prey. Role is derived from morphology, not species labels.',
    group: 'behaviour',
    xKind: 'time',
    unitSuffix: '',
    build: (s) => [
      line('Predators', COLOR.rose, s.map((p) => ({ x: p.time, y: p.predators })), { fill: true }),
      line('Prey', COLOR.cyan, s.map((p) => ({ x: p.time, y: p.prey }))),
    ],
    stat: (s, a) => `${a.summary.predators} predators · ${a.summary.prey} prey · hunting ${fmtPct(a.summary.huntingSuccess, 0)}`,
  },
  {
    key: 'species',
    title: 'Species diversity over time',
    hint: 'Living species count (compatibility-clustered lineages) and cumulative extinct species. Speciation is recorded as it happens.',
    group: 'evolution',
    xKind: 'time',
    unitSuffix: ' species',
    build: (s) => [
      line('Living species', COLOR.cyan, s.map((p) => ({ x: p.time, y: p.speciesCount })), { fill: true, suffix: ' species' }),
      line('Extinct species (cumulative)', COLOR.rose, s.map((p) => ({ x: p.time, y: p.extinctSpecies })), { dash: [4, 4], suffix: ' species' }),
    ],
    stat: (s, a) => `${a.summary.speciesCount} living · ${a.summary.extinctSpecies} extinct · ${a.summary.speciations} budding events`,
  },
  {
    key: 'diversity',
    title: 'Genetic diversity & mutation load',
    hint: 'Genetic diversity is normalised mean compatibility distance among sampled living genomes. Mutation load is the cumulative mutations-per-birth ratio.',
    group: 'evolution',
    xKind: 'time',
    unitSuffix: '',
    y1: true,
    build: (s) => [
      line('Genetic diversity', COLOR.cyan, s.map((p) => ({ x: p.time, y: p.geneticDiversity * 100 })), { fill: true, suffix: '%' }),
      line('Mutations per birth', COLOR.violet, s.map((p) => ({ x: p.time, y: p.mutationFrequency })), { axis: 'y1', dash: [4, 4], suffix: '' }),
    ],
    stat: (s) => `${fmtPct(s[s.length - 1]?.geneticDiversity ?? 0, 0)} diversity · ${fmt(s[s.length - 1]?.mutationFrequency ?? 0, 2)} mut/birth`,
  },
  {
    key: 'efficiency',
    title: 'Energy efficiency & mean reserve',
    hint: 'Population-wide energy economy: assimilated food energy divided by total energy spent (metabolism, movement, neural upkeep, reproduction), and mean reserve as a share of capacity.',
    group: 'evolution',
    xKind: 'time',
    unitSuffix: '%',
    build: (s) => [
      line('Energy efficiency', COLOR.cyan, s.map((p) => ({ x: p.time, y: Math.min(160, p.energyEfficiency * 100) })), { fill: true, suffix: '%' }),
      line('Mean energy reserve', COLOR.amber, s.map((p) => ({ x: p.time, y: p.avgEnergy * 100 })), { dash: [4, 4], suffix: '%' }),
    ],
    stat: (s) => `${fmtPct(s[s.length - 1]?.energyEfficiency ?? 0, 0)} efficiency · ${fmtPct(s[s.length - 1]?.avgEnergy ?? 0, 0)} mean reserve`,
  },
];

function downsample(samples: StatsSample[], max = 320): StatsSample[] {
  if (samples.length <= max) return samples;
  const stride = Math.ceil(samples.length / max);
  const out: StatsSample[] = [];
  for (let i = 0; i < samples.length; i += stride) out.push(samples[i]);
  const last = samples[samples.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** Analytics tab: eight interactive Chart.js panels backed entirely by recorded samples. */
export class AnalyticsWorkspace {
  readonly root: HTMLDivElement;
  private bridge: AppBridge;
  private analytics: AnalyticsBundle | null = null;
  private snapshot: Snapshot | null = null;
  private visible = false;
  private group: MetricGroup = 'all';
  private windowSec = 300;
  private charts = new Map<string, Chart>();
  private cardsBuilt = false;
  private lastUpdate = 0;

  constructor(parent: HTMLElement, bridge: AppBridge) {
    this.bridge = bridge;
    this.root = document.createElement('div');
    this.root.className = 'ws analytics-ws';
    this.root.hidden = true;
    this.root.innerHTML = `
      <header class="ws-header">
        <div>
          <span class="eyebrow">SCIENTIFIC DASHBOARD</span>
          <h1>Analytics</h1>
          <p>Every chart is drawn from one-second simulation records. Hover for exact values; filter by metric group or time window. Nothing here is simulated for display or scored as “intelligence”.</p>
        </div>
        <div class="ws-actions">
          <div class="filter-chips" id="an-groups">
            <button type="button" data-group="all" class="active">All</button>
            <button type="button" data-group="population">Population</button>
            <button type="button" data-group="neural">Neural</button>
            <button type="button" data-group="behaviour">Behaviour</button>
            <button type="button" data-group="evolution">Evolution</button>
          </div>
          <select class="db-select compact" id="an-window" aria-label="Time window">
            <option value="60">Window: last 60 s</option>
            <option value="300" selected>Window: last 5 min</option>
            <option value="900">Window: last 15 min</option>
            <option value="0">Window: entire run</option>
          </select>
        </div>
      </header>
      <div class="analytics-scroll">
        <div class="charts-grid" id="charts-grid"></div>
        <div class="analytics-foot">${icon('info', 13)} <span>Energy efficiency compares assimilated food energy with all energy spent; food taken is measured at the patch. Predator/prey counts are morphological classifications. Charts refresh at most once per second while this tab is visible.</span></div>
      </div>`;
    parent.appendChild(this.root);
    this.bind();
  }

  private bind(): void {
    const groups = this.root.querySelector<HTMLElement>('#an-groups')!;
    groups.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-group]');
      if (!btn) return;
      this.group = btn.dataset.group as MetricGroup;
      groups.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      this.applyGroup();
      this.update(true);
    });
    const win = this.root.querySelector<HTMLSelectElement>('#an-window')!;
    win.addEventListener('change', () => {
      this.windowSec = Number(win.value);
      this.update(true);
    });
  }

  private ensureCards(): void {
    if (this.cardsBuilt) return;
    this.cardsBuilt = true;
    const grid = this.root.querySelector<HTMLElement>('#charts-grid')!;
    grid.innerHTML = CHART_DEFS.map(
      (def) => `
      <article class="chart-card" data-group="${def.group}" data-chart="${def.key}">
        <div class="chart-head">
          <div><h3>${def.title}</h3><p>${def.hint}</p></div>
          <span class="chart-stat" id="stat-${def.key}">—</span>
        </div>
        <div class="chart-body"><canvas id="canvas-${def.key}" aria-label="${def.title} chart"></canvas></div>
      </article>`,
    ).join('');
    this.applyGroup();
  }

  private applyGroup(): void {
    if (!this.cardsBuilt) return;
    this.root.querySelectorAll<HTMLElement>('.chart-card').forEach((card) => {
      card.hidden = this.group !== 'all' && card.dataset.group !== this.group;
    });
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.hidden = !visible;
    if (visible) this.update(true);
  }

  updateSnapshot(snapshot: Snapshot, analytics: AnalyticsBundle | null): void {
    this.snapshot = snapshot;
    this.analytics = analytics;
  }

  updateAnalytics(analytics: AnalyticsBundle): void {
    this.analytics = analytics;
    if (this.visible) this.update(false);
  }

  private update(force: boolean): void {
    const a = this.analytics;
    const snap = this.snapshot;
    if (!a || !snap) return;
    const now = performance.now();
    if (!force && now - this.lastUpdate < 900) return;
    this.lastUpdate = now;
    this.ensureCards();
    const full = a.history;
    const lastTime = full.length ? full[full.length - 1].time : 0;
    const cutoff = this.windowSec > 0 ? lastTime - this.windowSec : -Infinity;
    const filtered = full.filter((s) => s.time >= cutoff);
    const samples = downsample(filtered.length > 1 ? filtered : full, 320);

    for (const def of CHART_DEFS) {
      const card = this.root.querySelector<HTMLElement>(`[data-chart="${def.key}"]`);
      if (!card || card.hidden) continue;
      const stat = this.root.querySelector<HTMLElement>(`#stat-${def.key}`);
      if (stat) stat.textContent = def.stat(samples, a);
      let chart = this.charts.get(def.key);
      const canvas = this.root.querySelector<HTMLCanvasElement>(`#canvas-${def.key}`);
      if (!canvas) continue;
      const datasets = def.build(samples, a);
      if (!chart) {
        chart = new Chart(canvas, this.chartConfig(def, datasets));
        this.charts.set(def.key, chart);
      } else {
        chart.data.datasets = datasets as never;
        chart.update('none');
      }
    }
  }

  private chartConfig(def: ChartDef, datasets: Record<string, unknown>[]): never {
    const self = this;
    const config = {
      type: 'line',
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'nearest', intersect: false, axis: 'x' },
        layout: { padding: { top: 4, right: 4, bottom: 0, left: 0 } },
        plugins: {
          legend: {
            display: true,
            position: 'bottom',
            align: 'start',
            labels: {
              color: '#9aa69e',
              boxWidth: 12,
              boxHeight: 2,
              usePointStyle: false,
              font: { family: 'Manrope, sans-serif', size: 10 },
              padding: 12,
            },
          },
          tooltip: {
            backgroundColor: 'rgba(23, 40, 43, 0.98)',
            borderColor: 'rgba(236, 229, 213, 0.3)',
            borderWidth: 1,
            titleColor: '#f2ead9',
            bodyColor: '#c9c4b4',
            padding: 10,
            displayColors: true,
            boxWidth: 8,
            boxHeight: 8,
            titleFont: { family: 'JetBrains Mono, monospace', size: 10.5 },
            bodyFont: { family: 'Manrope, sans-serif', size: 11.5 },
            callbacks: {
              title: (items: { parsed: { x: number } }[]) => {
                if (!items.length) return '';
                const x = Number(items[0].parsed.x);
                return def.xKind === 'time' ? `t = ${fmtClock(x)}` : `generation ${Math.round(x)}`;
              },
              label: (ctx: { dataset: { label?: string; unitSuffix?: string }; parsed: { y: number } }) => {
                const v = Number(ctx.parsed.y);
                const suffix = (ctx.dataset as { unitSuffix?: string }).unitSuffix ?? def.unitSuffix;
                const text = Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
                return ` ${ctx.dataset.label ?? ''}: ${text}${suffix}`;
              },
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            grid: { color: 'rgba(236, 229, 213, 0.085)', drawTicks: false },
            border: { display: false },
            ticks: {
              color: '#9aa69e',
              maxTicksLimit: 6,
              padding: 6,
              font: { family: 'JetBrains Mono, monospace', size: 9 },
              callback: (value: string | number) => {
                const v = Number(value);
                return def.xKind === 'time' ? fmtClock(v) : (Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1));
              },
            },
          },
          y: {
            position: 'left',
            grid: { color: 'rgba(236, 229, 213, 0.1)', drawTicks: false },
            border: { display: false },
            ticks: {
              color: '#9aa69e',
              maxTicksLimit: 5,
              padding: 6,
              font: { family: 'JetBrains Mono, monospace', size: 9 },
              callback: (value: string | number) => self.compact(Number(value)),
            },
          },
          y1: {
            display: !!def.y1,
            position: 'right',
            grid: { drawOnChartArea: false },
            border: { display: false },
            ticks: {
              color: '#9aa69e',
              maxTicksLimit: 5,
              padding: 6,
              font: { family: 'JetBrains Mono, monospace', size: 9 },
              callback: (value: string | number) => self.compact(Number(value)),
            },
          },
        },
      },
    };
    return config as never;
  }

  private compact(v: number): string {
    if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
    if (Number.isInteger(v)) return String(v);
    return Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1);
  }
}
