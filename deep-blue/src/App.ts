import { SimulationClient } from './client/SimulationClient';
import { randomSeed } from './core/rng';
import { OceanViewport } from './render/OceanViewport';
import type { CameraPreset, HudInfo, ViewportQuality } from './render/OceanViewport';
import { EVENT_BY_KIND, MODE_BY_ID, cloneConfig, defaultConfig, normalizeConfig } from './simulation/config';
import type {
  AnalyticsBundle,
  EnvironmentEventName,
  ExperimentMode,
  LearningMode,
  SerializedSimulation,
  SimulationConfig,
  Snapshot,
  StatsSample,
  WorldConfig,
} from './simulation/types';
import { depthZone } from './simulation/worldLayout';
import { ExperimentStore, makeExperimentId, summarize } from './storage/ExperimentStore';
import type { StoredExperiment } from './storage/ExperimentStore';
import { AnalyticsWorkspace } from './ui/AnalyticsWorkspace';
import type { AppBridge, TabId } from './ui/appBridge';
import { TAB_IDS } from './ui/appBridge';
import { EvolutionWorkspace } from './ui/EvolutionWorkspace';
import { ExperimentsWorkspace } from './ui/ExperimentsWorkspace';
import { NeuralWorkspace } from './ui/NeuralWorkspace';
import { OrganismInspector } from './ui/OrganismInspector';
import { OrganismsWorkspace } from './ui/OrganismsWorkspace';
import { SpeciesWorkspace } from './ui/SpeciesWorkspace';
import { Timeline } from './ui/Timeline';
import { WorldControls } from './ui/WorldControls';
import { downloadFile, escapeHtml, fmt, fmtTime, setPath, slugify } from './ui/format';
import { icon } from './ui/icons';

interface CurrentExperiment {
  id: string;
  name: string;
  mode: ExperimentMode;
  createdAt: number;
}

interface AppSettings {
  quality: ViewportQuality;
}

interface WorkspaceLike {
  setVisible: (visible: boolean) => void;
  updateSnapshot: (snapshot: Snapshot, analytics: AnalyticsBundle | null) => void;
  updateAnalytics: (analytics: AnalyticsBundle) => void;
}

const TAB_META: { id: TabId; label: string; icon: string }[] = [
  { id: 'ocean', label: 'Ocean View', icon: 'waves' },
  { id: 'organisms', label: 'Organisms', icon: 'organisms' },
  { id: 'neural', label: 'Neural Networks', icon: 'network' },
  { id: 'species', label: 'Species', icon: 'species' },
  { id: 'evolution', label: 'Evolution', icon: 'dna' },
  { id: 'analytics', label: 'Analytics', icon: 'analytics' },
  { id: 'experiments', label: 'Experiments', icon: 'flask' },
];

const NAME_POOL: Record<ExperimentMode, string[]> = {
  natural: ['Reef Genesis', 'Sunlit Drift', 'First Neuron'],
  laboratory: ['Laboratory Trial', 'Controlled Waters', 'Parameter Study'],
  'predator-prey': ['Hunt & Hide', 'Trophic Gambit', 'Teeth & Wits'],
  'deep-ocean': ['Twilight Shelf', 'Beneath the Light', 'Pressure Test'],
};

const SETTINGS_KEY = 'deepblue.settings.v1';
const AUTOSAVE_INTERVAL_MS = 25000;

export class DeepBlueApp implements AppBridge {
  private client: SimulationClient;
  private viewport!: OceanViewport;
  private inspector!: OrganismInspector;
  private worldControls!: WorldControls;
  private timeline!: Timeline;
  private store = new ExperimentStore();
  private workspaces!: Record<Exclude<TabId, 'ocean'>, WorkspaceLike>;
  private organismsWs!: OrganismsWorkspace;
  private neuralWs!: NeuralWorkspace;
  private speciesWs!: SpeciesWorkspace;
  private evolutionWs!: EvolutionWorkspace;
  private analyticsWs!: AnalyticsWorkspace;
  private experimentsWs!: ExperimentsWorkspace;

  private snapshot: Snapshot | null = null;
  private analytics: AnalyticsBundle | null = null;
  private config: SimulationConfig;
  private current!: CurrentExperiment;
  private tab: TabId = 'ocean';
  private playing = true;
  private speed = 1;
  private following = false;
  private placementMode = false;
  private selectedOrgId: number | null = null;
  private pendingFocusId: number | null = null;
  private lastHud: HudInfo | null = null;
  private lastLocalConfigAt = 0;
  private configTimer: ReturnType<typeof setTimeout> | null = null;
  private inspectorLastUpdate = 0;
  private lastInspectedId: number | null = null;
  private saving = false;
  private saveStatus = 'not saved yet';
  private lastSavedId: string | null = null;
  private lastWorldKey = '';
  private settings: AppSettings;
  private modalOpen = false;
  private modals: (() => void) | null = null;
  private autosaveTimer: ReturnType<typeof setInterval> | null = null;
  private seedShown: number | null = null;
  private destroyed = false;
  private compact = false;
  private readonly compactBreakpoint = 1280;

  constructor() {
    this.client = new SimulationClient();
    this.settings = this.loadSettings();
    const seed = randomSeed();
    this.config = defaultConfig('natural', seed);
    const app = document.getElementById('app')!;
    app.className = 'db-app';
    app.innerHTML = this.shellTemplate();
    this.current = { id: makeExperimentId(), name: this.makeName('natural', seed), mode: 'natural', createdAt: Date.now() };
    this.mount();
    void this.boot();
  }

  // -------------------------------------------------------------------------
  // Shell markup
  // -------------------------------------------------------------------------

