import { SimConfig, SimMode, MODE_BLURB, MODE_LABEL, TARGET_HEIGHT_OPTIONS } from '../core/config';
import type { EngineCommand } from '../core/SimulationEngine';
import type { AppleSnapshot, SimEvent, Snapshot, SpeciesSnapshot, TierInfo } from '../core/types';
import { speciesColorCss } from '../rendering/colors';
import { escapeXml } from './charts';
import { icon } from './icons';

export interface UISettings {
  grid: boolean;
  labels: boolean;
  debug: boolean;
  lowPerf: boolean;
}

export interface LeftCallbacks {
  onMode: (mode: SimMode) => void;
  onLiveConfig: (patch: Partial<SimConfig>) => void;
  onApplyPopulation: (patch: Partial<SimConfig>) => void;
  onCommand: (cmd: EngineCommand) => void;
  onSelectApple: (id: string) => void;
  onPlaceApple: (heightAGL: number) => void;
  onRelocateApple: (id: string) => void;
  onDisplayToggle: (key: keyof UISettings, value: boolean) => void;
  onFile: (action: 'exportCsv' | 'exportGenomes' | 'exportBest' | 'exportAltitude' | 'exportReplay' | 'duplicate' | 'new') => void;
  onWatchReplay: () => void;
  onSelectOrganism: (id: string) => void;
  onFlightTarget: (height: number) => void;
}

type TabName = 'world' | 'food' | 'evolution' | 'species';

interface RangeFmt {
  format: (v: number) => string;
  scale: number;
}

export class LeftPanel {
  private root: HTMLElement;
  private cb: LeftCallbacks;
  private tab: TabName = 'world';
  private cfg: SimConfig | null = null;
  private formatters = new Map<string, RangeFmt>();
  private snap: Snapshot | null = null;
  private tierSig = '';
  private appleSig = '';
  private speciesSig = '';
  private obstacleSig = '';
  private championSig = '';
  private compareA: number | null = null;
  private compareB: number | null = null;
  private selectedAppleId: string | null = null;
  private uiSettings: UISettings = { grid: false, labels: true, debug: false, lowPerf: false };

