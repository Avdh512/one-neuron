import type { GenerationRecord, Snapshot } from '../core/types';
import { bindLineHover, ChartSeries, histogramSVG, HoverChartSpec, lineChartSVG } from './charts';
import { icon } from './icons';

const C = {
  green: '#8bd8a4',
  cyan: '#76c7c6',
  amber: '#dab36c',
  coral: '#e27d72',
  violet: '#b6a4e0',
  sage: '#91a99b',
};

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function fmtNum(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '–';
  return v >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(digits);
}

function altitudeBins(organisms: Snapshot['organisms']): { label: string; value: number }[] {
  const labels = ['0–.5', '.5–1', '1–2', '2–5', '5–10', '10–20', '20–50', '50+'];
  const counts = new Array<number>(labels.length).fill(0);
  for (const o of organisms) {
    const a = o.summary.maxAltitude;
    const idx = a < 0.5 ? 0 : a < 1 ? 1 : a < 2 ? 2 : a < 5 ? 3 : a < 10 ? 4 : a < 20 ? 5 : a < 50 ? 6 : 7;
    counts[idx]++;
  }
  return labels.map((label, i) => ({ label, value: counts[i] }));
}

interface ChartCard {
  id: string;
  title: string;
  sub: string;
  svg: string;
  legend: Array<{ name: string; color: string }>;
  hover?: HoverChartSpec;
}

