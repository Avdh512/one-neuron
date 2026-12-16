import { ACTUATORS, ACT_LABEL, clamp } from '../ai/constants';
import type { LineageRelative, OrganismSnapshot, SelectedDetails, Snapshot, SpeciesSnapshot } from '../core/types';
import { speciesColorCss } from '../rendering/colors';
import { InspectorView } from '../rendering/InspectorView';
import { escapeXml } from './charts';
import { icon } from './icons';

export interface InspectorCallbacks {
  onClose: () => void;
  onFollow: (organismId: string) => void;
  onFocus: (organismId: string) => void;
  onRelocateApple: (appleId: string) => void;
  onRemoveApple: (appleId: string) => void;
  onUpdateApple: (appleId: string, patch: { heightAGL?: number }) => void;
  onSelectBest: () => void;
}

type Mode = 'empty' | 'organism' | 'apple';

const FIT_CAPS: Record<string, number> = {
  sustenance: 24,
  altitude: 56,
  flight: 46,
  locomotion: 1.5,
  survival: 2.4,
  penalties: 6,
};

export class InspectorPanel {
  private root: HTMLElement;
  private cb: InspectorCallbacks;
  private view: InspectorView;
  private mode: Mode = 'empty';
  private bodySig = '';
  private appleSig = '';
  private fields = new Map<string, HTMLElement>();
  private els: Record<string, HTMLElement> = {};
  private curSnap: Snapshot | null = null;
  private curOrg: OrganismSnapshot | null = null;
  private curDetails: SelectedDetails | null = null;
  private curAppleId: string | null = null;