  private shellTemplate(): string {
    return `
      <header class="topbar">
        <div class="brand" title="DEEP BLUE — The Evolution of Intelligence Beneath the Ocean">
          <span class="brand-mark">
            <svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true">
              <circle cx="24" cy="22" r="12.5" fill="none" stroke="currentColor" stroke-width="1.8" opacity="0.9"/>
              <circle cx="24" cy="22" r="4.2" fill="currentColor"/>
              <path d="M5 35c6-4.5 10.5 4.5 19 0s13 4.5 19 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.75"/>
              <circle cx="33" cy="13" r="1.8" fill="currentColor" opacity="0.8"/>
            </svg>
          </span>
          <span class="brand-text"><span class="brand-name">DEEP BLUE</span><span class="brand-sub">ONE NEURON · ONE OCEAN</span></span>
        </div>

        <button class="experiment-block" id="tb-experiment" type="button" title="Rename experiment">
          <span class="eyebrow">CURRENT EXPERIMENT</span>
          <span class="exp-line"><strong id="tb-exp-name">—</strong><span class="mode-pill" id="tb-mode-pill">Natural Evolution</span></span>
          <small id="tb-exp-meta">seed — · not saved yet</small>
        </button>

        <nav class="main-nav" id="main-nav" aria-label="Application sections">
          ${TAB_META.map((t, i) => `<button type="button" class="nav-tab ${i === 0 ? 'active' : ''}" data-tab="${t.id}" title="${t.label}"><span class="nav-ico">${icon(t.icon, 15)}</span><span class="nav-label">${t.label}</span></button>`).join('')}
        </nav>

        <div class="top-actions">
          <button class="top-btn" id="tb-save" type="button" title="Save experiment (Ctrl+S)">${icon('save', 15)}<span>Save</span></button>
          <button class="top-btn" id="tb-load" type="button" title="Load a saved experiment">${icon('folder', 15)}<span>Load</span></button>
          <button class="top-btn" id="tb-settings" type="button" title="Graphics and settings">${icon('settings', 15)}<span>Settings</span></button>
          <button class="top-btn" id="tb-help" type="button" title="Help and scientific notes">${icon('help', 15)}<span>Help</span></button>
        </div>
      </header>

      <main class="workspace">
        <aside class="sidebar left" aria-label="World controls">
          <div class="sidebar-head">
            <div><span class="eyebrow">WORLD CONTROLS</span><h2>Shape the conditions</h2></div>
            <button class="side-collapse" id="left-collapse" type="button" title="Collapse world controls">${icon('chevronLeft', 15)}</button>
          </div>
          <div class="sidebar-scroll" id="world-controls"></div>
        </aside>

        <section class="center" id="center">
          <div class="viewport" id="viewport">
            <div class="viewport-canvas" id="viewport-canvas"></div>
            <div class="hud" id="hud">
              <div class="hud-top">
                <div class="hud-scenario glass">
                  <span class="hud-dot"></span>
                  <div><strong id="hud-mode">—</strong><small id="hud-world">—</small></div>
                </div>
                <div class="hud-cams glass" role="group" aria-label="Camera presets">
                  <button type="button" class="cam-btn active" data-cam="overview" title="Reef overview">${icon('camera', 13)} Overview</button>
                  <button type="button" class="cam-btn" data-cam="surface" title="Upper water column">${icon('sun', 13)} Surface</button>
                  <button type="button" class="cam-btn" data-cam="seabed" title="Near the seafloor">${icon('layers', 13)} Seabed</button>
                  <button type="button" class="cam-btn" data-cam="closeup" title="Close-up on the selected organism">${icon('target', 13)} Close-up</button>
                </div>
              </div>
              <div id="hud-events" class="hud-events"></div>

              <div class="hud-left">
                <div class="depth-gauge glass" title="Camera depth, ocean zone and water column scale">
                  <span class="gauge-label">CAM DEPTH</span>
                  <div class="gauge-track"><span class="gauge-zone" id="hud-gauge-zone"></span><span class="gauge-fill" id="hud-gauge-fill"></span><span class="gauge-mark" id="hud-gauge-mark"></span></div>
                  <strong id="hud-depth">0.0 m</strong>
                  <small id="hud-zone">Sunlit Zone</small>
                </div>
              </div>

              <div class="hud-selection glass" id="hud-selection" hidden>
                <span class="species-dot" id="hud-sel-dot"></span>
                <div class="hud-sel-copy"><strong id="hud-sel-name">#—</strong><small id="hud-sel-meta">—</small></div>
                <button class="hud-follow-btn" id="hud-follow" type="button" title="Toggle camera follow (keeps orbit control)">${icon('target', 13)}<span>Follow</span></button>
                <button class="hud-icon-btn" id="hud-open-net" type="button" title="Open neural network">${icon('network', 14)}</button>
              </div>

              <div class="hud-bottom-left glass coords">
                <span><b>X</b><i id="hud-x">0.0</i></span><span><b>Y</b><i id="hud-y">0.0</i></span><span><b>Z</b><i id="hud-z">0.0</i></span><span class="sep"></span><span><b>TGT DEPTH</b><i id="hud-tdepth">0.0 m</i></span>
              </div>
              <div class="hud-bottom-right">
                <div class="hud-hint glass" id="hud-hint">${icon('camera', 13)}<span>Drag to orbit · Right-drag / Shift-drag to pan · Scroll to zoom · Click an organism to inspect</span></div>
                <div class="hud-fps" id="hud-fps">— fps</div>
              </div>
              <div class="hud-banner placement-banner" id="hud-placement" hidden>
                ${icon('crosshair', 16)}<span><b>Placement mode.</b> Click the seafloor or open water to release a plankton bloom. Press Esc to cancel.</span>
              </div>
              <div class="hud-banner extinction-banner" id="hud-extinction" hidden>
                ${icon('alert', 18)}
                <span><b>Population extinction.</b> No living organisms remain. This is an honest outcome of the conditions — inspect the event log, re-seed primitive founders, or reset.</span>
                <button class="btn small primary" id="hud-reseed" type="button">${icon('plus', 13)} Re-seed 12 founders</button>
                <button class="btn small subtle" id="hud-reset" type="button">${icon('reset', 13)} Reset</button>
              </div>
            </div>
          </div>
          <div class="tab-workspace" id="tab-workspace" hidden></div>
        </section>

        <aside class="sidebar right" id="inspector" aria-label="Organism inspector"></aside>
      </main>

      <footer id="timeline"></footer>
      <div class="toast-stack" id="toast-stack" aria-live="polite"></div>
      <div id="modal-root"></div>
    `;
  }

  private mount(): void {
    // Viewport and inspector.
    this.viewport = new OceanViewport(
      document.getElementById('viewport-canvas')!,
      {
        onSelect: (id) => {
          this.disableFollow();
          this.client.select(id);
        },
        onPlaceFood: (pos) => {
          this.client.addFood(pos, 'phytoplankton', 5);
          this.setPlacementMode(false);
          this.notify('Plankton bloom placed. Five phytoplankton patches released.', 'good');
        },
        onHud: (info) => this.updateHud(info),
        onFollowChange: (following) => {
          this.following = following;
          this.inspector.setFollowing(following);
          this.updateFollowUi();
        },
      },
      this.settings.quality,
    );

    this.inspector = new OrganismInspector(document.getElementById('inspector')!, {
      onFollow: () => this.followSelected(),
      onOpenNetwork: () => this.setTab('neural'),
    });

    this.worldControls = new WorldControls(
      document.getElementById('world-controls')!,
      {
        onLiveField: (path, value) => this.handleLiveField(path, value),
        onApplyWorld: (world) => this.confirmApplyWorld(world),
        onTogglePlaceFood: () => this.setPlacementMode(!this.placementMode),
        onAddFoodAtCenter: (kind) => this.addFoodAtCenter(kind),
        onClearFood: () => this.confirmClearFood(),
        onIntroducePredators: () => this.triggerEvent('predator_intro'),
        onOpenSpecies: () => this.setTab('species'),
      },
      this.config,
    );

    this.timeline = new Timeline(document.getElementById('timeline')!, {
      onPlayToggle: () => this.togglePlay(),
      onStep: () => this.stepOnce(),
      onReset: () => this.resetCurrent(),
      onSpeedChange: (speed) => this.setSpeed(speed),
    });
    this.timeline.setSpeed(this.speed);

    const wsHost = document.getElementById('tab-workspace')!;
    this.organismsWs = new OrganismsWorkspace(wsHost, this);
    this.neuralWs = new NeuralWorkspace(wsHost, this);
    this.speciesWs = new SpeciesWorkspace(wsHost, this);
    this.evolutionWs = new EvolutionWorkspace(wsHost, this);
    this.analyticsWs = new AnalyticsWorkspace(wsHost, this);
    this.experimentsWs = new ExperimentsWorkspace(wsHost, this);
    this.workspaces = {
      organisms: this.organismsWs,
      neural: this.neuralWs,
      species: this.speciesWs,
      evolution: this.evolutionWs,
      analytics: this.analyticsWs,
      experiments: this.experimentsWs,
    };
    for (const key of Object.keys(this.workspaces) as Exclude<TabId, 'ocean'>[]) this.workspaces[key].setVisible(false);

    this.bindShell();
    this.applyResponsiveLayout(true);
    this.updateTopbar();
    this.bindClient();
  }

