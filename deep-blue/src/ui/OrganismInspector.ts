import type { OrganismRenderState, SelectedDetails, Snapshot } from '../simulation/types';
import { OrganismPreview } from '../render/OrganismPreview';
import { escapeHtml, fmt, fmtPct, fmtTime } from './format';
import { icon } from './icons';

export interface InspectorHandlers {
  onFollow: () => void;
  onOpenNetwork: () => void;
}

function row(label: string, field: string, hint = ''): string {
  return `<div class="prop-row" ${hint ? `title="${hint}"` : ''}><span class="prop-label">${label}</span><span class="prop-value" data-f="${field}">—</span></div>`;
}

/** Right sidebar: complete organism inspector with interactive close-up viewer. */
export class OrganismInspector {
  private root: HTMLElement;
  private handlers: InspectorHandlers;
  private preview: OrganismPreview;
  private previewHost: HTMLElement;
  private currentPreviewKey = '';
  private currentId: number | null = null;
  private following = false;

  constructor(container: HTMLElement, handlers: InspectorHandlers) {
    this.root = container;
    this.handlers = handlers;
    this.root.innerHTML = this.template();
    this.previewHost = this.root.querySelector<HTMLElement>('#insp-preview')!;
    this.preview = new OrganismPreview(this.previewHost);
    this.bind();
  }

  /** Recalculate canvas dimensions after the sidebar is shown or resized. */
  refreshPreview(): void {
    window.dispatchEvent(new Event('resize'));
  }

  private template(): string {
    const outputs = ['stroke', 'steer', 'trim', 'heave', 'burst'];
    return `
      <button class="right-rail" id="right-rail-toggle" type="button" title="Open specimen inspector" aria-label="Open specimen inspector">
        <span class="right-rail-ico">${icon('eye', 16)}</span><span class="right-rail-label">Inspector</span>
      </button>
      <div class="insp-head">
        <div class="insp-title-block">
          <span class="eyebrow">SPECIMEN INSPECTOR</span>
          <h2><span class="species-dot" id="insp-dot"></span><span id="insp-species">No selection</span></h2>
          <div class="insp-sub"><span id="insp-id">#—</span><span class="dot-sep">·</span><span id="insp-genline">—</span></div>
        </div>
        <div class="insp-tools">
          <button class="btn small insp-follow" id="insp-follow" type="button" title="Follow this organism with the camera">${icon('target', 14)}<span>Follow</span></button>
          <button class="side-collapse insp-collapse" id="right-collapse" type="button" title="Close inspector" aria-label="Close inspector">${icon('chevronRight', 15)}</button>
        </div>
      </div>
      <div class="insp-preview-wrap">
        <div class="insp-preview" id="insp-preview">
          <div class="preview-tag" id="insp-preview-tag">NO SPECIMEN</div>
          <div class="preview-hint">Drag to rotate · Scroll to zoom · Double-click to reset</div>
          <div class="preview-empty" id="insp-preview-empty">Select a living organism in the ocean</div>
        </div>
      </div>
      <div class="insp-vitals">
        <div class="vital">
          <div class="vital-head"><span>Energy reserve</span><b id="insp-energy-text">—</b></div>
          <div class="bar"><span class="bar-fill energy" id="insp-energy-bar"></span></div>
        </div>
        <div class="vital">
          <div class="vital-head"><span>Tissue health</span><b id="insp-health-text">—</b></div>
          <div class="bar"><span class="bar-fill health" id="insp-health-bar"></span></div>
        </div>
      </div>
      <div class="insp-scroll" id="insp-scroll">
        <section class="insp-section">
          <h3>${icon('eye', 13)} Identity</h3>
          ${row('Organism ID', 'id')}
          ${row('Species', 'species')}
          ${row('Generation of birth', 'generation')}
          ${row('Parents', 'parents')}
          ${row('Parent species', 'parentSpecies')}
          ${row('Age', 'age')}
          ${row('Born at', 'born')}
        </section>

        <section class="insp-section">
          <h3>${icon('activity', 13)} Physical properties</h3>
          ${row('Body length', 'bodyLength')}
          ${row('Body width', 'bodyWidth')}
          ${row('Body mass', 'mass')}
          ${row('Body volume', 'volume')}
          ${row('Appendages', 'appendages')}
          ${row('Muscle power trait', 'powerTrait', 'Locomotor drive scaled by body plan; actual speed emerges from physics.')}
          ${row('Current speed', 'speed')}
          ${row('Depth', 'depth')}
          ${row('Tissue density', 'density')}
          ${row('Net buoyancy', 'buoyancy', 'Buoyant force minus weight at the current water density, in newtons. Positive rises.')}
          ${row('Energy reserve', 'energy')}
        </section>

        <section class="insp-section">
          <h3>${icon('network', 13)} Neural architecture
            <button class="link-btn" id="insp-open-network" type="button">Open visualizer ${icon('arrowRight', 12)}</button>
          </h3>
          ${row('Neurons (computational)', 'neurons')}
          ${row('Connections', 'connections')}
          ${row('Enabled sensors', 'sensors')}
          ${row('Sensor list', 'sensorList')}
          <div class="output-bars">
            ${outputs.map((key) => `<div class="output-row"><span>${key}</span><div class="bar thin"><span class="bar-fill out-${key}" data-out-bar="${key}"></span></div><b data-out-val="${key}">0.00</b></div>`).join('')}
          </div>
          <p class="ctl-hint">Stroke = clamp(0.28 + drive). Burst has no baseline; steer, trim and heave are tanh outputs.</p>
        </section>

        <section class="insp-section">
          <h3>${icon('analytics', 13)} Behaviour (measured)</h3>
          ${row('Fitness index', 'fitness', 'Bounded 0–100 multi-objective index derived from actual events; not an intelligence score.')}
          ${row('Food consumed', 'food')}
          ${row('Energy assimilated', 'foodEnergy')}
          ${row('Distance travelled', 'distance')}
          ${row('Hunting success', 'hunting')}
          ${row('Predator encounters', 'encounters')}
          ${row('Successful escapes', 'escapes')}
          ${row('Offspring produced', 'offspring')}
          ${row('Collisions', 'collisions')}
          ${row('Energy spent', 'energySpent')}
        </section>

        <section class="insp-section">
          <h3>${icon('dna', 13)} Genome</h3>
          ${row('Genome ID', 'genomeId')}
          ${row('Mutation count', 'mutationCount')}
          <div class="trait-chips" id="insp-traits"></div>
          <div class="mutation-block">
            <span class="mutation-title">Major changes at birth</span>
            <div class="mutation-list" id="insp-mutations"></div>
          </div>
          <p class="ctl-hint">Structural and morphological changes are listed here; weight-only drift is summarised as “synaptic weights adjusted”.</p>
        </section>
      </div>`;
  }