  constructor(root: HTMLElement, cb: InspectorCallbacks) {
    this.root = root;
    this.cb = cb;
    root.innerHTML = `
      <div class="panel-head inspector-head">
        <div><div class="eyebrow">Organism inspector</div><div class="panel-title">Specimen</div></div>
        <span class="head-hint">${icon('info', 14)} live</span>
      </div>
      <div class="inspector-scroll" data-insp="scroll">
        <div class="insp-empty" data-insp="empty">
          <div class="empty-orb">${icon('search', 24)}</div>
          <div class="empty-title">No specimen selected</div>
          <p>Click an organism in the 3D world, or choose a species card, to open its live vitals, neural signals and heritable genome.</p>
          <button type="button" class="btn btn-ghost btn-sm" data-insp="best">${icon('sparkles', 14)} Inspect top organism</button>
          <div class="insp-empty-stats">
            <div><span>Generation</span><b data-ie="gen">—</b></div>
            <div><span>Living</span><b data-ie="alive">—</b></div>
            <div><span>Species</span><b data-ie="species">—</b></div>
            <div><span>Frontier</span><b data-ie="frontier">—</b></div>
          </div>
        </div>

        <div class="insp-organism" data-insp="organism" style="display:none">
          <div class="insp-topline">
            <div class="insp-id-block">
              <div class="insp-id" data-f="o-name" title="Click to attach the follow camera to this organism">—</div>
              <div class="insp-id-sub"><span class="mono" data-f="o-id">—</span><span class="sep">·</span><span data-f="o-origin">—</span></div>
              <div class="insp-species"><i data-f="o-species-dot"></i><span data-f="o-species">—</span></div>
            </div>
            <div class="insp-actions">
              <button type="button" class="icon-btn" data-act="focus" title="Center camera on this organism">${icon('target', 15)}</button>
              <button type="button" class="btn btn-ghost btn-xs" data-act="follow" title="Follow with the camera">${icon('camera', 13)} Follow</button>
              <button type="button" class="icon-btn" data-act="close" title="Clear selection">${icon('x', 15)}</button>
            </div>
          </div>
          <div class="closeup-stage">
            <canvas class="closeup-canvas" data-insp="canvas"></canvas>
            <div class="closeup-badge" data-f="o-activity">Grounded</div>
            <div class="closeup-hint">drag to orbit · scroll to zoom</div>
            <div class="closeup-corner"></div>
          </div>
          <div class="energy-panel">
            <div class="energy-top"><span>Energy</span><b><span data-f="o-energy">0</span> <small>/ <span data-f="o-maxenergy">100</span> units</small></b></div>
            <div class="energy-track"><div class="energy-fill" data-bar="energy"></div></div>
            <div class="energy-foot"><span>Reproduction threshold <b data-f="o-threshold">50</b></span><span data-f="o-energy-state">—</span></div>
          </div>
          <div data-insp="org-body"></div>
        </div>

        <div class="insp-apple" data-insp="apple" style="display:none">
          <div class="insp-topline">
            <div class="insp-id-block">
              <div class="insp-id">Food source</div>
              <div class="insp-species"><i class="apple-dot"></i><span data-af="title">Apple</span></div>
            </div>
            <div class="insp-actions">
              <button type="button" class="icon-btn" data-act="apple-close" title="Clear selection">${icon('x', 15)}</button>
            </div>
          </div>
          <div class="apple-card-visual">
            <div class="apple-glow"></div>
            <div class="apple-glyph">${icon('apple', 46)}</div>
            <div class="apple-status" data-af="status">Ripe</div>
          </div>
          <div class="kv-grid">
            <div><span>Height AGL</span><b data-af="height">—</b></div>
            <div><span>Tier band</span><b data-af="tier">—</b></div>
            <div><span>Energy value</span><b data-af="energy">—</b></div>
            <div><span>Regen interval</span><b data-af="regen">—</b></div>
            <div><span>Consumed</span><b data-af="consumed">—</b></div>
            <div><span>Beacon radius</span><b data-af="radius">—</b></div>
            <div><span>Position X</span><b data-af="x">—</b></div>
            <div><span>Position Z</span><b data-af="z">—</b></div>
          </div>
          <div class="insp-form">
            <label class="field-label" for="apple-height-input">Raise / lower apple (metres AGL)</label>
            <div class="inline-row">
              <input type="number" id="apple-height-input" class="input mono" data-af="height-input" min="0.1" max="160" step="0.1" />
              <button type="button" class="btn btn-primary btn-sm" data-act="apple-apply">Set height</button>
            </div>
            <div class="insp-form-row">
              <button type="button" class="btn btn-ghost btn-sm" data-act="apple-relocate">${icon('pin', 14)} Relocate on terrain</button>
              <button type="button" class="btn btn-danger-ghost btn-sm" data-act="apple-remove">${icon('trash', 14)} Remove</button>
            </div>
            <p class="micro-note">Changing height moves the apple into the matching challenge band. The next generation and the ecosystem both feel the change immediately.</p>
          </div>
        </div>
      </div>`;

    this.els = {
      empty: root.querySelector('[data-insp="empty"]') as HTMLElement,
      organism: root.querySelector('[data-insp="organism"]') as HTMLElement,
      apple: root.querySelector('[data-insp="apple"]') as HTMLElement,
      orgBody: root.querySelector('[data-insp="org-body"]') as HTMLElement,
    };
    const canvas = root.querySelector('[data-insp="canvas"]') as HTMLCanvasElement;
    this.view = new InspectorView(canvas);

    (root.querySelector('[data-act="close"]') as HTMLElement).addEventListener('click', () => this.cb.onClose());
    (root.querySelector('[data-act="focus"]') as HTMLElement).addEventListener('click', () => {
      if (this.curOrg) this.cb.onFocus(this.curOrg.id);
    });
    (root.querySelector('[data-act="follow"]') as HTMLElement).addEventListener('click', () => {
      if (this.curOrg) this.cb.onFollow(this.curOrg.id);
    });
    const nameEl = root.querySelector<HTMLElement>('[data-f="o-name"]');
    nameEl?.addEventListener('click', () => {
      if (this.curOrg) this.cb.onFollow(this.curOrg.id);
    });
    (root.querySelector('[data-insp="best"]') as HTMLElement).addEventListener('click', () => this.cb.onSelectBest());
    (root.querySelector('[data-act="apple-close"]') as HTMLElement).addEventListener('click', () => this.cb.onClose());
    (root.querySelector('[data-act="apple-relocate"]') as HTMLElement).addEventListener('click', () => {
      if (this.curAppleId) this.cb.onRelocateApple(this.curAppleId);
    });
    (root.querySelector('[data-act="apple-remove"]') as HTMLElement).addEventListener('click', () => {
      if (this.curAppleId) this.cb.onRemoveApple(this.curAppleId);
    });
    (root.querySelector('[data-act="apple-apply"]') as HTMLElement).addEventListener('click', () => {
      const input = root.querySelector('[data-af="height-input"]') as HTMLInputElement;
      const v = clamp(Number(input.value), 0.1, 160);
      if (this.curAppleId && Number.isFinite(v)) this.cb.onUpdateApple(this.curAppleId, { heightAGL: v });
    });
  }

