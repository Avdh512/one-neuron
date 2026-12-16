import { EVENT_INFO } from '../simulation/config';
import type { AnalyticsBundle, Snapshot, SimulationConfig, WorldConfig } from '../simulation/types';
import { fmtInt, fmtPct, getPath } from './format';
import { icon } from './icons';

export interface WorldControlHandlers {
  onLiveField: (path: string, value: number | string | boolean) => void;
  onApplyWorld: (world: WorldConfig) => void;
  onTogglePlaceFood: () => void;
  onAddFoodAtCenter: (kind: 'phytoplankton' | 'zooplankton') => void;
  onClearFood: () => void;
  onIntroducePredators: () => void;
  onOpenSpecies: () => void;
}

type FormatKind = 'num2' | 'num1' | 'num0' | 'pct' | 'pct1' | 'degC' | 'ms' | 'deg' | 'dens' | 'mult' | 'x';

function formatValue(kind: string | undefined, v: number): string {
  const k = (kind ?? 'num2') as FormatKind;
  switch (k) {
    case 'pct':
      return fmtPct(v, 0);
    case 'pct1':
      return fmtPct(v, 1);
    case 'degC':
      return `${v.toFixed(1)} °C`;
    case 'ms':
      return `${v.toFixed(2)} m/s`;
    case 'deg':
      return `${Math.round(v)}°`;
    case 'dens':
      return `${Math.round(v)} kg/m³`;
    case 'mult':
      return `${v.toFixed(2)}×`;
    case 'x':
      return `×${v.toFixed(2)}`;
    case 'num1':
      return v.toFixed(1);
    case 'num0':
      return Math.round(v).toString();
    case 'num2':
    default:
      return v.toFixed(2);
  }
}

function sliderRow(id: string, label: string, path: string, min: number, max: number, step: number, format: string, value: number, hint = ''): string {
  return `
    <div class="ctl-row" title="${hint}">
      <div class="ctl-head">
        <label for="${id}">${label}</label>
        <output for="${id}" data-out="${path}" data-format="${format}">${formatValue(format, value)}</output>
      </div>
      <input class="db-range" type="range" id="${id}" data-path="${path}" data-format="${format}" min="${min}" max="${max}" step="${step}" value="${value}" />
    </div>`;
}

function numField(label: string, path: string, value: number, min: number, max: number, step = 1, format = 'num0'): string {
  return `
    <label class="num-field">
      <span>${label}</span>
      <input type="number" class="db-num" data-path="${path}" data-format="${format}" min="${min}" max="${max}" step="${step}" value="${value}" />
    </label>`;
}

function selectRow(id: string, label: string, path: string, value: string, options: { value: string; label: string }[]): string {
  return `
    <div class="ctl-row">
      <div class="ctl-head"><label for="${id}">${label}</label></div>
      <select id="${id}" class="db-select" data-path="${path}">
        ${options.map((o) => `<option value="${o.value}" ${o.value === value ? 'selected' : ''}>${o.label}</option>`).join('')}
      </select>
    </div>`;
}

function toggleRow(label: string, path: string, checked: boolean, hint = ''): string {
  return `
    <label class="toggle-row" title="${hint}">
      <span class="toggle-copy"><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</span>
      <input type="checkbox" data-path="${path}" ${checked ? 'checked' : ''} />
      <span class="toggle-track"><span class="toggle-thumb"></span></span>
    </label>`;
}

/** Left sidebar: live world, water, food, population, evolution controls. */
export class WorldControls {
  private root: HTMLElement;
  private handlers: WorldControlHandlers;
  private worldDirty = false;
  private recent = new Set<string>();
  private clearTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private placementActive = false;

  constructor(container: HTMLElement, handlers: WorldControlHandlers, initial: SimulationConfig) {
    this.root = container;
    this.handlers = handlers;
    this.root.innerHTML = this.template(initial);
    this.bind();
    this.syncValues(initial, true);
  }