  private bind(): void {
    this.root.querySelector('#insp-follow')!.addEventListener('click', () => this.handlers.onFollow());
    this.root.querySelector('#insp-open-network')!.addEventListener('click', () => this.handlers.onOpenNetwork());
  }

  private fill(field: string, text: string): void {
    this.root.querySelectorAll<HTMLElement>(`[data-f="${field}"]`).forEach((el) => {
      if (el.textContent !== text) el.textContent = text;
    });
  }

  setFollowing(following: boolean): void {
    this.following = following;
    const btn = this.root.querySelector<HTMLButtonElement>('#insp-follow');
    if (!btn) return;
    btn.classList.toggle('active', following);
    const span = btn.querySelector('span');
    if (span) span.textContent = following ? 'Following' : 'Follow';
    btn.setAttribute('aria-pressed', following ? 'true' : 'false');
  }

  update(snapshot: Snapshot): void {
    const sel = snapshot.selected;
    if (!sel) {
      this.showEmpty();
      return;
    }
    const d = sel.detail;
    const state = snapshot.organisms.find((o) => o.id === d.id) ?? null;
    const key = `${d.id}:${d.genomeId}:${d.speciesColor}`;
    if (key !== this.currentPreviewKey) {
      this.currentPreviewKey = key;
      this.currentId = d.id;
      this.preview.setOrganism(d.id, d.morph, d.speciesColor);
      const empty = this.root.querySelector<HTMLElement>('#insp-preview-empty');
      if (empty) empty.style.display = 'none';
    }
    this.preview.updateState(state);
    this.populate(d, state);
  }

  private showEmpty(): void {
    if (this.currentPreviewKey !== 'empty') {
      this.currentPreviewKey = 'empty';
      this.currentId = null;
      this.preview.setOrganism(null, null, '');
    }
    const empty = this.root.querySelector<HTMLElement>('#insp-preview-empty');
    if (empty) empty.style.display = '';
    const species = this.root.querySelector<HTMLElement>('#insp-species');
    if (species) species.textContent = 'No living organism';
    this.fillAllDash();
    this.root.querySelectorAll<HTMLElement>('[data-f]').forEach((el) => (el.textContent = '—'));
  }