  private setMode(mode: Mode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.els.empty.style.display = mode === 'empty' ? '' : 'none';
    this.els.organism.style.display = mode === 'organism' ? '' : 'none';
    this.els.apple.style.display = mode === 'apple' ? '' : 'none';
    this.root.querySelector('[data-insp="scroll"]')?.scrollTo({ top: 0 });
  }

  private collectFields(): void {
    this.fields.clear();
    for (const el of Array.from(this.root.querySelectorAll<HTMLElement>('[data-f]'))) {
      const key = el.dataset.f;
      if (key) this.fields.set(key, el);
    }
  }

  private setField(key: string, value: string): void {
    const el = this.fields.get(key);
    if (el && el.textContent !== value) el.textContent = value;
  }

  onSnapshot(snapshot: Snapshot): void {
    this.curSnap = snapshot;
    const details = snapshot.selectedDetails;
    if (details && snapshot.selectedOrganismId) {
      const org = snapshot.organisms.find((o) => o.id === snapshot.selectedOrganismId);
      if (org) {
        this.curDetails = details;
        this.curOrg = org;
        this.curAppleId = null;
        this.setMode('organism');
        this.rebuildOrganismIfNeeded(snapshot, org, details);
        this.applyOrganismValues(snapshot, org, details);
        this.renderAppleModeIfNeeded(snapshot);
        return;
      }
    }
    if (snapshot.selectedAppleId) {
      const apple = snapshot.apples.find((a) => a.id === snapshot.selectedAppleId);
      if (apple) {
        this.setMode('apple');
        this.curOrg = null;
        this.curDetails = null;
        this.curAppleId = apple.id;
        this.renderAppleModeIfNeeded(snapshot);
        return;
      }
    }
    this.setMode('empty');
    this.curOrg = null;
    this.curDetails = null;
    this.curAppleId = null;
    this.updateEmptyStats(snapshot);
  }

  private updateEmptyStats(snapshot: Snapshot): void {
    const sv = snapshot.summary;
    const set = (key: string, val: string) => {
      const el = this.root.querySelector(`[data-ie="${key}"]`);
      if (el && el.textContent !== val) el.textContent = val;
    };
    set('gen', `G${sv.generation}`);
    set('alive', `${sv.alive} / ${sv.population}`);
    set('species', `${sv.speciesActive}`);
    set('frontier', snapshot.tiers[sv.frontierTier] ? `${snapshot.tiers[sv.frontierTier].height} m` : '—');
  }