  constructor(root: HTMLElement, cb: LeftCallbacks) {
    this.root = root;
    this.cb = cb;
    root.innerHTML = `
      <div class="panel-head">
        <div><div class="eyebrow">Experiment controls</div><div class="panel-title">Environment &amp; evolution</div></div>
      </div>
      <div class="left-tabs tabs-4" role="tablist">
        <button type="button" class="left-tab active" data-tab="world">${icon('globe', 15)}<span>World</span></button>
        <button type="button" class="left-tab" data-tab="food">${icon('apple', 15)}<span>Food</span></button>
        <button type="button" class="left-tab" data-tab="evolution">${icon('dna', 15)}<span>Evolution</span></button>
        <button type="button" class="left-tab" data-tab="species">${icon('layers', 15)}<span>Species</span></button>
      </div>
      <div class="left-content">
        <section class="tab-panel active" data-panel="world">${this.worldTabHtml()}</section>
        <section class="tab-panel" data-panel="food">${this.foodTabHtml()}</section>
        <section class="tab-panel" data-panel="evolution">${this.evolutionTabHtml()}</section>
        <section class="tab-panel" data-panel="species">${this.speciesTabHtml()}</section>
      </div>`;

    this.root.querySelectorAll<HTMLButtonElement>('.left-tab').forEach((btn) => {
      btn.addEventListener('click', () => this.setTab(btn.dataset.tab as TabName));
    });

    // Mode buttons.
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onMode(btn.dataset.mode as SimMode));
    });

    // Display toggles.
    this.root.querySelectorAll<HTMLInputElement>('[data-ui]').forEach((input) => {
      input.addEventListener('change', () => {
        this.cb.onDisplayToggle(input.dataset.ui as keyof UISettings, input.checked);
      });
    });

    // World / data actions.
    this.bindClick('[data-action="add-rock"]', () => this.cb.onCommand({ type: 'addObstacle', kind: 'rock' }));
    this.bindClick('[data-action="add-tree"]', () => this.cb.onCommand({ type: 'addObstacle', kind: 'tree' }));
    this.bindClick('[data-action="clear-obstacles"]', () => this.cb.onCommand({ type: 'clearObstacles' }));
    this.bindClick('[data-action="export-csv"]', () => this.cb.onFile('exportCsv'));
    this.bindClick('[data-action="export-genomes"]', () => this.cb.onFile('exportGenomes'));
    this.bindClick('[data-action="export-best"]', () => this.cb.onFile('exportBest'));
    this.bindClick('[data-action="export-altitude"]', () => this.cb.onFile('exportAltitude'));
    this.bindClick('[data-action="duplicate"]', () => this.cb.onFile('duplicate'));
    this.bindClick('[data-action="new-experiment"]', () => this.cb.onFile('new'));
    this.root.querySelector('[data-region="champion"]')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-champion-action]');
      if (!btn) return;
      if (btn.dataset.championAction === 'replay') this.cb.onWatchReplay();
      else if (btn.dataset.championAction === 'export') this.cb.onFile('exportReplay');
    });

    // Population apply.
    this.bindClick('[data-action="apply-population"]', () => {
      const pop = this.root.querySelector<HTMLInputElement>('[data-pop="size"]');
      const demes = this.root.querySelector<HTMLInputElement>('[data-pop="demes"]');
      const size = Math.round(Number(pop?.value));
      const count = Math.round(Number(demes?.value));
      if (!Number.isFinite(size) || !Number.isFinite(count)) return;
      if (size < 10 || size > 200) {
        this.cb.onLiveConfig({ populationSize: Math.min(200, Math.max(10, size)) });
      }
      this.cb.onApplyPopulation({ populationSize: Math.min(200, Math.max(10, size || 50)), populationCount: Math.min(20, Math.max(1, count || 10)) });
    });

    // Food actions.
    this.bindClick('[data-action="unlock-next"]', () => this.cb.onCommand({ type: 'unlockNextTier' }));
    this.bindClick('[data-action="place-apple"]', () => {
      const input = this.root.querySelector<HTMLInputElement>('[data-food="new-height"]');
      const h = Math.min(160, Math.max(0.1, Number(input?.value) || 1));
      this.cb.onPlaceApple(h);
    });
    this.bindClick('[data-action="relocate-selected-apple"]', () => {
      if (this.selectedAppleId) this.cb.onRelocateApple(this.selectedAppleId);
    });

    // Environment presets.
    this.root.querySelectorAll<HTMLButtonElement>('[data-env-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.envPreset === 'calm') this.cb.onLiveConfig({ windX: 0, windZ: 0 });
        else if (btn.dataset.envPreset === 'earth') this.cb.onLiveConfig({ gravityScale: 1, airDensity: 1.225, windX: 0, windZ: 0 });
        else if (btn.dataset.envPreset === 'windy') this.cb.onLiveConfig({ windX: 6, windZ: -3.5 });
      });
    });

    // Flight target (flight mode).
    this.root.querySelectorAll<HTMLButtonElement>('[data-target]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onFlightTarget(Number(btn.dataset.target)));
    });

    // Generic live config inputs (ranges, numbers, checkboxes).
    this.root.querySelectorAll<HTMLInputElement>('[data-cfg]').forEach((input) => {
      const key = input.dataset.cfg as keyof SimConfig;
      const type = input.type;
      const handler = () => {
        if (type === 'checkbox') {
          input.checked = input.checked;
          this.setToggleVisual(input);
          this.cb.onLiveConfig({ [key]: input.checked } as Partial<SimConfig>);
          if (key === 'inheritLearnedTraits') {
            const note = this.root.querySelector<HTMLElement>('[data-learn-warning]');
            if (note) note.classList.toggle('on', input.checked);
          }
          return;
        }
        const fmt = this.formatters.get(input.dataset.cfg!);
        const raw = input.valueAsNumber;
        if (!Number.isFinite(raw)) return;
        const value = raw * (fmt?.scale ?? 1);
        this.updateOutput(input, raw, fmt);
        this.paintRange(input);
        this.cb.onLiveConfig({ [key]: value } as Partial<SimConfig>);
      };
      if (type === 'range') {
        input.addEventListener('input', handler);
      } else {
        input.addEventListener('change', handler);
      }
    });
  }

  private bindClick(selector: string, fn: () => void): void {
    const el = this.root.querySelector<HTMLElement>(selector);
    el?.addEventListener('click', fn);
  }

  private setTab(tab: TabName): void {
    this.tab = tab;
    this.root.querySelectorAll<HTMLElement>('.left-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    this.root.querySelectorAll<HTMLElement>('.tab-panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === tab));
    this.root.querySelector('.left-content')?.scrollTo({ top: 0 });
    if (this.snap) this.update(this.snap);
  }

  // ---------------------------------------------------------------------------
  // Static markup
  // ---------------------------------------------------------------------------

  private modesHtml(): string {
    const modes: SimMode[] = ['natural', 'laboratory', 'flight'];
    const icons: Record<SimMode, string> = { natural: 'dna', laboratory: 'flask', flight: 'flag' };
    return `<div class="mode-list">
      ${modes
        .map(
          (m) => `<button type="button" class="mode-card" data-mode="${m}">
            <span class="mode-icon">${icon(icons[m], 17)}</span>
            <span class="mode-copy"><b>${MODE_LABEL[m]}</b><small>${MODE_BLURB[m]}</small></span>
          </button>`,
        )
        .join('')}
    </div>`;
  }

  private worldTabHtml(): string {
    return `
      <div class="form-section">
        <div class="section-kicker">Simulation mode</div>
        ${this.modesHtml()}
        <p class="micro-note">Switching mode applies an environment preset and restarts generation 1. No evolutionary outcome is encoded in any preset.</p>
      </div>
      <div class="form-section">
        <div class="section-kicker">World overlays</div>
        <label class="toggle-row"><div><span class="toggle-title">Ground grid</span><small>1 m metric reference grid at the arena floor</small></div><input type="checkbox" data-ui="grid" /><span class="toggle-ui"></span></label>
        <label class="toggle-row"><div><span class="toggle-title">World labels</span><small>Apple heights and selected organism tag</small></div><input type="checkbox" data-ui="labels" checked /><span class="toggle-ui"></span></label>
        <label class="toggle-row"><div><span class="toggle-title">Physics debug</span><small>Velocity, heading, aero lift / weight, body radius and nearest-food vector</small></div><input type="checkbox" data-ui="debug" /><span class="toggle-ui"></span></label>
        <label class="toggle-row"><div><span class="toggle-title">Low-performance mode</span><small>Lower resolution, no bloom or shadows, fewer grass tufts &amp; clouds</small></div><input type="checkbox" data-ui="lowPerf" /><span class="toggle-ui"></span></label>
      </div>
      ${this.environmentTabHtml()}
      <div class="form-section">
        <div class="section-kicker">World editor</div>
        <div class="world-summary" data-region="world-summary"></div>
        <div class="inline-row wrap">
          <button type="button" class="btn btn-ghost btn-sm" data-action="add-rock">${icon('plus', 13)} Boulder</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="add-tree">${icon('plus', 13)} Tree</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="clear-obstacles">Clear added</button>
        </div>
        <div class="custom-obstacle-list" data-region="obstacles"></div>
        <p class="micro-note">Natural trees, boulders and ponds come from the seed. Added obstacles become real colliders for every organism. 1 world unit = 1 metre.</p>
      </div>
      <div class="form-section">
        <div class="section-kicker">Experiment data</div>
        <div class="champion-card" data-region="champion"></div>
        <div class="btn-grid">
          <button type="button" class="btn btn-ghost btn-sm" data-action="export-csv">${icon('download', 14)} History CSV</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="export-genomes">${icon('dna', 14)} Genomes JSON</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="export-best">${icon('save', 14)} Best organism</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="export-altitude">${icon('target', 14)} Altitude champion</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="duplicate">${icon('copy', 14)} Duplicate</button>
        </div>
        <button type="button" class="btn btn-ghost btn-sm full-width" data-action="new-experiment">${icon('sparkles', 14)} New experiment · fresh seed</button>
      </div>`;
  }

  private rangeField(id: string, key: keyof SimConfig, label: string, min: number, max: number, step: number, format: (v: number) => string, scale = 1, hint = ''): string {
    this.formatters.set(key, { format, scale });
    return `<div class="field">
      <div class="field-head"><label for="${id}">${label}</label><output data-out="${key}"></output></div>
      <input type="range" id="${id}" data-cfg="${key}" min="${min}" max="${max}" step="${step}" />
      ${hint ? `<div class="field-hint">${hint}</div>` : ''}
    </div>`;
  }

  private numField(id: string, attr: string, label: string, min: number, max: number, step: number, hint = ''): string {
    return `<div class="field">
      <div class="field-head"><label for="${id}">${label}</label></div>
      <input type="number" id="${id}" class="input mono" ${attr} min="${min}" max="${max}" step="${step}" />
      ${hint ? `<div class="field-hint">${hint}</div>` : ''}
    </div>`;
  }

  private toggleHtml(key: string, title: string, desc: string, attr = 'data-cfg'): string {
    return `<label class="toggle-row"><div><span class="toggle-title">${title}</span><small>${desc}</small></div><input type="checkbox" ${attr}="${key}" /><span class="toggle-ui"></span></label>`;
  }

  private populationTabHtml(): string {
    return `
      <div class="form-section">
        <div class="section-kicker">Deme structure <span class="restart-tag">restart to apply</span></div>
        ${this.numField('pop-size', 'data-pop="size"', 'Population size', 10, 200, 1, 'Organisms born each generation. Default 50.')}
        ${this.numField('pop-demes', 'data-pop="demes"', 'Initial populations (demes)', 1, 20, 1, 'Each deme preserves its own founding lineage and species. Every founder varies independently in brain weights, size, roundness and colour. Default 10.')}
        <button type="button" class="btn btn-primary btn-block" data-action="apply-population">${icon('reset', 14)} Apply population &amp; restart</button>
        <p class="micro-note">Restarts at generation 1 with the same seed, world and evolution settings.</p>
      </div>
      <div class="form-section">
        <div class="section-kicker">Life cycle <span class="live-tag">live</span></div>
        ${this.rangeField('cfg-duration', 'generationDuration', 'Generation length', 10, 120, 1, (v) => `${v.toFixed(0)} s`)}
        ${this.rangeField('cfg-lifespan', 'maxLifespan', 'Maximum lifespan', 15, 180, 1, (v) => `${v.toFixed(0)} s`)}
        ${this.rangeField('cfg-repro', 'reproductionThreshold', 'Reproduction threshold', 20, 90, 1, (v) => `${(v * 100).toFixed(0)}% energy`, 0.01)}
        ${this.rangeField('cfg-minage', 'minReproAge', 'Minimum reproductive age', 0.5, 20, 0.5, (v) => `${v.toFixed(1)} s`)}
        ${this.rangeField('cfg-initial-energy', 'initialEnergyFraction', 'Starting energy', 15, 70, 1, (v) => `${(v * 100).toFixed(0)}%`, 0.01)}
      </div>
      <div class="note-card">
        ${icon('info', 15)}
        <p>At generation end, only <b>living</b> organisms with energy at or above the reproduction threshold may parent the next generation. Dead organisms never reproduce. Every offspring is a new genome; parents are archived with their full lineage.</p>
      </div>`;
  }

  private foodTabHtml(): string {
    return `
      <div class="form-section">
        <div class="section-kicker">Vertical challenge</div>
        ${this.toggleHtml('adaptiveChallenge', 'Adaptive progression', 'Locked tiers open only after the frontier tier is consistently eaten.')}
        ${this.rangeField('cfg-unlockgens', 'unlockGenerations', 'Consecutive successful generations', 1, 8, 1, (v) => `${v.toFixed(0)} gen`)}
        ${this.rangeField('cfg-minconsumers', 'minFrontierConsumers', 'Minimum frontier consumers', 1, 12, 1, (v) => `${v.toFixed(0)} org`)}
        <div class="frontier-card" data-region="frontier"></div>
        <div class="inline-row">
          <button type="button" class="btn btn-ghost btn-sm" data-action="unlock-next">${icon('arrowRight', 13)} Unlock next tier</button>
          <div class="target-group" data-region="targets"></div>
        </div>
        <p class="micro-note">The adaptive system watches <b>measured consumption</b> at the frontier tier, never the generation counter. Manual unlocks are an experimenter intervention and are logged.</p>
      </div>
      <div class="form-section">
        <div class="section-kicker">Tier ladder</div>
        <div class="tier-list" data-region="tiers"></div>
      </div>
      <div class="form-section">
        <div class="section-kicker">Place food</div>
        <div class="inline-row">
          <input type="number" class="input mono" data-food="new-height" value="1.0" min="0.1" max="160" step="0.1" aria-label="New apple height in metres" />
          <span class="unit-suffix">m AGL</span>
          <button type="button" class="btn btn-primary btn-sm" data-action="place-apple">${icon('pin', 13)} Place apple</button>
        </div>
        <p class="micro-note">Press <b>Place apple</b>, then click the terrain. The apple is placed at the chosen height above that spot.</p>
      </div>
      <div class="form-section">
        <div class="section-head-inline"><div class="section-kicker">Food sources</div><button type="button" class="link-btn" data-action="relocate-selected-apple">Relocate selected</button></div>
        <div class="apple-list" data-region="apples"></div>
        <p class="micro-note">Select an apple here or in the world to edit its height, energy, regen interval or position in the inspector.</p>
      </div>`;
  }

  private environmentTabHtml(): string {
    return `
      <div class="form-section">
        <div class="section-kicker">Physical environment <span class="live-tag">live</span></div>
        ${this.rangeField('cfg-gravity', 'gravityScale', 'Gravity', 0.2, 2, 0.05, (v) => `${v.toFixed(2)} × Earth`)}
        ${this.rangeField('cfg-air', 'airDensity', 'Atmospheric density', 0.2, 2, 0.025, (v) => `${v.toFixed(3)} kg/m³`)}
        ${this.rangeField('cfg-windx', 'windX', 'Wind · east (+) / west (−)', -12, 12, 0.5, (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} m/s`)}
        ${this.rangeField('cfg-windz', 'windZ', 'Wind · south (+) / north (−)', -12, 12, 0.5, (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} m/s`)}
        ${this.rangeField('cfg-time', 'timeOfDay', 'Time of day (lighting)', 6, 19.5, 0.25, (v) => `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}`)}
        <div class="inline-row wrap">
          <button type="button" class="btn btn-ghost btn-xs" data-env-preset="earth">Earth standard</button>
          <button type="button" class="btn btn-ghost btn-xs" data-env-preset="calm">Calm air</button>
          <button type="button" class="btn btn-ghost btn-xs" data-env-preset="windy">Steady wind</button>
        </div>
      </div>
      <div class="note-card">
        ${icon('wind', 15)}
        <p><b>Gravity</b> scales weight and ballistic arcs. <b>Air density</b> scales both aerodynamic lift and drag. <b>Wind</b> changes the relative airflow over bodies and wings, so it affects gliding, flapping and even parked wings.</p>
      </div>
      <div class="form-section">
        <div class="section-kicker">Atmosphere readout</div>
        <div class="readout-grid" data-region="environment-readout"></div>
      </div>`;
  }

  private evolutionTabHtml(): string {
    return `
      ${this.populationTabHtml()}
      <div class="form-section">
        <div class="section-kicker">Mutation <span class="live-tag">live</span></div>
        ${this.rangeField('cfg-mutation', 'mutationRate', 'Master mutation rate', 0, 3, 0.05, (v) => `${v.toFixed(2)} ×`)}
        ${this.rangeField('cfg-weightrate', 'weightMutationRate', 'Connection weight mutation', 0, 1, 0.05, (v) => `${(v * 100).toFixed(0)}%`)}
        ${this.rangeField('cfg-connrate', 'addConnectionRate', 'New connection rate', 0, 0.8, 0.01, (v) => `${(v * 100).toFixed(0)}%`)}
        ${this.rangeField('cfg-neuronrate', 'addNeuronRate', 'New neuron rate', 0, 0.3, 0.005, (v) => `${(v * 100).toFixed(1)}%`)}
        ${this.rangeField('cfg-morphrate', 'morphMutationRate', 'Body gene mutation', 0, 0.9, 0.02, (v) => `${(v * 100).toFixed(0)}%`)}
        ${this.rangeField('cfg-apprate', 'appendageAddRate', 'New appendage bud rate', 0, 0.2, 0.005, (v) => `${(v * 100).toFixed(1)}%`)}
        ${this.rangeField('cfg-crossover', 'crossoverRate', 'Crossover (vs cloning)', 0, 1, 0.05, (v) => `${(v * 100).toFixed(0)}%`)}
        ${this.rangeField('cfg-compat', 'compatibilityThreshold', 'Speciation threshold', 0.4, 4, 0.05, (v) => `${v.toFixed(2)} δ`)}
        <p class="micro-note">Rates apply to offspring from the next completed generation. Structural mutations: add / delete connection, split connection with a new neuron, activation change, bias change, limb-bud addition / deletion. No complexity is ever added by a timer.</p>
      </div>
      <div class="form-section">
        <div class="section-kicker">Lifetime learning vs inheritance</div>
        ${this.toggleHtml('learningEnabled', 'Lifetime learning', 'Reward-modulated plasticity changes this body’s phenotype weights during its life.')}
        ${this.rangeField('cfg-learning', 'learningRate', 'Learning rate η', 0, 0.01, 0.0005, (v) => v.toFixed(4))}
        ${this.toggleHtml('inheritLearnedTraits', 'Inherit learned traits (cultural experiment)', 'OFF by default: offspring inherit the genome only. ON blends a fraction of each parent’s learned weights into its gamete.')}
        <div class="learn-warning" data-learn-warning>${icon('alert', 14)} <span>Lamarckian / cultural inheritance is enabled. This is an explicit experiment, not the baseline rule.</span></div>
        ${this.rangeField('cfg-inheritrate', 'learnedInheritanceRate', 'Learned-weight inheritance blend', 0, 1, 0.05, (v) => `${(v * 100).toFixed(0)}%`)}
      </div>
      <div class="note-card">
        ${icon('cpu', 15)}
        <p><b>Cost of complexity.</b> Every neuron, connection and percent of learning rate adds metabolic drain. Selection never sees neuron count directly. A larger brain must pay for itself through food reached, survival and reproduction.</p>
      </div>`;
  }

  private speciesTabHtml(): string {
    return `
      <div class="form-section">
        <div class="species-summary" data-region="species-summary"></div>
        <div class="species-list" data-region="species-list"></div>
      </div>
      <div class="form-section">
        <div class="section-kicker">Compare two lineages</div>
        <div class="compare-selects">
          <select class="select" data-compare="a" aria-label="First species"></select>
          <span class="vs">vs</span>
          <select class="select" data-compare="b" aria-label="Second species"></select>
        </div>
        <div class="compare-table" data-region="species-compare"></div>
        <p class="micro-note">Species are grouped by a compatibility distance over neural weights, topology, biases and body structure. Lineages with no descendants for a generation are recorded as extinct.</p>
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // Sync
  // ---------------------------------------------------------------------------

  syncConfig(config: SimConfig): void {
    this.cfg = config;
    this.root.querySelectorAll<HTMLInputElement>('[data-cfg]').forEach((input) => {
      const key = input.dataset.cfg as keyof SimConfig;
      const raw = config[key];
      if (input.type === 'checkbox') {
        input.checked = !!raw;
        this.setToggleVisual(input);
        if (key === 'inheritLearnedTraits') {
          const note = this.root.querySelector<HTMLElement>('[data-learn-warning]');
          if (note) note.classList.toggle('on', input.checked);
        }
        return;
      }
      const fmt = this.formatters.get(key);
      const display = typeof raw === 'number' ? raw / (fmt?.scale ?? 1) : Number(raw);
      input.value = String(display);
      this.updateOutput(input, display, fmt);
      this.paintRange(input);
    });
    const pop = this.root.querySelector<HTMLInputElement>('[data-pop="size"]');
    const demes = this.root.querySelector<HTMLInputElement>('[data-pop="demes"]');
    if (pop) pop.value = String(config.populationSize);
    if (demes) demes.value = String(config.populationCount);
    // Mode buttons active state.
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === config.mode);
    });
    // Target buttons.
    this.root.querySelectorAll<HTMLButtonElement>('[data-target]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.target) === config.flightTargetHeight);
    });
  }

  setUiSettings(settings: UISettings): void {
    this.uiSettings = { ...settings };
    this.root.querySelectorAll<HTMLInputElement>('[data-ui]').forEach((input) => {
      input.checked = !!settings[input.dataset.ui as keyof UISettings];
      this.setToggleVisual(input);
    });
  }

  private setToggleVisual(input: HTMLInputElement): void {
    const label = input.closest('.toggle-row');
    label?.classList.toggle('on', input.checked);
  }

  private paintRange(input: HTMLInputElement): void {
    if (input.type !== 'range') return;
    const min = Number(input.min);
    const max = Number(input.max);
    const v = input.valueAsNumber;
    const pct = Number.isFinite(v) ? ((v - min) / Math.max(1e-9, max - min)) * 100 : 0;
    input.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct)).toFixed(1)}%`);
  }

  private updateOutput(input: HTMLInputElement, raw: number, fmt?: RangeFmt): void {
    const key = input.dataset.cfg;
    if (!key) return;
    const out = this.root.querySelector<HTMLOutputElement>(`[data-out="${key}"]`);
    if (out) {
      out.textContent = fmt ? fmt.format(raw) : raw.toFixed(2);
    }
  }

  update(snapshot: Snapshot): void {
    this.snap = snapshot;
    this.selectedAppleId = snapshot.selectedAppleId;
    // Selected apple is no longer present after deletion.
    if (this.selectedAppleId === null) {
      // nothing to do; list rebuild reflects no selection
    }
    this.updateWorld(snapshot);
    this.updateFood(snapshot);
    this.updateEnvironmentReadout(snapshot);
    if (this.tab === 'species') this.updateSpecies(snapshot);
    // Always keep species summary/cache fresh for when the tab opens.
    if (this.tab !== 'species') {
      this.speciesSig = '';
    }
  }

  private updateWorld(snapshot: Snapshot): void {
    const sumEl = this.root.querySelector<HTMLElement>('[data-region="world-summary"]');
    if (sumEl && snapshot.config.mode) {
      const seedHex = snapshot.seed.toString(16).toUpperCase().padStart(8, '0');
      sumEl.innerHTML = `
        <div><span>Seed</span><b class="mono">${seedHex}</b></div>
        <div><span>Arena diameter</span><b>68 m</b></div>
        <div><span>Natural terrain</span><b>seed-generated hills, trees, rocks &amp; 3 ponds</b></div>
        <div><span>Experimenter obstacles</span><b>${snapshot.customObstacles.length}</b></div>
        <div><span>Air density</span><b>${snapshot.config.airDensity.toFixed(3)} kg/m³</b></div>
        <div><span>Gravity</span><b>${snapshot.config.gravityScale.toFixed(2)} g</b></div>`;
    }
    const champion = snapshot.altitudeChampion;
    const champEl = this.root.querySelector<HTMLElement>('[data-region="champion"]');
    const champSig = champion
      ? `${champion.organismId}:${champion.maxAltitudeAGL.toFixed(3)}:${champion.name}:${champion.generation}:${champion.speciesName}:${champion.replay.length}:${(champion.replay[champion.replay.length - 1]?.t ?? 0).toFixed(1)}`
      : 'none';
    if (champEl && champSig !== this.championSig) {
      this.championSig = champSig;
      if (champion) {
        const sp = snapshot.species.find((x) => x.id === champion.speciesId);
        const frames = champion.replay ?? [];
        const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0;
        champEl.innerHTML = `
          <div class="champion-label">${icon('target', 12)} Saved altitude champion</div>
          <div class="champion-row"><b>${escapeXml(champion.name)}</b><span class="mono">${champion.maxAltitudeAGL.toFixed(2)} m</span></div>
          <div class="champion-meta">${escapeXml(champion.organismId)} · ${sp ? `SP-${String(sp.id).padStart(2, '0')} ${escapeXml(sp.name)}` : 'unknown species'} · G${champion.generation} · ${(champion.growthAtCapture * 100).toFixed(0)}% grown</div>
          <div class="champion-meta">genome + ${champion.effectiveWeights.length} weights (inherited &amp; learned) + stats · replay ${frames.length} frames / ${span.toFixed(1)} s</div>
          ${frames.length > 0 ? `<div class="champion-actions"><button type="button" class="btn btn-primary btn-xs" data-champion-action="replay" title="Watch this altitude record in 3D with an attached camera">${icon('play', 11)} Watch replay</button><button type="button" class="btn btn-ghost btn-xs" data-champion-action="export" title="Save only this replay trajectory as JSON">${icon('download', 11)} Save replay</button></div>` : ''}`;
      } else {
        champEl.innerHTML = `<div class="champion-empty">No altitude record yet. The first organism to set a height record has its genome, weights and statistics frozen here automatically and kept for export.</div>`;
      }
    }

    const obsSig = snapshot.customObstacles.map((o) => `${o.id}:${o.kind}:${o.x.toFixed(1)}:${o.z.toFixed(1)}`).join('|');
    if (obsSig !== this.obstacleSig) {
      this.obstacleSig = obsSig;
      const el = this.root.querySelector<HTMLElement>('[data-region="obstacles"]');
      if (el) {
        el.innerHTML = snapshot.customObstacles.length
          ? snapshot.customObstacles
              .slice(-8)
              .reverse()
              .map(
                (o) => `<div class="mini-row"><span>${icon(o.kind === 'rock' ? 'layers' : 'sparkles', 12)} ${o.kind === 'rock' ? 'Boulder' : 'Tree'} <small class="mono">${o.x.toFixed(1)}, ${o.z.toFixed(1)}</small></span><button type="button" class="tiny-x" data-remove-obstacle="${escapeXml(o.id)}" title="Remove obstacle">${icon('x', 12)}</button></div>`,
              )
              .join('')
          : '';
        el.querySelectorAll<HTMLElement>('[data-remove-obstacle]').forEach((b) => {
          b.addEventListener('click', () => this.cb.onCommand({ type: 'removeObstacle', id: b.dataset.removeObstacle! }));
        });
      }
    }
  }

  private tierState(t: TierInfo, adaptive: boolean): { label: string; cls: string } {
    if (t.locked) return { label: 'Locked', cls: 'locked' };
    if (!t.active) return { label: 'Inactive', cls: 'inactive' };
    if (adaptive && t.isFrontier) return { label: 'Frontier · being tested', cls: 'frontier' };
    return { label: 'Unlocked', cls: 'open' };
  }

  private updateFood(snapshot: Snapshot): void {
    const cfg = snapshot.config;
    const frontierTier = snapshot.summary.frontierTier;
    const targetTier = snapshot.summary.targetTier;
    const sig =
      snapshot.seed +
      '|' +
      cfg.adaptiveChallenge +
      '|' +
      cfg.unlockGenerations +
      '|' +
      cfg.minFrontierConsumers +
      '|' +
      cfg.flightTargetHeight +
      '|' +
      snapshot.tiers.map((t) => `${t.tier}:${t.active ? 1 : 0}:${t.locked ? 1 : 0}:${t.apples}:${t.successGens}`).join(',');
    if (sig !== this.tierSig) {
      this.tierSig = sig;
      const frontierEl = this.root.querySelector<HTMLElement>('[data-region="frontier"]');
      if (frontierEl) {
        const f = snapshot.tiers[frontierTier];
        const next = snapshot.tiers[frontierTier + 1];
        const progress = cfg.adaptiveChallenge && f ? f.successGens : 0;
        const req = cfg.unlockGenerations;
        frontierEl.innerHTML = `
          <div class="frontier-top"><span>Current frontier</span><b>${f ? `${f.height} m` : '—'}</b></div>
          <div class="pips">${Array.from({ length: Math.min(8, req) }, (_, i) => `<i class="${i < progress ? 'on' : ''}"></i>`).join('')}<span>${progress} / ${req} consecutive successful generations</span></div>
          <div class="frontier-next">${next && next.tier <= targetTier ? `Next unlock → <b>${next.height} m</b>${next.locked ? '' : ' (already unlocked)'}` : '<b>Final tier unlocked</b> — the ladder is complete.'}</div>`;
      }
      const targetEl = this.root.querySelector<HTMLElement>('[data-region="targets"]');
      if (targetEl) {
        targetEl.innerHTML =
          cfg.mode === 'flight'
            ? `<span class="target-label">Target</span>${TARGET_HEIGHT_OPTIONS.map((h) => `<button type="button" class="seg-btn ${cfg.flightTargetHeight === h ? 'active' : ''}" data-target="${h}">${h} m</button>`).join('')}`
            : '';
        targetEl.querySelectorAll<HTMLButtonElement>('[data-target]').forEach((btn) => {
          btn.addEventListener('click', () => this.cb.onFlightTarget(Number(btn.dataset.target)));
        });
      }
      const tiersEl = this.root.querySelector<HTMLElement>('[data-region="tiers"]');
      if (tiersEl) {
        tiersEl.innerHTML = snapshot.tiers
          .map((t) => {
            const st = this.tierState(t, cfg.adaptiveChallenge);
            const beyond = t.tier > targetTier;
            const canToggle = !t.locked && !beyond;
            const check = `<input type="checkbox" class="tier-check" data-tier-toggle="${t.tier}" ${t.active ? 'checked' : ''} ${canToggle ? '' : 'disabled'} aria-label="Toggle ${t.height} m tier" />`;
            const pips = cfg.adaptiveChallenge && t.isFrontier && !t.locked && t.tier <= targetTier ? `<span class="tier-pips">${Array.from({ length: Math.min(6, cfg.unlockGenerations) }, (_, i) => `<i class="${i < t.successGens ? 'on' : ''}"></i>`).join('')}</span>` : '';
            return `<div class="tier-row ${st.cls}">
              ${check}
              <span class="tier-height mono">${t.height} m</span>
              <span class="tier-status">${st.label}</span>
              ${pips}
              <span class="tier-count">${t.apples} apple${t.apples === 1 ? '' : 's'}</span>
            </div>`;
          })
          .join('');
        tiersEl.querySelectorAll<HTMLInputElement>('[data-tier-toggle]').forEach((input) => {
          input.addEventListener('change', () => {
            this.cb.onCommand({ type: 'setTierActive', tier: Number(input.dataset.tierToggle), active: input.checked });
          });
        });
      }
    }

    // Apple list. The timer text changes each tenth of a second while regrowing.
    const selected = snapshot.selectedAppleId ?? '';
    const appleSig = snapshot.apples
      .map((a) => `${a.id}:${a.tier}:${a.heightAGL.toFixed(2)}:${a.available ? 1 : 0}:${a.available ? 0 : Math.ceil(a.regenTimer * 2)}`)
      .join('|') + '|' + selected;
    if (appleSig !== this.appleSig) {
      this.appleSig = appleSig;
      const el = this.root.querySelector<HTMLElement>('[data-region="apples"]');
      if (el) {
        const prevScroll = el.scrollTop;
        const sorted = snapshot.apples.slice().sort((a, b) => a.tier - b.tier || b.heightAGL - a.heightAGL || (a.id < b.id ? -1 : 1));
        el.innerHTML = sorted.length
          ? sorted
              .map(
                (a) => `<button type="button" class="apple-row ${a.id === selected ? 'selected' : ''} ${a.available ? '' : 'unavailable'}" data-apple-id="${escapeXml(a.id)}">
                  <span class="apple-dot" data-ready="${a.available ? 'yes' : 'no'}"></span>
                  <span class="apple-name">${a.heightAGL < 10 ? a.heightAGL.toFixed(2) : a.heightAGL.toFixed(1)} m</span>
                  <span class="apple-meta">${a.tier + 1 > 9 ? '' : `T${a.tier + 1} · `}${a.available ? `${a.energy} energy` : `↻ ${a.regenTimer.toFixed(1)} s`}</span>
                </button>`,
              )
              .join('')
          : `<div class="empty-inline">No apples are active. Activate a tier above or place one on the terrain.</div>`;
        el.scrollTop = prevScroll;
        el.querySelectorAll<HTMLElement>('[data-apple-id]').forEach((row) => {
          row.addEventListener('click', () => this.cb.onSelectApple(row.dataset.appleId!));
        });
      }
    }
  }

  private updateEnvironmentReadout(snapshot: Snapshot): void {
    const el = this.root.querySelector<HTMLElement>('[data-region="environment-readout"]');
    if (!el) return;
    const cfg = snapshot.config;
    const wind = Math.hypot(cfg.windX, cfg.windZ);
    const dir = wind > 0.05 ? (Math.atan2(cfg.windX, cfg.windZ) * 180) / Math.PI : 0;
    const sea = cfg.airDensity > 1.1 ? 'sea-level' : cfg.airDensity > 0.55 ? 'upland' : 'thin';
    el.innerHTML = `
      <div><span>Wind speed</span><b>${wind.toFixed(1)} m/s</b></div>
      <div><span>Wind from</span><b>${wind > 0.05 ? `${((dir + 180 + 360) % 360).toFixed(0)}°` : 'calm'}</b></div>
      <div><span>Effective gravity</span><b>${(9.80665 * cfg.gravityScale).toFixed(2)} m/s²</b></div>
      <div><span>Atmosphere</span><b>${sea} · ${cfg.airDensity.toFixed(3)} kg/m³</b></div>
      <div><span>Local time</span><b>${String(Math.floor(cfg.timeOfDay)).padStart(2, '0')}:${String(Math.round((cfg.timeOfDay % 1) * 60)).padStart(2, '0')}</b></div>
      <div><span>Dynamic pressure @ 5 m/s</span><b>${(0.5 * cfg.airDensity * 25).toFixed(1)} Pa</b></div>`;
  }

  private updateSpecies(snapshot: Snapshot): void {
    const all = snapshot.species;
    const active = all.filter((s) => s.status === 'active');
    const sig = all
      .map((s) => `${s.id}:${s.status}:${s.population}:${s.extinctionGeneration ?? ''}:${s.avgFitness.toFixed(1)}:${s.bestFitness.toFixed(1)}:${s.representativeOrganismId ?? ''}:${s.age}`)
      .join('|');
    if (sig === this.speciesSig) return;
    this.speciesSig = sig;
    const sumEl = this.root.querySelector<HTMLElement>('[data-region="species-summary"]');
    if (sumEl) {
      sumEl.innerHTML = `
        <div><span>Active species</span><b class="big">${active.length}</b></div>
        <div><span>Total named</span><b class="big">${all.length}</b></div>
        <div><span>Extinct</span><b class="big">${snapshot.summary.extinctionEvents}</b></div>
        <div><span>Living species</span><b class="big">${active.filter((s) => s.population > 0).length}</b></div>`;
    }
    const listEl = this.root.querySelector<HTMLElement>('[data-region="species-list"]');
    if (listEl) {
      const prevScroll = listEl.scrollTop;
      listEl.innerHTML = all.length
        ? all
            .slice(0, 40)
            .map((s) => {
              const col = speciesColorCss(s.colorHue, 55, 62);
              const parent = s.parentSpeciesId !== null ? `← SP-${String(s.parentSpeciesId).padStart(2, '0')}` : 'founder';
              const rep = s.representativeOrganismId ? snapshot.organisms.find((o) => o.id === s.representativeOrganismId) : null;
              const repText = rep ? ` · top ${escapeXml(rep.name)}` : '';
              return `<button type="button" class="species-card ${s.status === 'extinct' ? 'extinct' : ''}" data-species-rep="${escapeXml(s.representativeOrganismId ?? '')}" data-species-id="${s.id}">
                <span class="sp-swatch" style="background:${col}"></span>
                <span class="sp-main">
                  <span class="sp-name">SP-${String(s.id).padStart(2, '0')} · ${escapeXml(s.name)}</span>
                  <span class="sp-sub">${s.status === 'active' ? `${s.population} living${repText} · avg fitness ${s.avgFitness.toFixed(1)} · best ${s.bestFitness.toFixed(1)}` : `extinct at G${s.extinctionGeneration ?? '—'} · peak fitness ${s.bestFitnessAllTime.toFixed(1)}`}</span>
                  <span class="sp-tags"><i>${s.avgNeurons.toFixed(1)} neurons</i><i>${s.wingFraction > 0 ? `${(s.wingFraction * 100).toFixed(0)}% winged` : 'no wing area'}</i><i>${s.legFraction > 0 ? `${(s.legFraction * 100).toFixed(0)}% legged` : 'limbless'}</i><i>${parent} · age ${s.age}g</i></span>
                </span>
                <span class="sp-status ${s.status}">${s.status === 'active' ? 'active' : 'extinct'}</span>
              </button>`;
            })
            .join('')
        : `<div class="empty-inline">No species recorded yet.</div>`;
      listEl.scrollTop = prevScroll;
      listEl.querySelectorAll<HTMLElement>('[data-species-rep]').forEach((card) => {
        card.addEventListener('click', () => {
          const rep = card.dataset.speciesRep;
          const id = Number(card.dataset.speciesId);
          if (rep) this.cb.onSelectOrganism(rep);
          if (this.compareA === null || this.compareA === this.compareB) this.compareA = id;
          else if (this.compareA !== id && this.compareB === null) this.compareB = id;
          this.updateCompare(snapshot);
        });
      });
    }
    this.updateCompare(snapshot);
  }

  private updateCompare(snapshot: Snapshot): void {
    const all = snapshot.species;
    const selA = this.root.querySelector<HTMLSelectElement>('[data-compare="a"]');
    const selB = this.root.querySelector<HTMLSelectElement>('[data-compare="b"]');
    const table = this.root.querySelector<HTMLElement>('[data-region="species-compare"]');
    if (!selA || !selB || !table) return;
    const active = all.filter((s) => s.status === 'active' && s.population > 0);
    if (this.compareA === null || !all.some((s) => s.id === this.compareA)) this.compareA = (active[0] ?? all[0])?.id ?? null;
    if (this.compareB === null || !all.some((s) => s.id === this.compareB)) this.compareB = (active.find((s) => s.id !== this.compareA) ?? all.find((s) => s.id !== this.compareA))?.id ?? null;
    const opts = all
      .slice(0, 40)
      .map((s) => `<option value="${s.id}">SP-${String(s.id).padStart(2, '0')} ${escapeXml(s.name)}${s.status === 'extinct' ? ' (extinct)' : ''}</option>`)
      .join('');
    if (selA.dataset.populated !== '1') {
      selA.innerHTML = opts;
      selB.innerHTML = opts;
      selA.dataset.populated = '1';
      selB.dataset.populated = '1';
      selA.onchange = () => {
        this.compareA = Number(selA.value);
        if (this.snap) this.updateCompare(this.snap);
      };
      selB.onchange = () => {
        this.compareB = Number(selB.value);
        if (this.snap) this.updateCompare(this.snap);
      };
    }
    if (selA.options.length !== all.slice(0, 40).length) {
      selA.innerHTML = opts;
      selB.innerHTML = opts;
    }
    selA.value = String(this.compareA ?? '');
    selB.value = String(this.compareB ?? '');
    const a = all.find((s) => s.id === this.compareA);
    const b = all.find((s) => s.id === this.compareB);
    if (!a || !b) {
      table.innerHTML = `<div class="empty-inline">At least two lineages are needed to compare. One will be available as soon as a new species splits.</div>`;
      return;
    }
    const row = (label: string, av: string, bv: string) => `<div class="cmp-row"><span>${label}</span><b>${av}</b><b>${bv}</b></div>`;
    table.innerHTML = `
      <div class="cmp-row head"><span></span><b>SP-${String(a.id).padStart(2, '0')}</b><b>SP-${String(b.id).padStart(2, '0')}</b></div>
      ${row('Living members', String(a.population), String(b.population))}
      ${row('Status', a.status, b.status)}
      ${row('Age (generations)', String(a.age), String(b.age))}
      ${row('Avg fitness (last eval)', a.avgFitness.toFixed(1), b.avgFitness.toFixed(1))}
      ${row('Best fitness all-time', a.bestFitnessAllTime.toFixed(1), b.bestFitnessAllTime.toFixed(1))}
      ${row('Avg neurons', a.avgNeurons.toFixed(1), b.avgNeurons.toFixed(1))}
      ${row('Avg connections', a.avgConnections.toFixed(1), b.avgConnections.toFixed(1))}
      ${row('Avg mass', `${a.avgMass.toFixed(2)} kg`, `${b.avgMass.toFixed(2)} kg`)}
      ${row('Avg appendages', a.avgAppendages.toFixed(1), b.avgAppendages.toFixed(1))}
      ${row('Wing-area carriers', `${(a.wingFraction * 100).toFixed(0)}%`, `${(b.wingFraction * 100).toFixed(0)}%`)}
      ${row('Legged carriers', `${(a.legFraction * 100).toFixed(0)}%`, `${(b.legFraction * 100).toFixed(0)}%`)}
      ${row('Avg peak altitude', `${a.avgAltitude.toFixed(2)} m`, `${b.avgAltitude.toFixed(2)} m`)}
      ${row('Avg best food height', `${a.avgFoodHeight.toFixed(2)} m`, `${b.avgFoodHeight.toFixed(2)} m`)}`;
  }
}