  private bindShell(): void {
    document.getElementById('main-nav')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
      if (btn) this.setTab(btn.dataset.tab as TabId);
    });
    document.getElementById('tb-save')!.addEventListener('click', () => void this.saveExperiment());
    document.getElementById('tb-load')!.addEventListener('click', () => this.openLoadModal());
    document.getElementById('tb-settings')!.addEventListener('click', () => this.openSettingsModal());
    document.getElementById('tb-help')!.addEventListener('click', () => this.openHelpModal());
    document.getElementById('tb-experiment')!.addEventListener('click', () => this.renameExperiment());

    // HUD interactions.
    document.querySelector('.hud-cams')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cam]');
      if (btn) this.handleCameraPreset(btn.dataset.cam as CameraPreset);
    });
    document.getElementById('hud-follow')!.addEventListener('click', () => this.followSelected());
    document.getElementById('hud-open-net')!.addEventListener('click', () => this.setTab('neural'));
    document.getElementById('hud-reseed')!.addEventListener('click', () => this.addPrimitiveFounders(12));
    document.getElementById('hud-reset')!.addEventListener('click', () => this.resetCurrent());

    // Sidebar drawers / collapse controls.
    document.getElementById('left-collapse')!.addEventListener('click', () => this.toggleLeftSidebar());
    document.getElementById('right-rail-toggle')?.addEventListener('click', () => this.toggleRightSidebar());
    document.getElementById('right-collapse')?.addEventListener('click', () => this.toggleRightSidebar());
    window.addEventListener('resize', () => this.applyResponsiveLayout(false));

    // Modal root closes on backdrop click.
    document.getElementById('modal-root')!.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.classList.contains('modal-backdrop')) this.closeModal();
    });

    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('beforeunload', () => {
      this.destroyed = true;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.snapshot && !this.saving) void this.saveExperiment(true);
    });
  }

  private bindClient(): void {
    this.client.onSnapshot((snap) => this.handleSnapshot(snap));
    this.client.onAnalytics((a) => this.handleAnalytics(a));
    this.client.onError((message) => this.notify(`Simulation error: ${message}`, 'error'));
  }

  // -------------------------------------------------------------------------
  // Boot / lifecycle
  // -------------------------------------------------------------------------

  private async boot(): Promise<void> {
    let loaded = false;
    try {
      const activeId = this.store.getActiveId();
      if (activeId) {
        const rec = await this.store.get(activeId);
        if (rec && rec.state && rec.state.version === 1) {
          this.applyLoadedRecordMeta(rec);
          this.config = normalizeConfig(rec.state.config);
          this.worldControls.syncValues(this.config, true);
          this.worldControls.setSeed(rec.state.seed);
          await this.client.initSerialized(rec.state, true);
          loaded = true;
          this.notify(`Resumed “${rec.name}” from local storage.`, 'info');
        }
      }
    } catch (err) {
      console.warn('Could not restore previous experiment', err);
    }
    if (!loaded) {
      const seed = randomSeed();
      const cfg = defaultConfig('natural', seed);
      this.config = cfg;
      this.current = { id: makeExperimentId(), name: this.makeName('natural', seed), mode: 'natural', createdAt: Date.now() };
      this.worldControls.syncValues(cfg, true);
      this.worldControls.setSeed(seed);
      this.saveStatus = 'new run — not saved yet';
      this.updateTopbar();
      await this.client.initNew(cfg, seed, true, 1);
    }
    if (this.autosaveTimer) clearInterval(this.autosaveTimer);
    this.autosaveTimer = setInterval(() => {
      if (!this.destroyed && this.snapshot && !this.saving && !this.modalOpen) void this.saveExperiment(true);
    }, AUTOSAVE_INTERVAL_MS);
  }

  private applyLoadedRecordMeta(rec: StoredExperiment): void {
    this.current = { id: rec.id, name: rec.name, mode: rec.mode, createdAt: rec.createdAt };
    this.saveStatus = `saved ${new Date(rec.updatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
    this.lastSavedId = rec.id;
    this.lastLocalConfigAt = 0;
    this.selectedOrgId = null;
    this.pendingFocusId = null;
    this.following = false;
    this.updateTopbar();
  }

  private makeName(mode: ExperimentMode, seed: number): string {
    const pool = NAME_POOL[mode];
    const base = pool[seed % pool.length];
    return `${base} ${String(seed % 10000).padStart(4, '0')}`;
  }

  private loadSettings(): AppSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        const q = parsed.quality;
        if (q === 'high' || q === 'balanced' || q === 'low') return { quality: q };
      }
    } catch {
      /* ignore */
    }
    return { quality: 'high' };
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  // -------------------------------------------------------------------------
  // Snapshot / analytics handlers
  // -------------------------------------------------------------------------

  private handleSnapshot(snap: Snapshot): void {
    const prev = this.snapshot;
    const prevSelectedId = prev?.selected?.detail.id ?? this.selectedOrgId;
    this.snapshot = snap;
    this.playing = snap.playing;
    this.speed = snap.speed;
    this.lastWorldKey = `${snap.seed}|${snap.world.width}|${snap.world.length}|${snap.world.depth}`;

    // Follow handling when the camera was tracking an organism that died.
    const newId = snap.selected?.detail.id ?? null;
    if (this.following && newId !== prevSelectedId) {
      const died = prevSelectedId !== null && prev?.selected?.detail.id === prevSelectedId && !snap.organisms.some((o) => o.id === prevSelectedId);
      if (died) {
        this.disableFollow();
        this.notify('The followed organism is no longer living. Camera follow released.', 'warn');
      }
    }
    if (this.pendingFocusId !== null && newId === this.pendingFocusId) {
      this.pendingFocusId = null;
      this.enableFollow(true);
    }

    this.viewport.setSnapshot(snap);
    this.timeline.update(snap, snap.playing);
    this.timeline.setSpeed(snap.speed);

    // Inspector updates are throttled, but selection changes apply immediately.
    const now = performance.now();
    if (newId !== this.lastInspectedId || now - this.inspectorLastUpdate > 190) {
      this.lastInspectedId = newId;
      this.inspectorLastUpdate = now;
      this.inspector.update(snap);
      this.inspector.setFollowing(this.following);
      this.updateHudSelection(snap);
    }
    this.selectedOrgId = newId;

    if (this.analytics) this.worldControls.syncLive(snap, this.analytics);
    this.updateHudScenario(snap);
    this.hideEmptyBanners(snap);
    for (const ws of Object.values(this.workspaces)) ws.updateSnapshot(snap, this.analytics);
    this.updateFollowUi();
  }

  private handleAnalytics(a: AnalyticsBundle): void {
    this.analytics = a;
    // Keep the local configuration mirror in sync with engine-side normalisation
    // and adaptive adjustments without overwriting a slider the user is using.
    if (performance.now() - this.lastLocalConfigAt > 650) {
      const server = cloneConfig(a.config);
      const worldDraft = { ...this.config.world };
      this.config = { ...server, world: this.pickWorldForSync(server.world, worldDraft) };
      this.worldControls.syncValues(this.config, false);
    }
    this.timeline.updateEvents(a.events);
    if (this.snapshot) this.worldControls.syncLive(this.snapshot, a);
    for (const ws of Object.values(this.workspaces)) {
      ws.updateAnalytics(a);
      if (this.snapshot) ws.updateSnapshot(this.snapshot, a);
    }
  }

  private pickWorldForSync(serverWorld: WorldConfig, draft: WorldConfig): WorldConfig {
    // If world geometry differs from the engine it is an unapplied draft; the
    // WorldControls component holds the draft inputs and readWorldDraft()
    // supplies them when the user applies. The mirror can safely take server.
    void draft;
    return { ...serverWorld };
  }

  // -------------------------------------------------------------------------
  // Topbar, HUD and tabs
  // -------------------------------------------------------------------------

  private updateTopbar(): void {
    const nameEl = document.getElementById('tb-exp-name');
    if (nameEl) nameEl.textContent = this.current?.name ?? '—';
    const pill = document.getElementById('tb-mode-pill');
    if (pill) pill.textContent = MODE_BY_ID[this.current?.mode ?? 'natural']?.name ?? '—';
    const meta = document.getElementById('tb-exp-meta');
    if (meta) meta.textContent = `seed ${this.seedShown ?? this.snapshot?.seed ?? '—'} · ${this.saveStatus}`;
  }

  private updateHudScenario(snap: Snapshot): void {
    if (this.seedShown !== snap.seed) {
      this.seedShown = snap.seed;
      this.worldControls.setSeed(snap.seed);
      this.updateTopbar();
    }
    const modeEl = document.getElementById('hud-mode');
    if (modeEl) modeEl.textContent = this.current?.name ?? MODE_BY_ID[snap.mode]?.name ?? snap.mode;
    const worldEl = document.getElementById('hud-world');
    const modeName = MODE_BY_ID[snap.mode]?.name ?? snap.mode;
    if (worldEl) worldEl.textContent = `${modeName} · ${snap.world.width} × ${snap.world.length} × ${snap.world.depth} m · seed ${snap.seed}`;
    const eventsEl = document.getElementById('hud-events');
    if (eventsEl) {
      eventsEl.innerHTML = snap.summary.activeEvents
        .map((ev) => `<span class="hud-event-chip">${escapeHtml(ev.label)} <b>${Math.ceil(ev.remaining)} s</b></span>`)
        .join('');
    }
  }

  private updateHud(info: HudInfo): void {
    this.lastHud = info;
    const snap = this.snapshot;
    const set = (id: string, text: string) => {
      const el = document.getElementById(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    set('hud-depth', `${fmt(info.cameraDepth, 1)} m`);
    set('hud-zone', depthZone(info.cameraDepth).name);
    set('hud-x', fmt(info.targetX, 1));
    set('hud-y', fmt(info.targetY, 1));
    set('hud-z', fmt(info.targetZ, 1));
    set('hud-tdepth', `${fmt(info.targetDepth, 1)} m`);
    set('hud-fps', `${Math.round(info.fps)} fps`);
    const worldDepth = snap?.world.depth ?? 30;
    const pct = Math.max(0, Math.min(100, (info.cameraDepth / worldDepth) * 100));
    const fill = document.getElementById('hud-gauge-fill');
    if (fill) fill.style.height = `${pct}%`;
    const mark = document.getElementById('hud-gauge-mark');
    if (mark) mark.style.top = `${pct}%`;
    const zone = depthZone(info.cameraDepth);
    const zoneEl = document.getElementById('hud-gauge-zone');
    if (zoneEl) zoneEl.dataset.zone = String(zone.index);
    if (this.following !== info.follow) {
      this.following = info.follow;
      this.inspector.setFollowing(info.follow);
    }
  }

  private updateFollowUi(): void {
    const btn = document.getElementById('hud-follow');
    if (btn) {
      btn.classList.toggle('active', this.following);
      const span = btn.querySelector('span');
      if (span) span.textContent = this.following ? 'Following' : 'Follow';
      btn.setAttribute('aria-pressed', this.following ? 'true' : 'false');
    }
    this.inspector.setFollowing(this.following);
    const closeBtn = document.querySelector<HTMLButtonElement>('.hud-cams [data-cam="closeup"]');
    if (closeBtn) closeBtn.classList.toggle('active', this.following);
  }

  private updateHudSelection(snap: Snapshot): void {
    const box = document.getElementById('hud-selection');
    const sel = snap.selected;
    if (!box) return;
    if (!sel) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const dot = document.getElementById('hud-sel-dot');
    if (dot) dot.style.background = sel.detail.speciesColor;
    const name = document.getElementById('hud-sel-name');
    if (name) name.textContent = `#${sel.detail.id} · ${sel.detail.speciesName}`;
    const meta = document.getElementById('hud-sel-meta');
    if (meta) meta.textContent = `Gen ${sel.detail.generation} · ${sel.detail.neural.neurons} neuron${sel.detail.neural.neurons === 1 ? '' : 's'} · fitness ${fmt(sel.detail.behaviour.fitness, 1)} · ${fmt(sel.detail.currentSpeed, 2)} m/s`;
  }

  private hideEmptyBanners(snap: Snapshot): void {
    const extinct = document.getElementById('hud-extinction');
    if (extinct) extinct.hidden = snap.summary.population > 0;
  }

  private setActiveCam(preset: CameraPreset | null): void {
    document.querySelectorAll<HTMLButtonElement>('.hud-cams [data-cam]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cam === preset);
    });
  }

  private handleCameraPreset(preset: CameraPreset): void {
    if (preset === 'closeup' && !this.snapshot?.selected) {
      this.notify('Select a living organism first, then use Close-up.', 'info');
      return;
    }
    this.setActiveCam(preset);
    this.viewport.setCameraPreset(preset);
    // Viewport calls onFollowChange when the follow state changes.
    this.following = this.viewport.isFollowing();
    this.updateFollowUi();
  }

  private updateLeftToggle(collapsed: boolean): void {
    const app = document.getElementById('app')!;
    app.classList.toggle('left-collapsed', collapsed);
    const btn = document.getElementById('left-collapse');
    if (btn) {
      btn.innerHTML = icon(collapsed ? 'chevronRight' : 'chevronLeft', 15);
      btn.title = collapsed ? 'Open world controls' : 'Close world controls';
      btn.setAttribute('aria-label', collapsed ? 'Open world controls' : 'Close world controls');
    }
  }

  private toggleLeftSidebar(): void {
    const sidebar = document.querySelector<HTMLElement>('.sidebar.left');
    const right = document.querySelector<HTMLElement>('.sidebar.right');
    if (!sidebar) return;
    const collapsed = !sidebar.classList.contains('collapsed');
    sidebar.classList.toggle('collapsed', collapsed);
    if (!collapsed && this.compact) right?.classList.add('collapsed');
    this.updateLeftToggle(collapsed);
  }

  private toggleRightSidebar(): void {
    const sidebar = document.querySelector<HTMLElement>('.sidebar.right');
    const left = document.querySelector<HTMLElement>('.sidebar.left');
    if (!sidebar) return;
    const collapsed = !sidebar.classList.contains('collapsed');
    sidebar.classList.toggle('collapsed', collapsed);
    if (!collapsed && this.compact) {
      left?.classList.add('collapsed');
      this.updateLeftToggle(true);
    }
  }

  /**
   * Below 1280 CSS px the sidebars become instrument drawers: the ocean keeps
   * the full working width and the left/right rails open their panels as
   * overlays. On wider desktops all three columns stay docked.
   */
  private applyResponsiveLayout(force: boolean): void {
    const compact = window.innerWidth <= this.compactBreakpoint;
    if (!force && compact === this.compact) return;
    this.compact = compact;
    const app = document.getElementById('app')!;
    const left = document.querySelector<HTMLElement>('.sidebar.left');
    const right = document.querySelector<HTMLElement>('.sidebar.right');
    app.classList.toggle('compact-layout', compact);
    if (compact) {
      left?.classList.add('collapsed');
      right?.classList.add('collapsed');
      this.updateLeftToggle(true);
    } else {
      left?.classList.remove('collapsed');
      right?.classList.remove('collapsed');
      this.updateLeftToggle(false);
    }
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 30);
  }

  setTab(tab: TabId): void {
    if (!TAB_IDS.includes(tab)) return;
    this.tab = tab;
    document.querySelectorAll<HTMLButtonElement>('#main-nav [data-tab]').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
    const host = document.getElementById('tab-workspace')!;
    host.hidden = tab === 'ocean';
    for (const key of Object.keys(this.workspaces) as Exclude<TabId, 'ocean'>[]) {
      const ws = this.workspaces[key];
      if (key === tab) {
        if (this.snapshot) ws.updateSnapshot(this.snapshot, this.analytics);
        if (this.analytics) ws.updateAnalytics(this.analytics);
        ws.setVisible(true);
      } else {
        ws.setVisible(false);
      }
    }
    if (tab !== 'ocean' && this.placementMode) this.setPlacementMode(false);
  }

  getTab(): TabId {
    return this.tab;
  }

  // -------------------------------------------------------------------------
  // Playback & configuration
  // -------------------------------------------------------------------------

  private togglePlay(): void {
    const next = !this.snapshot?.playing;
    this.client.play(next);
    if (!next) setTimeout(() => void this.saveExperiment(true), 450);
  }

  private stepOnce(): void {
    if (this.snapshot?.playing) {
      this.client.play(false);
      setTimeout(() => this.client.step(), 80);
    } else {
      this.client.step();
    }
  }

  private setSpeed(speed: number): void {
    this.speed = Math.max(1, Math.min(8, Math.round(speed)));
    this.client.setSpeed(this.speed);
  }

  private handleLiveField(path: string, value: number | string | boolean): void {
    setPath(this.config, path, value);
    this.lastLocalConfigAt = performance.now();
    if (this.configTimer) clearTimeout(this.configTimer);
    this.configTimer = setTimeout(() => {
      this.configTimer = null;
      this.client.applyConfig(normalizeConfig(this.config));
    }, 110);
  }

  private confirmApplyWorld(world: WorldConfig): void {
    const snap = this.snapshot;
    if (!snap) return;
    const old = snap.world;
    const same = old.width === world.width && old.length === world.length && old.depth === world.depth && old.terrainComplexity === world.terrainComplexity;
    if (same) {
      this.notify('World geometry is unchanged. Use Reset only if you want to restart from the seed.', 'info');
      return;
    }
    this.confirmDialog(
      'Apply new world geometry?',
      `<p>This rebuilds the ocean as <b>${world.width} × ${world.length} × ${world.depth} m</b> (terrain complexity ${(world.terrainComplexity * 100).toFixed(0)}%) from the current seed, replacing all organisms, food, species, lineages, history and events.</p>
       <div class="confirm-facts"><span>Previous</span><b>${old.width} × ${old.length} × ${old.depth} m</b><span>New</span><b>${world.width} × ${world.length} × ${world.depth} m</b><span>Depth zone</span><b>${depthZone(world.depth * 0.8).name} at habitat depth</b></div>
       <p class="modal-note">The simulation time resets to 00:00. Save first if you want to keep the current run.</p>`,
      'Apply & reset world',
      () => {
        const next = normalizeConfig({ ...this.config, world });
        this.config = next;
        this.lastLocalConfigAt = 0;
        this.analytics = null;
        this.worldControls.syncValues(next, true);
        this.disableFollow();
        this.setPlacementMode(false);
        this.saveStatus = 'unsaved changes';
        this.updateTopbar();
        this.client.reset(next, snap.seed);
        this.notify('World rebuilt at the new dimensions. Fresh founders introduced.', 'good');
      },
      false,
    );
  }

  private confirmClearFood(): void {
    const count = this.snapshot?.foods.length ?? 0;
    this.confirmDialog(
      'Clear all food patches?',
      `<p>This removes <b>${count}</b> active and depleted food patches permanently. Regeneration stops because there are no patches left to regenerate. Organisms will have to rely on stored energy, carrion and each other — extinction is likely.</p>
       <p class="modal-note">You can still add new blooms or new food sources from the Events panel afterwards.</p>`,
      'Clear all food',
      () => {
        this.client.clearFood();
        this.notify('All food patches removed.', 'warn');
      },
      true,
    );
  }

  private addFoodAtCenter(kind: 'phytoplankton' | 'zooplankton'): void {
    const h = this.lastHud;
    const snap = this.snapshot;
    if (!snap) return;
    const x = h ? h.targetX : 0;
    const z = h ? h.targetZ : 0;
    // Three.js world Y equals negative depth; the engine clamps the final point
    // inside the seafloor and world bounds. Fallback keeps blooms in upper water.
    const worldY = h ? h.targetY : -Math.max(3, Math.min(16, snap.world.depth * 0.25));
    this.client.addFood([x, worldY, z], kind, 5);
    this.notify(`${kind === 'zooplankton' ? 'Zooplankton' : 'Phytoplankton'} bloom released near the camera target.`, 'good');
  }

  private setPlacementMode(active: boolean): void {
    this.placementMode = active;
    if (active && this.tab !== 'ocean') this.setTab('ocean');
    this.viewport.setFoodPlacementMode(active);
    this.worldControls.setPlacementMode(active);
    const banner = document.getElementById('hud-placement');
    if (banner) banner.hidden = !active;
    const hint = document.getElementById('hud-hint');
    if (hint) {
      hint.innerHTML = active
        ? `${icon('crosshair', 13)}<span><b>Placement mode active.</b> Click the water or seafloor to release a plankton bloom. Esc or the sidebar button cancels.</span>`
        : `${icon('camera', 13)}<span>Drag to orbit · Right-drag / Shift-drag to pan · Scroll to zoom · Click an organism to inspect</span>`;
    }
    if (active) this.notify('Placement mode: click anywhere in the ocean to release five phytoplankton patches.', 'info');
  }

  // -------------------------------------------------------------------------
  // Follow & inspection
  // -------------------------------------------------------------------------

  private enableFollow(enable: boolean): void {
    if (enable) {
      if (!this.snapshot?.selected) {
        this.notify('No living organism is selected to follow.', 'info');
        return;
      }
      this.following = true;
      this.viewport.setFollow(true);
      this.viewport.setCameraPreset('closeup');
      this.setActiveCam('closeup');
      this.inspector.setFollowing(true);
      this.updateFollowUi();
    } else {
      this.following = false;
      this.viewport.setFollow(false);
      this.inspector.setFollowing(false);
      this.updateFollowUi();
    }
  }

  private disableFollow(): void {
    if (!this.following) return;
    this.following = false;
    this.viewport.setFollow(false);
    this.inspector.setFollowing(false);
    this.updateFollowUi();
  }

  followSelected(): void {
    if (this.following) {
      this.enableFollow(false);
      const closeBtn = document.querySelector<HTMLButtonElement>('.hud-cams [data-cam="closeup"]');
      if (closeBtn?.classList.contains('active')) {
        // The camera stays where it is; no active preset remains.
        closeBtn.classList.remove('active');
      }
    } else {
      this.enableFollow(true);
    }
  }

  isFollowing(): boolean {
    return this.following;
  }

  selectOrganism(id: number): void {
    this.disableFollow();
    this.client.select(id);
  }

  inspectInOcean(id: number): void {
    this.disableFollow();
    this.pendingFocusId = id;
    this.client.select(id);
    this.setTab('ocean');
  }

  setCompare(organismId: number | null): void {
    this.client.compare(organismId);
  }

  viewAncestor(ancestorId: number | null): void {
    this.client.viewAncestor(ancestorId);
  }

  // -------------------------------------------------------------------------
  // Experiment lifecycle
  // -------------------------------------------------------------------------

  private resetRuntimeUi(): void {
    this.analytics = null;
    this.following = false;
    this.pendingFocusId = null;
    this.selectedOrgId = null;
    this.lastInspectedId = null;
    this.saveStatus = 'new run — not saved yet';
    this.setPlacementMode(false);
    this.inspector.setFollowing(false);
  }

  startNewExperiment(mode: ExperimentMode): void {
    const info = MODE_BY_ID[mode];
    this.confirmDialog(
      `Start “${info.name}”?`,
      `<p>${info.description}</p>
       <ul class="modal-list">${info.setup.map((x) => `<li>${x}</li>`).join('')}</ul>
       <p class="modal-note">A new experiment with a fresh random seed replaces the current run in the simulation worker. Save the current experiment first if you want to return to it.</p>`,
      `Start ${info.name}`,
      () => void this.createNewExperiment(mode),
      false,
    );
  }

  private async createNewExperiment(mode: ExperimentMode): Promise<void> {
    const seed = randomSeed();
    const cfg = defaultConfig(mode, seed);
    this.config = cfg;
    this.current = { id: makeExperimentId(), name: this.makeName(mode, seed), mode, createdAt: Date.now() };
    this.lastSavedId = null;
    this.lastLocalConfigAt = 0;
    this.resetRuntimeUi();
    this.worldControls.syncValues(cfg, true);
    this.worldControls.setSeed(seed);
    this.setTab('ocean');
    this.updateTopbar();
    await this.client.initNew(cfg, seed, true, 1);
    this.notify(`Started “${this.current.name}” (${MODE_BY_ID[mode].name}, seed ${seed}).`, 'good');
  }

  duplicateCurrentExperiment(): void {
    void this.duplicateCurrent();
  }

  private async duplicateCurrent(): Promise<void> {
    if (!this.snapshot) return;
    try {
      const state = await this.client.exportState();
      const originalName = this.current.name;
      this.current = {
        id: makeExperimentId(),
        name: `${originalName} (copy)`,
        mode: this.current.mode,
        createdAt: Date.now(),
      };
      this.lastSavedId = null;
      this.saveStatus = 'saving duplicate…';
      this.updateTopbar();
      await this.client.initSerialized(state, true);
      await this.saveExperiment();
      this.notify(`Duplicated run as “${this.current.name}”.`, 'good');
    } catch (err) {
      this.notify(`Could not duplicate experiment: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  resetCurrent(): void {
    const snap = this.snapshot;
    if (!snap) return;
    this.confirmDialog(
      'Reset this experiment?',
      `<p>The world is recreated from <b>seed ${snap.seed}</b> using the current sidebar settings and world geometry draft. All organisms, species, food, history and events return to their initial state.</p>
       <p class="modal-note">This is a deterministic replay from the seed: identical settings and seed reproduce the same sequence. Use New experiment or Duplicate for a different starting seed.</p>`,
      'Reset experiment',
      () => {
        const worldDraft = this.worldControls.readWorldDraft();
        const cfg = normalizeConfig({ ...this.config, world: worldDraft });
        this.config = cfg;
        this.lastLocalConfigAt = 0;
        this.worldControls.syncValues(cfg, true);
        this.resetRuntimeUi();
        this.disableFollow();
        this.client.reset(cfg, snap.seed);
        this.notify(`Experiment reset from seed ${snap.seed}.`, 'info');
      },
      false,
    );
  }

  renameExperiment(): void {
    this.openModal(
      `
      <div class="modal-head"><span class="eyebrow">EXPERIMENT</span><h2>Rename experiment</h2><p>Give this run a name that will appear in saved experiments and comparisons.</p></div>
      <div class="modal-body">
        <label class="text-field"><span>Experiment name</span><input id="rename-input" type="text" maxlength="64" value="${escapeHtml(this.current.name)}" autocomplete="off" /></label>
      </div>
      <div class="modal-actions"><button class="btn subtle" type="button" data-cancel>Cancel</button><button class="btn primary" type="button" id="rename-save">${icon('check', 14)} Save name</button></div>`,
      {
        size: 'sm',
        onMount: (root) => {
          const input = root.querySelector<HTMLInputElement>('#rename-input')!;
          root.querySelector('[data-cancel]')!.addEventListener('click', () => this.closeModal());
          const apply = () => {
            const value = input.value.trim().slice(0, 64) || this.current.name;
            this.current.name = value;
            this.closeModal();
            this.updateTopbar();
            if (!this.saving) void this.saveExperiment();
          };
          root.querySelector('#rename-save')!.addEventListener('click', apply);
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') apply();
          });
          requestAnimationFrame(() => {
            input.focus();
            input.select();
          });
        },
      },
    );
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------

  private setSaveStatus(text: string): void {
    this.saveStatus = text;
    this.updateTopbar();
  }

  async saveExperiment(auto = false): Promise<void> {
    if (this.saving || !this.snapshot) return;
    this.saving = true;
    this.setSaveStatus('saving…');
    try {
      const state = await this.client.exportState();
      const snap = this.snapshot;
      if (!snap) return;
      const now = Date.now();
      const record: StoredExperiment = {
        id: this.current.id,
        name: this.current.name,
        mode: snap.mode,
        createdAt: this.current.createdAt,
        updatedAt: now,
        summary: summarize(snap),
        state,
      };
      await this.store.put(record);
      this.store.setActiveId(record.id);
      this.lastSavedId = record.id;
      const time = new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      this.setSaveStatus(`saved ${time}`);
      if (!auto) this.notify(`Experiment saved locally (${fmtTime(snap.time)} simulated, generation ${snap.generation}).`, 'good');
      if (this.experimentsWs) void this.experimentsWs.refreshSaved();
    } catch (err) {
      this.setSaveStatus('save failed');
      this.notify(`Save failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      this.saving = false;
    }
  }

  saveCurrent(): Promise<void> {
    return this.saveExperiment();
  }

  async saveCheckpoint(): Promise<void> {
    if (!this.snapshot) return;
    try {
      const state = await this.client.exportState();
      const now = Date.now();
      const rec: StoredExperiment = {
        id: makeExperimentId(),
        name: `${this.current.name} · checkpoint t=${fmtTime(this.snapshot.time)}`,
        mode: this.snapshot.mode,
        createdAt: now,
        updatedAt: now,
        summary: summarize(this.snapshot),
        state,
      };
      await this.store.put(rec);
      this.notify(`Checkpoint saved: “${rec.name}”.`, 'good');
      await this.experimentsWs.refreshSaved();
    } catch (err) {
      this.notify(`Checkpoint failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  async loadExperiment(id: string): Promise<void> {
    await this.applyLoadedById(id, true);
  }

  private async applyLoadedById(id: string, notifySuccess: boolean): Promise<void> {
    try {
      const rec = await this.store.get(id);
      if (!rec || !rec.state) {
        this.notify('Saved experiment not found.', 'error');
        return;
      }
      this.closeModal();
      this.applyLoadedRecordMeta(rec);
      this.config = normalizeConfig(rec.state.config);
      this.worldControls.syncValues(this.config, true);
      this.worldControls.setSeed(rec.state.seed);
      this.disableFollow();
      this.setPlacementMode(false);
      this.analytics = null;
      this.current = { id: rec.id, name: rec.name, mode: rec.mode, createdAt: rec.createdAt };
      this.lastSavedId = rec.id;
      this.store.setActiveId(rec.id);
      this.setTab('ocean');
      this.updateTopbar();
      await this.client.initSerialized(rec.state, true);
      if (this.experimentsWs) void this.experimentsWs.refreshSaved();
      if (notifySuccess) this.notify(`Loaded “${rec.name}”. Simulation resumes from saved time ${fmtTime(rec.summary.time)}.`, 'good');
    } catch (err) {
      this.notify(`Could not load experiment: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  async deleteExperiment(id: string): Promise<void> {
    try {
      await this.store.remove(id);
      if (id === this.current.id) {
        if (this.experimentsWs) void this.experimentsWs.refreshSaved();
        this.notify('The active experiment was deleted. Starting a fresh Natural Evolution run.', 'info');
        await this.createNewExperiment('natural');
      } else {
        this.notify('Saved experiment deleted.', 'info');
      }
    } catch (err) {
      this.notify(`Delete failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  getStoredExperiments(): Promise<StoredExperiment[]> {
    return this.store.list();
  }

  private openLoadModal(): void {
    this.openModal(
      `
      <div class="modal-head"><span class="eyebrow">LOCAL ARCHIVE</span><h2>Load experiment</h2><p>Saved runs live in this browser’s IndexedDB. Loading replaces the current run in the worker; save first if needed.</p></div>
      <div class="modal-body"><div id="load-list" class="load-list"><div class="empty-state small">Reading local archive…</div></div></div>
      <div class="modal-actions"><button class="btn subtle" type="button" data-cancel>Close</button></div>`,
      {
        size: 'lg',
        onMount: (root) => {
          root.querySelector('[data-cancel]')!.addEventListener('click', () => this.closeModal());
          const list = root.querySelector<HTMLElement>('#load-list')!;
          void this.store.list().then((records) => {
            if (records.length === 0) {
              list.innerHTML = `<div class="empty-state"><div class="empty-icon">${icon('folder', 24)}</div><h3>No saved experiments</h3><p>Use Save (Ctrl+S) or “Save checkpoint” in the Experiments tab to archive a run here.</p></div>`;
              return;
            }
            list.innerHTML = records
              .map((rec) => {
                const isActive = rec.id === this.current.id;
                const s = rec.summary;
                return `<div class="load-row ${isActive ? 'active' : ''}">
                  <div class="load-main"><div class="load-name">${escapeHtml(rec.name)} ${isActive ? '<span class="badge living">Active</span>' : ''}</div><div class="load-meta">${MODE_BY_ID[rec.mode]?.name ?? rec.mode} · saved ${new Date(rec.updatedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · seed ${s.seed}</div></div>
                  <div class="load-stats"><span><small>TIME</small><b>${fmtTime(s.time)}</b></span><span><small>GEN</small><b>${s.generation}</b></span><span><small>POP</small><b>${s.population}</b></span><span><small>SPECIES</small><b>${s.speciesCount}</b></span><span><small>AVG FIT</small><b>${fmt(s.avgFitness, 1)}</b></span></div>
                  <div class="load-actions">
                    <button class="btn small primary" type="button" data-load="${rec.id}">${icon('upload', 13)} Load</button>
                    <button class="btn small subtle danger" type="button" data-delete="${rec.id}" title="Delete saved experiment">${icon('trash', 13)}</button>
                  </div>
                </div>`;
              })
              .join('');
          });
          list.addEventListener('click', (e) => {
            const loadBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-load]');
            if (loadBtn) {
              const id = loadBtn.dataset.load!;
              if (id === this.current.id) {
                this.closeModal();
                this.notify('That experiment is already active.', 'info');
              } else {
                void this.applyLoadedById(id, true);
              }
              return;
            }
            const delBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-delete]');
            if (delBtn) {
              const id = delBtn.dataset.delete!;
              void this.deleteExperiment(id).then(() => {
                if (this.modalOpen) this.openLoadModal();
              });
            }
          });
        },
      },
    );
  }

  // -------------------------------------------------------------------------
  // Event, adaptive, founders, exports
  // -------------------------------------------------------------------------

  triggerEvent(kind: EnvironmentEventName): void {
    this.client.triggerEvent(kind);
    const info = EVENT_BY_KIND[kind];
    if (info) this.notify(`${info.label}: ${info.duration > 0 ? 'active for ' + info.duration + ' s.' : 'applied immediately.'}`, kind === 'pollution' || kind === 'food_shortage' ? 'warn' : 'info');
  }

  addPrimitiveFounders(count: number): void {
    this.client.addFounders(count);
    this.notify(`${count} primitive one-neuron founders introduced as a new lineage.`, 'good');
  }

  setAdaptive(enabled: boolean): void {
    this.config.adaptive.enabled = enabled;
    this.lastLocalConfigAt = 0;
    this.client.applyConfig(normalizeConfig(this.config));
    this.worldControls.syncValues(this.config, false);
    this.notify(enabled ? 'Adaptive environment enabled. Assessments use measured performance only.' : 'Adaptive environment disabled.', 'info');
  }

  setLearningMode(mode: LearningMode): void {
    this.config.evolution.learningMode = mode;
    this.client.applyConfig(normalizeConfig(this.config));
  }

  exportCSV(): void {
    const a = this.analytics;
    if (!a || a.history.length === 0) {
      this.notify('No analytics samples recorded yet.', 'warn');
      return;
    }
    const columns: (keyof StatsSample)[] = [
      'time', 'generation', 'population', 'births', 'deaths', 'predators', 'prey', 'speciesCount', 'extinctSpecies',
      'avgNeurons', 'maxNeurons', 'avgConnections', 'geneticDiversity', 'mutationFrequency', 'speciations', 'extinctionRate',
      'avgSpeed', 'maxSpeed', 'avgDistance', 'foodConsumed', 'foodStock', 'foodEfficiency', 'escapes', 'huntingSuccess',
      'avgFitness', 'maxFitness', 'energyEfficiency', 'avgEnergy', 'avgMass', 'avgPredation',
    ];
    const lines = [columns.join(',')];
    for (const row of a.history) {
      const cells: string[] = [];
      for (const c of columns) {
        const v = row[c];
        const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : 0;
        cells.push(String(n));
      }
      lines.push(cells.join(','));
    }
    const meta = `# DEEP BLUE analytics export | experiment: ${this.current.name} | mode: ${this.snapshot?.mode} | seed: ${this.snapshot?.seed} | exported: ${new Date().toISOString()}`;
    const csv = `${meta}\n${lines.join('\n')}\n`;
    downloadFile(`${slugify(this.current.name)}-analytics.csv`, csv, 'text/csv;charset=utf-8');
    this.notify(`Exported ${a.history.length} analytics samples to CSV.`, 'good');
  }

  exportGenome(): void {
    if (!this.snapshot?.selected) {
      this.notify('Select a living organism before exporting a genome.', 'warn');
      return;
    }
    const id = this.snapshot.selected.detail.id;
    void this.client.exportGenome(id).then((data) => {
      const err = (data as { error?: string }).error;
      if (err) {
        this.notify(err, 'warn');
        return;
      }
      downloadFile(`${slugify(this.current.name)}-genome-${id}.json`, JSON.stringify(data, null, 2), 'application/json');
      this.notify(`Exported genome G-${this.snapshot?.selected?.detail.genomeId ?? ''} for organism #${id}.`, 'good');
    });
  }

  exportLineage(): void {
    if (!this.snapshot?.selected) {
      this.notify('Select a living organism before exporting a lineage.', 'warn');
      return;
    }
    const id = this.snapshot.selected.detail.id;
    void this.client.exportLineage(id).then((data) => {
      const err = (data as { error?: string }).error;
      if (err) {
        this.notify(err, 'warn');
        return;
      }
      downloadFile(`${slugify(this.current.name)}-lineage-${id}.json`, JSON.stringify(data, null, 2), 'application/json');
      this.notify(`Exported ancestor chain and species history for organism #${id}.`, 'good');
    });
  }

  // -------------------------------------------------------------------------
  // Modals, settings, help, notifications
  // -------------------------------------------------------------------------

  private openModal(html: string, opts: { size?: 'sm' | 'md' | 'lg'; onMount?: (root: HTMLElement) => void } = {}): void {
    const root = document.getElementById('modal-root')!;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal ${opts.size ?? 'md'}" role="dialog" aria-modal="true">${html}</div></div>`;
    root.classList.add('open');
    this.modalOpen = true;
    if (opts.onMount) opts.onMount(root);
  }

  private closeModal(): void {
    const root = document.getElementById('modal-root')!;
    root.innerHTML = '';
    root.classList.remove('open');
    this.modalOpen = false;
    this.modals = null;
  }

  private confirmDialog(title: string, bodyHtml: string, confirmLabel: string, onConfirm: () => void, danger = false): void {
    this.openModal(
      `
      <div class="modal-head"><span class="eyebrow">CONFIRM</span><h2>${escapeHtml(title)}</h2></div>
      <div class="modal-body modal-copy">${bodyHtml}</div>
      <div class="modal-actions"><button class="btn subtle" type="button" id="confirm-cancel">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" type="button" id="confirm-ok">${escapeHtml(confirmLabel)}</button></div>`,
      {
        size: 'md',
        onMount: (root) => {
          root.querySelector('#confirm-cancel')!.addEventListener('click', () => this.closeModal());
          root.querySelector('#confirm-ok')!.addEventListener('click', () => {
            this.closeModal();
            onConfirm();
          });
        },
      },
    );
  }

  private openSettingsModal(): void {
    const q = this.settings.quality;
    this.openModal(
      `
      <div class="modal-head"><span class="eyebrow">SETTINGS</span><h2>Graphics &amp; workspace</h2><p>Rendering detail changes only what you see. Simulation physics, sensing, evolution and determinism are identical at every quality.</p></div>
      <div class="modal-body">
        <div class="settings-block">
          <span class="mini-label">RENDER QUALITY</span>
          <div class="quality-options" id="quality-options">
            <button type="button" data-quality="high" class="${q === 'high' ? 'active' : ''}"><strong>High</strong><small>Up to 1.75× pixel ratio · soft shadows · 1,500 particles · 9 light shafts · full terrain detail</small></button>
            <button type="button" data-quality="balanced" class="${q === 'balanced' ? 'active' : ''}"><strong>Balanced</strong><small>Up to 1.35× pixel ratio · shadows · 900 particles · 9 light shafts · reduced terrain detail</small></button>
            <button type="button" data-quality="low" class="${q === 'low' ? 'active' : ''}"><strong>Reduced detail</strong><small>1× pixel ratio · no shadows · 420 particles · 5 shafts · simplified terrain &amp; organism meshes</small></button>
          </div>
          <p class="modal-note">Quality can also be changed while the simulation is running; the ocean is rebuilt around the same state.</p>
        </div>
        <div class="settings-block">
          <span class="mini-label">WORKSPACE BEHAVIOUR</span>
          <ul class="modal-list">
            <li><b>Autosave:</b> complete experiment saved locally about every 25 seconds while running and when the tab becomes hidden.</li>
            <li><b>Seeded determinism:</b> resetting from the same seed and settings reproduces the same initial conditions and stochastic sequence; changing rendering has no effect on the simulation.</li>
            <li><b>Worker separation:</b> the simulation runs in a Web Worker and keeps advancing while panels are closed or other tabs are open.</li>
          </ul>
        </div>
      </div>
      <div class="modal-actions"><button class="btn subtle" type="button" data-cancel>Close</button></div>`,
      {
        size: 'md',
        onMount: (root) => {
          root.querySelector('[data-cancel]')!.addEventListener('click', () => this.closeModal());
          root.querySelector('#quality-options')!.addEventListener('click', (e) => {
            const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-quality]');
            if (!btn) return;
            const quality = btn.dataset.quality as ViewportQuality;
            this.settings.quality = quality;
            this.saveSettings();
            root.querySelectorAll('#quality-options button').forEach((b) => b.classList.toggle('active', b === btn));
            this.viewport.setQuality(quality);
            this.notify(`Render quality set to ${quality === 'low' ? 'reduced detail' : quality}.`, 'info');
          });
        },
      },
    );
  }

  private openHelpModal(): void {
    const coreRows = [
      ['Energy', 'Internal', 'Energy reserve, mapped to [−1, 1]; full = +1.'],
      ['Food fore / lateral / vertical', 'Nutrition', 'Direction to the nearest detectable food patch in body coordinates.'],
      ['Food range', 'Nutrition', 'Proximity of nearest patch (1 = touching).'],
      ['Ground', 'Environment', 'Seafloor proximity.'],
    ];
    const optional = ['Threat fore / lateral / vertical / range', 'Prey fore / lateral / vertical / range', 'Flow fore / lateral / vertical / speed', 'Light', 'Depth', 'Temperature', 'Pressure', 'Oxygen', 'Vibration (movement)', 'Contact', 'Damage', 'Fatigue', 'Recent meal', 'Roll'];
    this.openModal(
      `
      <div class="modal-head"><span class="eyebrow">FIELD GUIDE</span><h2>DEEP BLUE — how to read this ocean</h2><p>One neuron. One organism. One ocean. An unlimited number of possible evolutionary paths — none of them guaranteed.</p></div>
      <div class="modal-body help-body">
        <section>
          <h3>${icon('network', 15)} The one-neuron beginning</h3>
          <p>Every founding organism is controlled by <b>exactly one computational neuron</b>. Inputs and outputs are interface nodes, not hidden neurons. The founding cell receives six core senses, sums them with evolved weights and a bias, applies <code>tanh</code>, and projects directly to five continuous motor outputs. There is no hidden reserve network, no pre-trained controller and no scripted swimming policy.</p>
          <div class="help-table-wrap"><table class="mini-table help-table"><thead><tr><th>Core sense</th><th>Group</th><th>What it reports</th></tr></thead><tbody>
            ${coreRows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}
          </tbody></table></div>
          <p><b>Evolvable optional senses:</b> ${optional.join(' · ')}. Each enabled sense costs energy and appears in the network only after a mutation wires it in.</p>
          <p><b>Motor outputs:</b> <code>Stroke = clamp(0.28 + drive)</code> sets tonic undulation and appendage stroke effort; <code>Steer = tanh(drive)</code> commands yaw; <code>Trim = tanh(drive)</code> commands pitch; <code>Heave = tanh(drive)</code> drives active vertical swimming; <code>Burst = clamp(drive, 0, 1)</code> drives a fast start used for escapes and predatory lunges (no baseline). Stroke tone is primitive muscle tone, not navigation.</p>
        </section>
        <section>
          <h3>${icon('waves', 15)} What is simulated</h3>
          <p>The ocean is a configurable metric world (1 unit = 1 metre; default 100 × 100 × 30 m). Water is a simplified hydrodynamic medium: local current field, buoyancy from tissue density versus water density, linear + quadratic drag relative to the moving water, muscle thrust, angular damping, seafloor and rock/coral collisions. No full CFD is used. Food patches have finite energy and environmental regeneration rules; carrion comes only from dead organisms. There are no unlimited food sources.</p>
          <p>Growth, swimming, hovering, drifting, pursuit and evasion are not animations. Each body’s tail wave and appendages are driven by the same output signals integrated by the physics. A poorly coordinated organism may spin, sink or be carried by the current; navigation fitness is designed so spinning scores zero.</p>
        </section>
        <section>
          <h3>${icon('dna', 15)} Evolution &amp; lifetime learning</h3>
          <p>Genomes encode neural topology, activation functions, biases, enabled senses, continuous weights, learned offsets and morphology (body length/width, segmentation, symmetry, flexibility, appendage count/length/flexibility, fin, tail, undulation, metabolism, efficiency, buoyancy, muscle power, fatigue resistance, thermal/pressure tolerance, armour, camouflage, predatory apparatus). Mutations include weight/bias drift, new connections, neuron addition by splitting, connection/neuron deletion, re-enabling, activation changes, sensor gains/losses and morphology changes. Sexual reproduction uses NEAT-style crossover with a nearby non-kin mate; asexual reproduction is the fallback.</p>
          <p><b>Reward-modulated Hebbian learning</b> (optional) keeps eligibility traces per connection and adjusts a bounded learned weight offset using real events: food intake reinforces recently active connections, while collisions, tissue damage and failed lunges weaken them. <b>Darwinian inheritance</b> resets learned offsets at birth. <b>Lamarckian inheritance</b> passes 35% of parental learned offsets as a starting adjustment, allowing direct comparison. Turn learning off for a control run.</p>
          <p><b>Speciation</b> compares a newborn’s genome to its parent species representative across connection weights/topology, activations, optional senses and morphology. Above the compatibility threshold it buds a new named species. Rare species get a small reproduction-reserve discount; no species is protected from extinction. “Generation” is simply the highest generation-of-birth among living organisms.</p>
        </section>
        <section>
          <h3>${icon('eye', 15)} Using the workspace</h3>
          <ul class="modal-list">
            <li><b>Ocean View:</b> drag to orbit, right-drag or Shift-drag to pan, scroll to zoom. Click an organism to inspect it. Camera presets: Overview, Surface, Seabed, Close-up. Follow keeps tracking the selected organism while allowing orbit/zoom.</li>
            <li><b>World Controls (left):</b> edit geometry (applied on reset), water, light, food availability, population, mutation, learning, inheritance and adaptive mode. Flyout sliders apply live; world dimensions rebuild on confirmation.</li>
            <li><b>Inspector (right):</b> close-up 3D viewer (drag to rotate, wheel to zoom, double-click to reset), identity, physical properties, neural architecture, measured behaviour, genome traits and mutation history.</li>
            <li><b>Neural Networks:</b> drag to pan, scroll to zoom, click any neuron or connection; dashed edges carry a learned Hebbian offset; glowing moving dots show active signal propagation. Ancestor cards show preserved parental genomes across generations. Use “Compare” to view another living organism side by side.</li>
            <li><b>Species:</b> branching phylogeny, browser table, side-by-side species comparison and average traits.</li>
            <li><b>Analytics:</b> eight interactive charts from one-second records with hover values, metric-group filters and time-window selection.</li>
            <li><b>Experiments:</b> four modes, ten real environmental events, adaptive-mode controls, checkpoints, saved-run comparison, CSV / genome JSON / lineage JSON export.</li>
            <li><b>Timeline:</b> Space plays/pauses, Step advances one fixed 1/30 s tick; Reset replays the seed with current settings; speed slider runs 1×–8×; click the event ticker to open the full event log; chevron collapses the timeline.</li>
          </ul>
        </section>
        <section>
          <h3>${icon('info', 15)} Honest interpretation</h3>
          <p>DEEP BLUE contains no predetermined intelligence milestones. Generation 10 does not unlock intelligence; generation 100 does not guarantee complex swimmers. More neurons never increase fitness and instead add metabolic upkeep. Fitness is a bounded multi-objective index derived from actual events (assimilated food, offspring, survival, food-gated navigation straightness × progress, energy economy, kills, survived predator encounters). Charts, species names and comparisons never label neural size as intelligence.</p>
          <p>If a population fails, the dashboard and event log say so. Ecosystems can collapse, species can go extinct, and lineages can stagnate. You can re-seed primitive founders, reset the seed, or change the conditions — but you cannot script the organisms’ actions.</p>
        </section>
      </div>
      <div class="modal-actions"><button class="btn subtle" type="button" data-cancel>Close</button></div>`,
      {
        size: 'lg',
        onMount: (root) => {
          root.querySelector('[data-cancel]')!.addEventListener('click', () => this.closeModal());
        },
      },
    );
  }

  private onKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    if (e.key === 'Escape') {
      if (this.modalOpen) {
        this.closeModal();
        e.preventDefault();
      } else if (this.placementMode) {
        this.setPlacementMode(false);
        e.preventDefault();
      }
      return;
    }
    if (this.modalOpen || typing) return;
    if (e.code === 'Space') {
      if (this.tab === 'ocean') {
        e.preventDefault();
        this.togglePlay();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void this.saveExperiment();
      return;
    }
    if (e.key.toLowerCase() === 'f' && this.tab === 'ocean') {
      this.followSelected();
    }
  }

  notify(text: string, kind: 'info' | 'good' | 'warn' | 'error' = 'info'): void {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const toast = document.createElement('div');
    toast.className = `toast ${kind}`;
    const ico = kind === 'good' ? 'check' : kind === 'warn' || kind === 'error' ? 'alert' : 'info';
    toast.innerHTML = `${icon(ico, 15)}<span>${escapeHtml(text)}</span><button type="button" aria-label="Dismiss">${icon('x', 12)}</button>`;
    toast.querySelector('button')!.addEventListener('click', () => toast.remove());
    stack.appendChild(toast);
    while (stack.children.length > 4) stack.firstElementChild?.remove();
    setTimeout(() => {
      toast.classList.add('leaving');
      setTimeout(() => toast.remove(), 350);
    }, 4800);
  }
}