  private rebuildOrganismIfNeeded(snapshot: Snapshot, org: OrganismSnapshot, d: SelectedDetails): void {
    const sig = `${org.id}|${d.genome.id}|${d.genome.morph.appendages.length}|${d.parents.length}|${d.children.length}|${d.origin}`;
    if (sig === this.bodySig) return;
    this.bodySig = sig;
    const sp = snapshot.species.find((s) => s.id === org.speciesId);
    const parentSp = sp?.parentSpeciesId !== null && sp?.parentSpeciesId !== undefined ? snapshot.species.find((s) => s.id === sp.parentSpeciesId) : null;
    const speciesName = (id: number) => {
      const s = snapshot.species.find((x) => x.id === id);
      return s ? `SP-${String(s.id).padStart(2, '0')} ${s.name}` : `SP-${String(id).padStart(2, '0')}`;
    };
    const parentChips = d.parents.length
      ? d.parents
          .map(
            (p) =>
              `<span class="lineage-chip"><b>${escapeXml(p.name ?? p.id)}</b><small class="mono">${escapeXml(p.id)} · ${p.generation !== null ? `G${p.generation}` : 'ancestor'}${p.alive === false ? ' · died' : ''}</small></span>`,
          )
          .join('')
      : `<span class="lineage-chip archive"><b>${d.origin === 'archive-introduction' ? 'Genetic archive' : 'Founder'}</b><small>${d.origin === 'archive-introduction' ? 'preserved genome revived' : 'generation 1 · no parents'}</small></span>`;
    const childChips = d.children.length
      ? d.children
          .map(
            (p) =>
              `<span class="lineage-chip child"><b>${escapeXml(p.name ?? p.id)}</b><small class="mono">${escapeXml(p.id)} · ${p.alive === null ? 'current gen' : p.alive ? 'survived' : 'died'}</small></span>`,
          )
          .join('')
      : `<span class="muted small">No offspring yet — reproduction is decided at generation end.</span>`;

    const actRows = ACTUATORS.map(
      (name, i) => `<div class="act-row">
        <span class="act-label">${ACT_LABEL[name]}</span>
        <div class="act-track"><div class="act-zero"></div><div class="act-fill" data-actbar="${i}"></div></div>
        <b class="mono" data-actval="${i}">0.00</b>
      </div>`,
    ).join('');

    this.els.orgBody.innerHTML = `
      <details class="insp-details" open>
        <summary><span class="d-title">Overview</span><span class="d-sub">Identity, fitness &amp; vitals</span></summary>
        <div class="details-body">
          <section class="insp-section">
            <div class="insp-section-title">Identity &amp; lineage</div>
            <div class="kv-grid">
              <div><span>Lineage</span><b data-f="o-lineage">—</b></div>
              <div><span>Generation born</span><b data-f="o-gen">—</b></div>
              <div><span>Age</span><b data-f="o-age">—</b></div>
              <div><span>Body mass</span><b data-f="o-mass">—</b></div>
              <div><span>Body axes</span><b data-f="o-size">—</b></div>
              <div><span>Appendages</span><b data-f="o-app">—</b></div>
              <div><span>Genome ID</span><b class="mono" data-f="o-genome">—</b></div>
              <div><span>Species</span><b data-f="o-species-full">—</b></div>
            </div>
          </section>

          <section class="insp-section">
            <div class="insp-section-title">Fitness <span class="section-note">achievement-based · no neuron bonus</span></div>
            <div class="fitness-total"><div><span>Total fitness</span><small>current, live-evaluated</small></div><b data-f="fit-total">0.0</b></div>
            <div class="fit-bars">
              ${(['sustenance', 'altitude', 'flight', 'locomotion', 'survival', 'penalties'] as string[])
                .map((key) => {
                  const label = key === 'altitude' ? 'Altitude & repeated food' : key === 'flight' ? 'Controlled flight' : key === 'locomotion' ? 'Distance travelled' : key === 'sustenance' ? 'Sustenance' : key === 'survival' ? 'Survival' : 'Penalties';
                  return `<div class="fit-row"><span>${label}</span><div class="fit-track"><div class="fit-fill ${key === 'penalties' ? 'neg' : ''}" data-bar="${key}"></div></div><b class="mono" data-f="fit-${key}">0.0</b></div>`;
                })
                .join('')}
            </div>
          </section>

          <section class="insp-section">
            <div class="insp-section-title">Vitals &amp; achievement</div>
            <div class="kv-grid">
              <div><span>Altitude AGL</span><b data-f="o-alt">—</b></div>
              <div><span>Max altitude</span><b data-f="o-maxalt">—</b></div>
              <div><span>Best food height</span><b data-f="o-bestfood">—</b></div>
              <div><span>Distance travelled</span><b data-f="o-dist">—</b></div>
              <div><span>Growth</span><b data-f="o-growth">—</b></div>
              <div><span>Food eaten</span><b data-f="o-food">—</b></div>
              <div><span>Offspring</span><b data-f="o-offspring">—</b></div>
              <div><span>Controlled flight</span><b data-f="o-sustained">—</b></div>
              <div><span>Longest flight run</span><b data-f="o-longest">—</b></div>
              <div><span>Flight efficiency</span><b data-f="o-eff">—</b></div>
              <div><span>Genome / brain</span><b data-f="o-brain">—</b></div>
            </div>
          </section>
        </div>
      </details>

      <details class="insp-details">
        <summary><span class="d-title">Flight &amp; brain</span><span class="d-sub">Aerodynamics, motors, learning</span></summary>
        <div class="details-body">
          <section class="insp-section">
            <div class="insp-section-title">Live aerodynamics &amp; behaviour</div>
            <div class="flight-qual" data-f="flight-qual">Not yet a sustained flyer</div>
            <div class="kv-grid kv-compact">
              <div><span>Aero lift / weight</span><b data-f="aero-ratio">—</b></div>
              <div><span>Airspeed</span><b data-f="aero-airspeed">—</b></div>
              <div><span>Wing area</span><b data-f="aero-wing">—</b></div>
              <div><span>Ground power</span><b data-f="aero-ground">—</b></div>
              <div><span>Max jump impulse</span><b data-f="aero-jump">—</b></div>
              <div><span>Behaviour</span><b data-f="aero-activity">—</b></div>
            </div>
            <div class="act-title">Motor readouts <small>tanh output ∈ [−1, +1]</small></div>
            <div class="act-list">${actRows}</div>
          </section>

          <section class="insp-section">
            <div class="insp-section-title">Lifetime learning</div>
            <div class="kv-grid kv-compact">
              <div><span>Weight change RMS</span><b data-f="learn-rms">—</b></div>
              <div><span>Max |Δw|</span><b data-f="learn-max">—</b></div>
              <div><span>Inherited</span><b data-f="learn-inherit">—</b></div>
              <div><span>Plasticity</span><b data-f="learn-plasticity">—</b></div>
            </div>
            <p class="micro-note" data-f="learn-note"></p>
          </section>
        </div>
      </details>

      <details class="insp-details">
        <summary><span class="d-title">Lineage</span><span class="d-sub">Parents &amp; offspring</span></summary>
        <div class="details-body">
          <section class="insp-section">
            <div class="lineage-block"><div class="lineage-label">Parents</div><div class="lineage-row">${parentChips}</div></div>
            <div class="lineage-block"><div class="lineage-label">Offspring <span class="muted" data-f="o-mating"></span></div><div class="lineage-row">${childChips}</div></div>
          </section>
        </div>
      </details>`;
    void parentSp;
    this.collectFields();
  }