  private template(c: Required<SimulationConfig>): string {
    const w = c.world;
    const e = c.environment;
    const p = c.population;
    const ev = c.evolution;
    return `
    <div class="wc">
      <details class="wc-section" data-section="world">
        <summary>
          <span class="wc-ico">${icon('globe', 15)}</span>
          <span class="wc-title">World Geometry</span>
          <span class="wc-meta" id="wc-world-meta">${w.width} × ${w.length} × ${w.depth} m</span>
          ${icon('chevronDown', 14, 'wc-caret')}
        </summary>
        <div class="wc-body">
          <div class="field-grid three">
            <label class="num-field"><span>Width (m)</span><input type="number" class="db-num" data-world="width" min="40" max="240" step="5" value="${w.width}" /></label>
            <label class="num-field"><span>Length (m)</span><input type="number" class="db-num" data-world="length" min="40" max="240" step="5" value="${w.length}" /></label>
            <label class="num-field"><span>Depth (m)</span><input type="number" class="db-num" data-world="depth" min="20" max="11000" step="10" value="${w.depth}" /></label>
          </div>
          ${sliderRow('wc-terrain', 'Terrain complexity', 'world.terrainComplexity', 0, 1, 0.01, 'pct', w.terrainComplexity, 'Relief, boulders, coral and cave density. Applied on reset.')}
          <div class="seed-row"><span>World seed</span><code id="wc-seed">—</code><span class="seed-note">1 unit = 1 metre</span></div>
          <button class="btn full subtle" id="wc-apply-world" type="button">${icon('reset', 14)} Apply &amp; reset world</button>
          <p class="ctl-hint" id="wc-world-hint">World dimensions are rebuilt on reset. Depth up to 11,000 m spans all five ocean zones.</p>
        </div>
      </details>

      <details class="wc-section" data-section="water" open>
        <summary>
          <span class="wc-ico">${icon('waves', 15)}</span>
          <span class="wc-title">Water &amp; Light</span>
          <span class="wc-meta">live</span>
          ${icon('chevronDown', 14, 'wc-caret')}
        </summary>
        <div class="wc-body">
          ${sliderRow('wc-temp', 'Temperature', 'environment.temperature', 0, 35, 0.5, 'degC', e.temperature, 'Real constraint: temperature away from 16 °C raises upkeep; extremes injure tissue.')}
          ${sliderRow('wc-light', 'Surface light', 'environment.light', 0, 1, 0.01, 'pct', e.light, 'Drives photosynthesis in the sunlit layers and caustic/light-shaft appearance.')}
          ${sliderRow('wc-clarity', 'Water clarity', 'environment.clarity', 0.1, 1, 0.01, 'pct', e.clarity, 'Affects visibility, fog density and the range of food / organism senses.')}
          ${sliderRow('wc-current', 'Current speed', 'environment.currentSpeed', 0, 1.5, 0.01, 'ms', e.currentSpeed, 'Local water velocity; passive drift is free, staying in place is not.')}
          ${sliderRow('wc-dir', 'Current direction', 'environment.currentDirection', 0, 360, 5, 'deg', e.currentDirection, '0° = +X, 90° = +Z.')}
          ${sliderRow('wc-oxy', 'Dissolved oxygen', 'environment.oxygen', 0.1, 1.1, 0.01, 'pct', e.oxygen, 'Low oxygen raises costs, cuts thrust and can damage tissue.')}
          ${sliderRow('wc-dens', 'Water density', 'environment.density', 1000, 1040, 1, 'dens', e.density, 'kg/m³. Buoyancy is computed from this and each body’s tissue density.')}
          ${sliderRow('wc-poll', 'Pollution load', 'environment.pollution', 0, 1, 0.01, 'pct', e.pollution, 'Suppresses regeneration, clouds water and injures less armoured bodies.')}
          ${sliderRow('wc-food', 'Food availability', 'environment.foodAbundance', 0, 2, 0.05, 'mult', e.foodAbundance, 'Multiplier on patch regeneration. Does not create energy from nothing.')}
          <div class="event-chips" id="wc-active-events"></div>
        </div>
      </details>

      <details class="wc-section" data-section="food">
        <summary>
          <span class="wc-ico">${icon('leaf', 15)}</span>
          <span class="wc-title">Food &amp; Predators</span>
          <span class="wc-meta" id="wc-food-meta">—</span>
          ${icon('chevronDown', 14, 'wc-caret')}
        </summary>
        <div class="wc-body">
          <div class="mini-stats">
            <div><span>Food stock</span><strong id="wc-food-stock">—</strong></div>
            <div><span>Patches</span><strong id="wc-food-patches">—</strong></div>
            <div><span>Predators</span><strong id="wc-pred-count">—</strong></div>
            <div><span>Prey</span><strong id="wc-prey-count">—</strong></div>
          </div>
          <button class="btn full ${this.placementActive ? 'active' : ''}" id="wc-place-food" type="button">${icon('crosshair', 14)} <span>${this.placementActive ? 'Click the ocean to place…' : 'Place plankton bloom'}</span></button>
          <p class="ctl-hint">Placement mode: click anywhere on the seafloor to release five phytoplankton patches above that point.</p>
          <div class="btn-row">
            <button class="btn subtle grow" id="wc-food-center" type="button">${icon('plus', 13)} Bloom at view centre</button>
            <button class="btn subtle grow" id="wc-zoo-center" type="button">${icon('plus', 13)} Zooplankton</button>
          </div>
          <div class="btn-row">
            <button class="btn subtle grow" id="wc-predators" type="button">${icon('organisms', 14)} Introduce 6 predators</button>
            <button class="btn subtle danger grow" id="wc-clear-food" type="button">${icon('trash', 13)} Clear all food</button>
          </div>
          <p class="ctl-hint">Introduced predators are new one-neuron founders with prey senses. Clearing food stops regeneration and can collapse the ecosystem.</p>
        </div>
      </details>

      <details class="wc-section" data-section="population">
        <summary>
          <span class="wc-ico">${icon('organisms', 15)}</span>
          <span class="wc-title">Population</span>
          <span class="wc-meta" id="wc-pop-meta">50 / 90</span>
          ${icon('chevronDown', 14, 'wc-caret')}
        </summary>
        <div class="wc-body">
          <div class="field-grid two">
            ${numField('Founders on reset', 'population.initial', p.initial, 2, 320, 1, 'num0')}
            ${numField('Carrying capacity', 'population.carryingCapacity', p.carryingCapacity, 10, 320, 1, 'num0')}
            ${numField('Reproduction reserve', 'population.reproductionThreshold', p.reproductionThreshold, 35, 160, 1, 'num0')}
            ${numField('Lifespan (s)', 'population.lifespan', p.lifespan, 40, 900, 10, 'num0')}
            ${numField('Maturity age (s)', 'population.maturityAge', p.maturityAge, 5, 450, 1, 'num0')}
            ${numField('Breeding cooldown (s)', 'population.reproductionCooldown', p.reproductionCooldown, 2, 450, 1, 'num0')}
          </div>
          <p class="ctl-hint">A parent reproduces only when its energy reserve exceeds the adjusted threshold. Founders-on-reset applies to the next world reset.</p>
        </div>
      </details>

      <details class="wc-section" data-section="evolution" open>
        <summary>
          <span class="wc-ico">${icon('dna', 15)}</span>
          <span class="wc-title">Evolution &amp; Learning</span>
          <span class="wc-meta">live</span>
          ${icon('chevronDown', 14, 'wc-caret')}
        </summary>
        <div class="wc-body">
          ${sliderRow('wc-mutrate', 'Mutation rate', 'evolution.mutationRate', 0, 0.6, 0.01, 'num2', ev.mutationRate, 'Per-connection weight mutation probability × 0.55; also scales morphology and structural gates.')}
          ${sliderRow('wc-structrate', 'Structural mutation rate', 'evolution.structuralMutationRate', 0, 0.6, 0.01, 'num2', ev.structuralMutationRate, 'Chance per birth of one topology or sensor event: new neuron, connection, deletion, activation or sense.')}
          ${sliderRow('wc-wpower', 'Weight step size', 'evolution.weightMutationPower', 0.05, 1.2, 0.05, 'num2', ev.weightMutationPower, 'Standard deviation of gaussian weight perturbations.')}
          ${sliderRow('wc-compat', 'Speciation threshold', 'evolution.compatibilityThreshold', 0.3, 3, 0.05, 'num2', ev.compatibilityThreshold, 'Compatibility distance above which a newborn founds a new species.')}
          <div class="ctl-divider">Lifetime learning</div>
          ${selectRow('wc-learning', 'Learning rule', 'evolution.learningMode', ev.learningMode, [
            { value: 'hebbian', label: 'Reward-modulated Hebbian' },
            { value: 'off', label: 'Off (control)' },
          ])}
          ${sliderRow('wc-lrate', 'Learning rate', 'evolution.learningRate', 0, 0.3, 0.005, 'num2', ev.learningRate, 'Eligibility traces are reinforced or weakened by real rewards and punishments from feeding, damage and reproduction.')}
          ${selectRow('wc-inherit', 'Learning inheritance', 'evolution.inheritanceMode', ev.inheritanceMode, [
            { value: 'darwinian', label: 'Darwinian — genetic weights only' },
            { value: 'lamarckian', label: 'Lamarckian — 35% of learned offsets' },
          ])}
          <div class="ctl-divider">Species &amp; adaptive conditions</div>
          ${toggleRow('Speciation enabled', 'evolution.speciationEnabled', ev.speciationEnabled, 'Cluster diverging lineages into named species; rare species get modest breeding support.')}
          ${toggleRow('Adaptive environment', 'adaptive.enabled', c.adaptive.enabled, 'Performance-driven only — never generation-driven.')}
          ${sliderRow('wc-adapt', 'Assessment interval', 'adaptive.interval', 10, 120, 5, 'num0', c.adaptive.interval, 'Simulated seconds between performance assessments when adaptive mode is on.')}
          <p class="ctl-hint">More neurons are never rewarded by fitness. They only add metabolic upkeep, so a small effective network can beat a large useless one.</p>
        </div>
      </details>

      <button class="species-shortcut" id="wc-open-species" type="button">
        <span class="wc-ico">${icon('species', 16)}</span>
        <span><strong>Species Browser</strong><small id="wc-species-line">—</small></span>
        ${icon('arrowRight', 15)}
      </button>
    </div>`;
  }