export class StatsView {
  private root: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  update(s: Snapshot): void {
    const hist = s.history;
    const last: GenerationRecord | null = hist.length > 0 ? hist[hist.length - 1] : null;
    const xGen = hist.map((r) => r.gen);
    const sum = s.summary;
    const charts: ChartCard[] = [];

    const mkLine = (
      id: string,
      title: string,
      sub: string,
      x: number[],
      series: ChartSeries[],
      opts: Partial<Parameters<typeof lineChartSVG>[0]> = {},
      hoverOpts: Partial<HoverChartSpec> = {},
    ): ChartCard => {
      const svg = lineChartSVG({ id, x, series, ...opts });
      return {
        id,
        title,
        sub,
        svg,
        legend: series.map((ss) => ({ name: ss.name, color: ss.color })),
        hover: { x, series, xFormat: opts.xFormat, yFormat: opts.yFormat, xSuffix: hoverOpts.xSuffix },
      };
    };

    // 1. Neurons.
    charts.push(
      mkLine(
        'neurons',
        'Neural complexity',
        'Average and maximum computational neurons per generation. Reported, never rewarded.',
        xGen,
        [
          { name: 'average neurons', color: C.green, values: hist.map((r) => r.avgNeurons) },
          { name: 'max neurons', color: C.cyan, values: hist.map((r) => r.maxNeurons) },
        ],
        { xFormat: (v) => `G${v.toFixed(0)}`, yFormat: (v) => v.toFixed(1) },
        { xSuffix: '' },
      ),
    );

    // 2. Flight altitude.
    charts.push(
      mkLine(
        'altitude',
        'Flight altitude over generations',
        'Peak altitude reached by any body vs peak altitude inside controlled flight (m AGL).',
        xGen,
        [
          { name: 'peak altitude', color: C.green, values: hist.map((r) => r.maxAltitude) },
          { name: 'peak controlled flight', color: C.cyan, values: hist.map((r) => r.maxFlightAltitude) },
          { name: 'mean peak altitude', color: C.amber, values: hist.map((r) => r.avgMaxAltitude) },
        ],
        { xFormat: (v) => `G${v.toFixed(0)}`, yFormat: (v) => `${v.toFixed(v < 10 ? 1 : 0)} m` },
      ),
    );

    // 3. Population over time (samples).
    const sampleX = s.samples.map((p) => p.t);
    const sampleY = s.samples.map((p) => p.alive);
    charts.push(
      mkLine(
        'population',
        'Population over time',
        'Living organisms through the run. Dips mark starvation, age deaths and generation turnover.',
        sampleX,
        [{ name: 'living', color: C.green, values: sampleY }],
        {
          xFormat: (v) => fmtTime(v),
          yFormat: (v) => v.toFixed(0),
          yMax: Math.max(10, s.config.populationSize),
        },
        { xSuffix: ' sim' },
      ),
    );

    // 4. Fitness.
    charts.push(
      mkLine(
        'fitness',
        'Fitness over generations',
        'Achievement-based score: consumed food height, sustenance, sustained flight, survival, penalties.',
        xGen,
        [
          { name: 'average fitness', color: C.green, values: hist.map((r) => r.avgFitness) },
          { name: 'best fitness', color: C.amber, values: hist.map((r) => r.bestFitness) },
        ],
        { xFormat: (v) => `G${v.toFixed(0)}`, yFormat: (v) => v.toFixed(1) },
      ),
    );

    // 5. Species diversity.
    charts.push(
      mkLine(
        'species',
        'Species diversity',
        'Active species, newly split lineages and extinctions per generation.',
        xGen,
        [
          { name: 'active species', color: C.green, values: hist.map((r) => r.speciesActive) },
          { name: 'new species', color: C.amber, values: hist.map((r) => r.speciesNew) },
          { name: 'extinctions', color: C.coral, values: hist.map((r) => r.extinctions) },
        ],
        { xFormat: (v) => `G${v.toFixed(0)}`, yFormat: (v) => v.toFixed(0) },
      ),
    );

    // 6 & 7. Distributions for the living generation.
    const altBins = altitudeBins(s.organisms);
    charts.push({
      id: 'flight-dist',
      title: 'Flight performance distribution',
      sub: 'Living organisms by maximum altitude AGL reached (m). A ballistic jump lands in the lower bins; it is not flight.',
      svg: histogramSVG(altBins, { id: 'flight-dist', color: C.cyan }),
      legend: [],
    });
    const neuronLabels = ['1', '2–3', '4–7', '8–15', '16–31', '32+'];
    const nBins = new Array<number>(neuronLabels.length).fill(0);
    for (const o of s.organisms) {
      const n = o.summary.neurons;
      const idx = n <= 1 ? 0 : n <= 3 ? 1 : n <= 7 ? 2 : n <= 15 ? 3 : n <= 31 ? 4 : 5;
      nBins[idx]++;
    }
    const complexityText = neuronLabels.map((l, i) => (nBins[i] > 0 ? `${l}: ${nBins[i]}` : '')).filter(Boolean).join(' · ');

    const cards: Array<{ label: string; value: string; sub: string; tone?: string }> = [
      { label: 'Generation', value: `G${String(s.generation).padStart(3, '0')}`, sub: `${fmtTime(s.simTime)} simulated`, tone: 'accent' },
      { label: 'Living population', value: `${sum.alive} / ${sum.population}`, sub: `${sum.birthsTotal} born · ${sum.deathsTotal} died` },
      { label: 'Species', value: `${sum.speciesActive} active`, sub: `${sum.speciesTotal} total · ${sum.extinctionEvents} extinctions` },
      { label: 'Best altitude', value: `${fmtNum(sum.bestAltitudeAllTime, 2)} m`, sub: 'AGL, any organism, all time', tone: 'cyan' },
      { label: 'Sustained flight', value: `${fmtNum(sum.bestSustainedFlightAllTime, 2)} s`, sub: 'longest controlled flight run', tone: 'cyan' },
      { label: 'Powered flyers', value: `${last ? last.poweredFlyers : 0}`, sub: `last gen qualifying · ${last ? last.gliders : 0} gliders` },
      { label: 'Food height', value: `${fmtNum(sum.bestFoodHeightAllTime, 2)} m`, sub: 'highest apple actually reached & eaten', tone: 'accent' },
      { label: 'Food reaches', value: `${fmtNum(sum.foodReachesTotal, 0)}`, sub: 'apples consumed, all generations' },
      { label: 'Neural complexity', value: `${fmtNum(sum.avgNeurons, 2)} avg`, sub: `max ${sum.maxNeurons} · ${complexityText || 'no data'}` },
      { label: 'Mutation success', value: last ? `${(last.mutationSuccessRate * 100).toFixed(0)}%` : '—', sub: 'offspring above previous mean fitness' },
      { label: 'Genetic diversity', value: last ? fmtNum(last.geneticDiversity, 2) : '—', sub: 'mean neural + body compatibility distance' },
      { label: 'Fitness last gen', value: last ? fmtNum(last.bestFitness, 1) : '—', sub: last ? `mean ${fmtNum(last.avgFitness, 1)} · best score` : 'awaiting first generation', tone: 'accent' },
    ];

    const chartHtml = charts
      .map(
        (c) => `<section class="chart-card" data-chart="${c.id}">
          <div class="chart-head">
            <div><div class="chart-title">${c.title}</div><div class="chart-sub">${c.sub}</div></div>
            <div class="chart-legend">${c.legend.map((l) => `<span><i style="background:${l.color}"></i>${l.name}</span>`).join('')}</div>
          </div>
          <div class="chart-body" data-chart-body="${c.id}">${c.svg}<div class="chart-tip"></div></div>
        </section>`,
      )
      .join('');

    const lastPowered = last?.poweredFlyers ?? 0;
    const lastGliders = last?.gliders ?? 0;
    const lastJumpers = last?.jumpers ?? 0;

    this.root.innerHTML = `
      <div class="view-shell stats-shell">
        <div class="view-head">
          <div>
            <div class="eyebrow">Analytics</div>
            <div class="view-title-row"><h2 class="view-title">Evolution dashboard</h2><span class="view-badge">${hist.length} generation${hist.length === 1 ? '' : 's'} recorded</span></div>
          </div>
          <div class="view-meta">
            <span class="chip mono">SEED ${s.seed.toString(16).toUpperCase().padStart(8, '0')}</span>
            <span class="meta-item">population <b>${s.config.populationSize}</b> in <b>${s.config.populationCount}</b> demes</span>
            <span class="meta-item">mutation <b>${s.config.mutationRate.toFixed(2)}×</b></span>
          </div>
        </div>
        <div class="view-scroll stats-scroll">
          <div class="metric-grid">
            ${cards
              .map(
                (c) => `<div class="metric-card ${c.tone ?? ''}">
                  <div class="metric-label">${c.label}</div>
                  <div class="metric-value">${c.value}</div>
                  <div class="metric-sub">${c.sub}</div>
                </div>`,
              )
              .join('')}
          </div>

          <div class="flight-strip">
            <div class="flight-strip-title">${icon('flag', 15)} Flight classification <span>last completed generation</span></div>
            <div class="flight-classes">
              <div><span class="fc-dot jumper"></span><b>${lastJumpers}</b><small>jumpers · left the ground by impulse</small></div>
              <div><span class="fc-dot glider"></span><b>${lastGliders}</b><small>gliders · ≥1.2 s controlled run, ≥1.0 m</small></div>
              <div><span class="fc-dot powered"></span><b>${lastPowered}</b><small>powered flyers · ≥1.5 s, ≥0.30 m gain, ≥0.8 m</small></div>
            </div>
            <p class="micro-note">${icon('info', 13)} Ballistic hops and uncontrolled falls are never classified as flight. The engine distinguishes jumping, gliding and powered flapping from measured forces and controlled flight runs. No winged or flying organism is ever granted by generation number.</p>
          </div>

          <div class="chart-grid">${chartHtml}</div>

          <div class="stats-footnote">
            ${icon('info', 14)}
            <p><b>Reading the data honestly.</b> Neural complexity, mutation success and species count are observations, not goals. A larger network is not assumed to be more intelligent; success is measured by food actually consumed, altitude actually controlled and lineages that survive. If no organism can fly, the dashboard will show zero flyers.</p>
          </div>
        </div>
      </div>`;

    for (const c of charts) {
      if (!c.hover) continue;
      const body = this.root.querySelector<HTMLElement>(`[data-chart-body="${c.id}"]`);
      if (body) bindLineHover(body, c.hover);
    }
  }
}