  private applyOrganismValues(snapshot: Snapshot, o: OrganismSnapshot, d: SelectedDetails): void {
    const sp = snapshot.species.find((s) => s.id === o.speciesId);
    const ps = sp && sp.parentSpeciesId !== null ? snapshot.species.find((s) => s.id === sp.parentSpeciesId) : null;
    const set = (k: string, v: string) => this.setField(k, v);
    set('o-name', d.name);
    set('o-id', o.id);
    set('o-origin', d.origin === 'archive-introduction' ? 'archive introduction' : 'reproduced');
    set('o-species', sp ? `SP-${String(sp.id).padStart(2, '0')} ${sp.name}` : `SP-${o.speciesId}`);
    set('o-species-full', sp ? `${sp.name} · age ${sp.age}g` : '—');
    const dot = this.fields.get('o-species-dot');
    if (dot) {
      const col = speciesColorCss(sp?.colorHue ?? d.genome.morph.hue, 56, 62);
      if (dot.style.background !== col) dot.style.background = col;
    }
    set('o-lineage', ps ? `${sp ? `SP-${String(sp.id).padStart(2, '0')}` : ''} ← SP-${String(ps.id).padStart(2, '0')} ${ps.name}` : `${sp ? `SP-${String(sp.id).padStart(2, '0')}` : ''} · founder lineage`);
    set('o-gen', `G${o.generationBorn}`);
    set('o-age', `${o.age.toFixed(1)} s`);
    set('o-mass', `${d.derived.mass.toFixed(3)} kg`);
    set('o-size', `${(d.derived.length * 100).toFixed(0)}×${(d.derived.width * 100).toFixed(0)}×${(d.derived.height * 100).toFixed(0)} cm`);
    set('o-app', `${d.derived.appendagePairs} pair${d.derived.appendagePairs === 1 ? '' : 's'} · ${d.derived.wingArea > 0.001 ? d.derived.wingArea.toFixed(2) + ' m² wing' : 'no wing area'}`);
    set('o-genome', d.genome.id);
    set('o-brain', `${d.genome.neurons.length} neurons · ${d.genome.connections.length} conn`);

    // Activity badge.
    const actMap: Record<string, string> = {
      grounded: 'Grounded',
      ballistic: 'Ballistic jump / fall',
      gliding: 'Gliding',
      powered: 'Powered flapping',
      falling: 'Falling',
    };
    const actEl = this.fields.get('o-activity');
    if (actEl) {
      const label = actMap[o.activity] ?? o.activity;
      if (actEl.textContent !== label) actEl.textContent = label;
      actEl.dataset.mode = o.activity;
    }

    // Energy.
    const pct = clamp(o.energy / Math.max(1, o.maxEnergy), 0, 1);
    set('o-energy', o.energy.toFixed(1));
    set('o-maxenergy', o.maxEnergy.toFixed(0));
    set('o-threshold', (snapshot.config.reproductionThreshold * 100).toFixed(0) + '%');
    const ebar = this.root.querySelector<HTMLElement>('.energy-fill');
    if (ebar) {
      ebar.style.width = `${(pct * 100).toFixed(1)}%`;
      ebar.dataset.level = pct < 0.25 ? 'low' : pct < 0.5 ? 'mid' : 'high';
    }
    const eligible = o.energy >= snapshot.config.reproductionThreshold * o.maxEnergy;
    set('o-energy-state', eligible ? 'Viable for reproduction' : o.energy < 15 ? 'Starving' : 'Building reserves');

    // Vitals.
    set('o-alt', `${o.altitude.toFixed(2)} m`);
    set('o-maxalt', `${o.summary.maxAltitude.toFixed(2)} m`);
    set('o-bestfood', o.summary.bestFoodHeight > 0 ? `${o.summary.bestFoodHeight.toFixed(2)} m` : '—');
    set('o-dist', `${o.summary.distanceTraveled.toFixed(1)} m`);
    set('o-growth', `${(d.growth * 100).toFixed(0)}% · ${d.growth < 0.82 ? 'growing juvenile' : d.growth < 0.97 ? 'subadult' : 'adult'}`);
    set('o-food', `${o.summary.foodConsumed}`);
    set('o-offspring', `${d.children.length}`);
    set('o-mating', d.children.length > 0 ? `· ${d.children.length} juvenile${d.children.length === 1 ? '' : 's'} produced` : '');
    const st = d.stats;
    set('o-sustained', `${st.controlledFlightTime.toFixed(2)} s`);
    set('o-longest', `${st.maxSustainedFlightTime.toFixed(2)} s`);
    const eff = st.flightEfficiencyTime > 0 ? st.flightEfficiencySum / st.flightEfficiencyTime : 0;
    set('o-eff', st.flightEfficiencyTime > 0 ? `${(eff * 100).toFixed(0)}% index` : '—');

    // Fitness bars.
    const f = d.fitness;
    set('fit-total', f.total.toFixed(1));
    const fit: Array<[string, number]> = [
      ['sustenance', f.sustenance],
      ['altitude', f.altitude],
      ['flight', f.flight],
      ['locomotion', f.locomotion],
      ['survival', f.survival],
      ['penalties', f.penalties],
    ];
    for (const [key, val] of fit) {
      set(`fit-${key}`, `${key === 'penalties' && val > 0 ? '−' : ''}${val.toFixed(1)}`);
      const bar = this.root.querySelector<HTMLElement>(`.fit-fill[data-bar="${key}"]`);
      if (bar) bar.style.width = `${(clamp(val / FIT_CAPS[key], 0, 1) * 100).toFixed(1)}%`;
    }

    // Aerodynamics & flight qualification.
    const dbg = d.debug;
    const liftRatio = dbg.weight > 0 ? dbg.aeroUpForce / dbg.weight : 0;
    set('aero-ratio', `${liftRatio.toFixed(2)} × weight`);
    set('aero-airspeed', `${dbg.airspeed.toFixed(2)} m/s`);
    set('aero-wing', dbg.wingArea > 0.001 ? `${dbg.wingArea.toFixed(3)} m²` : '—');
    set('aero-ground', `${dbg.groundPower.toFixed(2)} ×`);
    set('aero-jump', `${dbg.jumpSpeedMax.toFixed(2)} m/s`);
    const qualEl = this.fields.get('flight-qual');
    if (qualEl) {
      let qText = 'Not yet a sustained flyer';
      let qClass = 'none';
      if (o.summary.powered) {
        qText = 'Qualifying powered flyer · sustained flapping ascent & horizontal travel';
        qClass = 'powered';
      } else if (o.summary.glider) {
        qText = 'Qualifying glider · sustained controlled glide';
        qClass = 'glider';
      } else if (st.controlledFlightTime > 0.05) {
        qText = 'Controlled flight in progress · run not yet sustained enough to qualify';
        qClass = 'progress';
      }
      if (qualEl.textContent !== qText) qualEl.textContent = qText;
      qualEl.dataset.qual = qClass;
    }
    set('aero-activity', o.activity === 'grounded' ? 'grounded · walking' : o.activity === 'powered' ? 'powered lift active' : o.activity === 'gliding' ? 'wings loaded by airflow' : 'airborne, no sustained lift');
    for (let i = 0; i < ACTUATORS.length; i++) {
      const v = o.outputs[i] ?? 0;
      const valEl = this.root.querySelector<HTMLElement>(`[data-actval="${i}"]`);
      if (valEl) valEl.textContent = `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
      const bar = this.root.querySelector<HTMLElement>(`[data-actbar="${i}"]`);
      if (bar) {
        const w = Math.min(50, Math.abs(v) * 50);
        bar.style.width = `${w.toFixed(1)}%`;
        bar.style.left = v >= 0 ? '50%' : `${(50 - w).toFixed(1)}%`;
        bar.dataset.sign = v >= 0 ? 'pos' : 'neg';
      }
    }

    // Lifetime learning.
    let maxD = 0;
    let sumSq = 0;
    for (const x of d.learnedDeltas) {
      const a = Math.abs(x);
      if (a > maxD) maxD = a;
      sumSq += x * x;
    }
    const rms = d.learnedDeltas.length > 0 ? Math.sqrt(sumSq / d.learnedDeltas.length) : 0;
    set('learn-rms', rms.toFixed(4));
    set('learn-max', maxD.toFixed(4));
    set('learn-inherit', snapshot.config.inheritLearnedTraits ? `Learned traits ON (${(snapshot.config.learnedInheritanceRate * 100).toFixed(0)}% blend)` : 'Genome only');
    set('learn-plasticity', snapshot.config.learningEnabled ? `Enabled · η ${snapshot.config.learningRate.toFixed(4)}` : 'Disabled');
    set(
      'learn-note',
      snapshot.config.inheritLearnedTraits
        ? 'Cultural inheritance experiment is ON: a fraction of this body’s learned weights is blended into its gametes. Turn it off in Evolution to restore strict Weismann-style inheritance.'
        : 'Learning changes only this phenotype’s weights through reward-modulated plasticity. Offspring inherit the genome, not this body’s experience.',
    );
  }

  private renderAppleModeIfNeeded(snapshot: Snapshot): void {
    const id = snapshot.selectedAppleId;
    if (!id) return;
    const a = snapshot.apples.find((x) => x.id === id);
    if (!a) return;
    const sig = `${a.id}|${a.tier}|${a.energy}|${a.regenInterval}`;
    const setAf = (key: string, val: string) => {
      const el = this.root.querySelector<HTMLElement>(`[data-af="${key}"]`);
      if (el && el.textContent !== val) el.textContent = val;
    };
    if (sig !== this.appleSig) {
      this.appleSig = sig;
      setAf('energy', `${a.energy} units`);
      setAf('regen', `${a.regenInterval.toFixed(1)} s`);
      setAf('radius', `${a.radius.toFixed(2)} m`);
      const input = this.root.querySelector<HTMLInputElement>('[data-af="height-input"]');
      if (input) input.value = a.heightAGL.toFixed(2);
    }
    setAf('title', `Apple · ${a.heightAGL.toFixed(2)} m`);
    setAf('status', a.available ? 'Ripe · available' : `Regrowing · ${Math.max(0, a.regenTimer).toFixed(1)} s`);
    setAf('height', `${a.heightAGL.toFixed(2)} m AGL`);
    setAf('tier', `Tier ${a.tier + 1} · ${snapshot.tiers[a.tier]?.height ?? a.heightAGL} m band`);
    setAf('consumed', `${a.consumedCount}×`);
    setAf('x', `${a.x.toFixed(1)} m`);
    setAf('z', `${a.z.toFixed(1)} m`);
    const status = this.root.querySelector<HTMLElement>('.apple-status');
    if (status) status.dataset.ready = a.available ? 'yes' : 'no';
    const dot = this.root.querySelector<HTMLElement>('.apple-dot');
    if (dot) dot.dataset.ready = a.available ? 'yes' : 'no';
  }

  /** Called every rendered frame for the close-up viewport. */
  tick(dt: number): void {
    const visible = this.mode === 'organism';
    this.view.update(visible ? this.curDetails : null, visible ? this.curOrg : null, dt, visible);
  }

  dispose(): void {
    this.view.dispose();
  }
}