  private bind(): void {
    this.root.addEventListener('input', (ev) => {
      const target = ev.target as HTMLInputElement | HTMLSelectElement;
      if (target.matches('[data-world]')) {
        this.worldDirty = true;
        this.updateWorldMeta();
        return;
      }
      if (!target.matches('[data-path]')) return;
      const path = target.getAttribute('data-path')!;
      if (path.startsWith('world.')) {
        this.worldDirty = true;
        return;
      }
      let value: number | string | boolean;
      if (target instanceof HTMLInputElement && target.type === 'checkbox') value = target.checked;
      else if (target instanceof HTMLInputElement && target.type === 'number') value = Number(target.value);
      else value = target.value;
      this.markRecent(path);
      this.refreshOutput(path, value);
      this.handlers.onLiveField(path, value);
    });
    this.root.addEventListener('change', (ev) => {
      const target = ev.target as HTMLInputElement | HTMLSelectElement;
      if (target.matches('[data-world]')) this.updateWorldMeta();
    });
    this.root.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('button');
      if (!btn) return;
      const id = btn.id;
      if (id === 'wc-apply-world') {
        this.handlers.onApplyWorld(this.readWorldDraft());
      } else if (id === 'wc-place-food') {
        this.handlers.onTogglePlaceFood();
      } else if (id === 'wc-food-center') {
        this.handlers.onAddFoodAtCenter('phytoplankton');
      } else if (id === 'wc-zoo-center') {
        this.handlers.onAddFoodAtCenter('zooplankton');
      } else if (id === 'wc-clear-food') {
        this.handlers.onClearFood();
      } else if (id === 'wc-predators') {
        this.handlers.onIntroducePredators();
      } else if (id === 'wc-open-species') {
        this.handlers.onOpenSpecies();
      }
    });
  }

  private markRecent(path: string): void {
    this.recent.add(path);
    const old = this.clearTimers.get(path);
    if (old) clearTimeout(old);
    this.clearTimers.set(
      path,
      setTimeout(() => {
        this.recent.delete(path);
        this.clearTimers.delete(path);
      }, 650),
    );
  }

  private refreshOutput(path: string, value: unknown): void {
    const out = this.root.querySelector<HTMLElement>(`[data-out="${path}"]`);
    if (out && typeof value === 'number') out.textContent = formatValue(out.dataset.format, value);
  }

  readWorldDraft(): WorldConfig {
    const read = (key: string, fallback: number, min: number, max: number): number => {
      const input = this.root.querySelector<HTMLInputElement>(`[data-world="${key}"]`);
      const n = input ? Number(input.value) : fallback;
      return Math.max(min, Math.min(max, Number.isFinite(n) ? n : fallback));
    };
    const c = this.currentConfig;
    return {
      width: Math.round(read('width', c.world.width, 40, 240)),
      length: Math.round(read('length', c.world.length, 40, 240)),
      depth: Math.round(read('depth', c.world.depth, 20, 11000)),
      terrainComplexity: c.world.terrainComplexity,
    };
  }

  private currentConfig!: SimulationConfig;

  /** Update field values from the current config without disturbing active/dirty inputs. */
  syncValues(config: SimulationConfig, force = false): void {
    this.currentConfig = JSON.parse(JSON.stringify(config)) as SimulationConfig;
    this.root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-path]').forEach((el) => {
      const path = el.getAttribute('data-path')!;
      if (path.startsWith('world.')) {
        // World terrain complexity is mirrored for convenience; values stay in sync locally.
        if (path === 'world.terrainComplexity') {
          const v = getPath(config, path) as number;
          if (typeof v === 'number' && (force || !this.worldDirty) && document.activeElement !== el) el.value = String(v);
          this.refreshOutput(path, v);
          this.updateWorldMeta();
        }
        return;
      }
      if (!force && (document.activeElement === el || this.recent.has(path))) return;
      const raw = getPath(config, path);
      if (raw === undefined) return;
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(raw);
      else el.value = String(raw);
      this.refreshOutput(path, raw);
    });
    if (!this.worldDirty || force) {
      this.root.querySelectorAll<HTMLInputElement>('[data-world]').forEach((el) => {
        const key = el.getAttribute('data-world') as keyof WorldConfig;
        if (force || (document.activeElement !== el && !this.worldDirty)) el.value = String(config.world[key]);
      });
      if (force) this.worldDirty = false;
      this.updateWorldMeta();
    }
    // Apply-world button state.
    const btn = this.root.querySelector<HTMLButtonElement>('#wc-apply-world');
    if (btn) {
      btn.classList.toggle('dirty', this.worldDirty);
      btn.innerHTML = `${icon('reset', 14)} ${this.worldDirty ? 'Apply & reset world (unsaved geometry)' : 'Apply & reset world'}`;
    }
  }

  private updateWorldMeta(): void {
    const c = this.currentConfig;
    const read = (key: keyof WorldConfig) => {
      const el = this.root.querySelector<HTMLInputElement>(`[data-world="${key}"]`);
      return el ? Number(el.value) : (c.world[key] as number);
    };
    const terrain = c.world.terrainComplexity;
    const terrainEl = this.root.querySelector<HTMLInputElement>('[data-path="world.terrainComplexity"]');
    const terrainValue = terrainEl ? Number(terrainEl.value) : terrain;
    const meta = this.root.querySelector<HTMLElement>('#wc-world-meta');
    if (meta) meta.textContent = `${Math.round(read('width'))} × ${Math.round(read('length'))} × ${Math.round(read('depth'))} m`;
    // Keep local draft config used by readWorldDraft in sync with terrain and geometry.
    c.world.width = Math.round(read('width'));
    c.world.length = Math.round(read('length'));
    c.world.depth = Math.round(read('depth'));
    c.world.terrainComplexity = terrainValue;
    this.refreshOutput('world.terrainComplexity', terrainValue);
  }

  setSeed(seed: number): void {
    const el = this.root.querySelector<HTMLElement>('#wc-seed');
    if (el) el.textContent = String(seed);
  }

  setPlacementMode(active: boolean): void {
    this.placementActive = active;
    const btn = this.root.querySelector<HTMLButtonElement>('#wc-place-food');
    if (btn) {
      btn.classList.toggle('active', active);
      const span = btn.querySelector('span');
      if (span) span.textContent = active ? 'Click the ocean to place…' : 'Place plankton bloom';
    }
  }

  markWorldDirty(): void {
    this.worldDirty = true;
    this.updateWorldMeta();
  }

  /** Update lightweight live metrics and active event chips. */
  syncLive(snapshot: Snapshot, _analytics: AnalyticsBundle | null): void {
    const s = snapshot.summary;
    const set = (id: string, text: string) => {
      const el = this.root.querySelector<HTMLElement>(`#${id}`);
      if (el) el.textContent = text;
    };
    set('wc-food-stock', `${Math.round(s.foodStock)} / ${Math.round(s.foodCapacity)}`);
    set('wc-food-patches', `${s.foodPatches}`);
    set('wc-pred-count', `${s.predators}`);
    set('wc-prey-count', `${s.prey}`);
    set('wc-food-meta', `${Math.round(s.foodStock)} kJ`);
    set('wc-pop-meta', `${s.population} / ${snapshot.world.depth > 0 ? '' : ''}${this.currentConfig.population.carryingCapacity}`);
    set('wc-species-line', `${s.speciesCount} living · ${s.extinctSpecies} extinct · ${s.speciations} budding events`);
    const chips = this.root.querySelector<HTMLElement>('#wc-active-events');
    if (chips) {
      if (s.activeEvents.length === 0) {
        chips.innerHTML = `<span class="muted-mini">No transient events active.</span>`;
      } else {
        chips.innerHTML = s.activeEvents
          .map((ev) => `<span class="event-chip" title="${EVENT_INFO.find((e) => e.kind === ev.kind)?.description ?? ''}">${ev.label} <b>${Math.ceil(ev.remaining)}s</b></span>`)
          .join('');
      }
    }
  }

  refreshWorldDisabled(): void {
    // Reserved for future locking; buttons remain interactive during play.
  }
}