  private fillAllDash(): void {
    const set = (id: string, text: string) => {
      const el = this.root.querySelector<HTMLElement>(`#${id}`);
      if (el) el.textContent = text;
    };
    set('insp-id', '#—');
    set('insp-genline', '—');
    set('insp-preview-tag', 'NO SPECIMEN');
    set('insp-energy-text', '—');
    set('insp-health-text', '—');
    const eb = this.root.querySelector<HTMLElement>('#insp-energy-bar');
    if (eb) eb.style.width = '0%';
    const hb = this.root.querySelector<HTMLElement>('#insp-health-bar');
    if (hb) hb.style.width = '0%';
    this.root.querySelectorAll<HTMLElement>('[data-out-val]').forEach((el) => (el.textContent = '0.00'));
    this.root.querySelectorAll<HTMLElement>('[data-out-bar]').forEach((el) => (el.style.width = '0%'));
    const traits = this.root.querySelector<HTMLElement>('#insp-traits');
    if (traits) traits.innerHTML = '';
    const muts = this.root.querySelector<HTMLElement>('#insp-mutations');
    if (muts) muts.innerHTML = '';
  }

  private populate(d: SelectedDetails, state: OrganismRenderState | null): void {
    const speciesEl = this.root.querySelector<HTMLElement>('#insp-species');
    if (speciesEl) speciesEl.textContent = d.speciesName;
    const dot = this.root.querySelector<HTMLElement>('#insp-dot');
    if (dot) dot.style.background = d.speciesColor;
    this.fill('id', `#${d.id}`);
    this.fill('species', d.speciesName);
    this.fill('generation', `Generation ${d.generation} (born at t=${fmtTime(d.birthTime)})`);
    this.fill('parents', d.parentIds.length ? d.parentIds.map((id) => `#${id}`).join(' × ') : 'None — founder organism');
    this.fill('parentSpecies', d.parentSpeciesId != null ? `Species #${d.parentSpeciesId}` : 'None (founding lineage)');
    this.fill('age', `${fmtTime(d.age)} (${fmt(d.age, 0)} s)`);
    this.fill('born', `t = ${fmtTime(d.birthTime)}`);

    const set = (id: string, text: string) => {
      const el = this.root.querySelector<HTMLElement>(`#${id}`);
      if (el) el.textContent = text;
    };
    set('insp-id', `#${d.id}`);
    set('insp-genline', `Generation ${d.generation} · ${d.speciesName}`);
    set('insp-preview-tag', `GEN ${d.generation} · ${d.neural.neurons} NEURON${d.neural.neurons === 1 ? '' : 'S'} · ${d.genetic.sensorCount} SENSES`);

    // Vitals.
    set('insp-energy-text', `${fmt(d.energy, 1)} / ${fmt(d.maxEnergy, 0)}  (${fmtPct(d.energyRatio, 0)})`);
    set('insp-health-text', fmtPct(d.health, 0));
    const eb = this.root.querySelector<HTMLElement>('#insp-energy-bar');
    if (eb) {
      eb.style.width = `${Math.max(0, Math.min(100, d.energyRatio * 100))}%`;
      eb.classList.toggle('low', d.energyRatio < 0.25);
    }
    const hb = this.root.querySelector<HTMLElement>('#insp-health-bar');
    if (hb) hb.style.width = `${Math.max(0, Math.min(100, d.health * 100))}%`;

    // Physical.
    this.fill('bodyLength', `${fmt(d.bodyLength, 2)} m`);
    this.fill('bodyWidth', `${fmt(d.bodyWidth, 2)} m`);
    this.fill('mass', `${fmt(d.mass, 2)} kg`);
    this.fill('volume', `${fmt(d.volume * 1000, 2)} L  (${fmt(d.volume, 4)} m³)`);
    this.fill('appendages', `${d.appendageCount} (${d.morph.segments} body/tail segments)`);
    this.fill('powerTrait', `×${fmt(d.maxSpeedTrait, 2)}`);
    this.fill('speed', `${fmt(d.currentSpeed, 2)} m/s`);
    const depthInWater = state ? Math.max(0, -state.y) : d.depth;
    this.fill('depth', `${fmt(depthInWater, 1)} m`);
    this.fill('density', `${fmt(d.density, 1)} kg/m³`);
    this.fill('buoyancy', `${d.netBuoyancy >= 0 ? '+' : ''}${fmt(d.netBuoyancy, 2)} N  (${d.netBuoyancy >= 0 ? 'rises' : 'sinks'} if still)`);
    this.fill('energy', `${fmt(d.energy, 1)} / ${fmt(d.maxEnergy, 0)} kJ`);

    // Neural.
    this.fill('neurons', `${d.neural.neurons}`);
    this.fill('connections', `${d.neural.enabledConnections} enabled / ${d.neural.connections} genes`);
    this.fill('sensors', `${d.genetic.sensorCount} enabled (${d.neural.sensors.length})`);
    this.fill('sensorList', d.neural.sensors.join(', '));
    const outputMap = new Map(d.neural.outputs.map((o) => [o.key, o]));
    this.root.querySelectorAll<HTMLElement>('[data-out-val]').forEach((el) => {
      const key = el.dataset.outVal!;
      const o = outputMap.get(key);
      if (o) el.textContent = fmt(o.value, 2);
    });
    this.root.querySelectorAll<HTMLElement>('[data-out-bar]').forEach((el) => {
      const key = el.dataset.outBar!;
      const o = outputMap.get(key);
      if (!o) return;
      const pct = key === 'stroke' || key === 'burst' ? o.value * 100 : (o.value * 0.5 + 0.5) * 100;
      el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    });

    // Behaviour.
    const b = d.behaviour;
    this.fill('fitness', `${fmt(b.fitness, 1)} / 100`);
    this.fill('food', `${fmt(b.foodConsumed, 1)} kJ taken`);
    this.fill('foodEnergy', `${fmt(b.energyConsumed, 1)} kJ`);
    this.fill('distance', `${fmt(b.distanceTravelled, 1)} m`);
    this.fill('hunting', b.huntAttempts > 0 ? `${b.kills} kills / ${b.huntAttempts} lunges (${fmtPct(b.huntingSuccess, 0)})` : `No lunges yet (${b.kills} kills)`);
    this.fill('encounters', `${b.predatorEncounters}`);
    this.fill('escapes', `${b.predatorEscapes} of ${b.predatorEncounters} encounters`);
    this.fill('offspring', `${b.offspring}`);
    this.fill('collisions', `${b.collisions}`);
    this.fill('energySpent', `${fmt(b.energySpent, 1)} kJ`);

    // Genetic.
    this.fill('genomeId', `G-${d.genomeId}`);
    this.fill('mutationCount', `${d.genetic.mutationCount}`);
    const traits = this.root.querySelector<HTMLElement>('#insp-traits');
    if (traits) {
      const m = d.morph;
      const chips = [
        `Body ${m.length.toFixed(2)} m`,
        `Width ×${m.widthRatio.toFixed(2)}`,
        `Tail ${m.tailSize.toFixed(2)}`,
        `Undulation ${m.undulation.toFixed(2)}`,
        `Fin ${m.finSize.toFixed(2)}`,
        `Flex ${m.flexibility.toFixed(2)}`,
        `Appendages ${m.appendageCount}`,
        `Camouflage ${m.camouflage.toFixed(2)}`,
        `Armour ${m.armour.toFixed(2)}`,
        `Predation ${m.predation.toFixed(2)}`,
        `Thermal tol. ${m.temperatureTolerance.toFixed(2)}`,
        `Pressure tol. ${m.pressureTolerance.toFixed(2)}`,
        `Efficiency ×${m.energyEfficiency.toFixed(2)}`,
        `Metabolism ×${m.metabolicRate.toFixed(2)}`,
      ];
      traits.innerHTML = chips.map((c) => `<span class="trait-chip">${c}</span>`).join('');
    }
    const muts = this.root.querySelector<HTMLElement>('#insp-mutations');
    if (muts) {
      const notes = d.mutationHistory.length ? d.mutationHistory : ['Founder genome — no mutation events'];
      muts.innerHTML = notes.map((n) => `<div class="mutation-item">${icon('gitBranch', 11)}<span>${escapeHtml(n)}</span></div>`).join('');
    }
    const scroll = this.root.querySelector<HTMLElement>('#insp-scroll');
    void scroll;
    void this.currentId;
    void this.following;
  }
}
