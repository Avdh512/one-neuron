import * as THREE from 'three';
import {
  DEFAULT_CONFIG,
  MODE_BLURB,
  MODE_LABEL,
  SimConfig,
  SimMode,
  TARGET_HEIGHT_OPTIONS,
  presetForMode,
  sanitizeConfig,
} from '../core/config';
import { FIXED_DT, EngineCommand } from '../core/SimulationEngine';
import { SimulationClock } from '../core/SimulationClock';
import { randomSeed, seedToHex, tryParseSeed } from '../core/rng';
import type { EngineCommand as Cmd } from '../core/SimulationEngine';
import type { AltitudeChampion, ExperimentMeta, GenerationRecord, OrganismSnapshot, SavedExperiment, SimEvent, Snapshot, SpeciesSnapshot } from '../core/types';
import { TIER_HEIGHTS, TIER_MAX } from '../environment/WorldLayout';
import { SimulationClient } from '../worker/SimulationClient';
import { SceneManager, CameraMode } from '../rendering/SceneManager';
import { speciesColorCss } from '../rendering/colors';
import { SaveManager } from '../storage/SaveManager';
import { LeftPanel, LeftCallbacks, UISettings } from './LeftPanel';
import { InspectorPanel, InspectorCallbacks } from './InspectorPanel';
import { Timeline, TimelineCallbacks } from './Timeline';
import { NeuralView } from './NeuralView';
import { GenomeView } from './GenomeView';
import { StatsView } from './StatsView';
import { escapeXml } from './charts';
import { icon, LOGO_SVG } from './icons';

type ViewName = 'world' | 'neural' | 'genome' | 'stats';
type PlacementMode = { kind: 'add'; height: number } | { kind: 'relocate'; appleId: string } | null;

const UI_KEY = 'evolution-lab.ui.v1';
const PREF_KEY = 'evolution-lab.prefs.v1';
const AUTOSAVE_ID = 'autosave';
const AUTOSAVE_INTERVAL = 45;
const AUTOSAVE_FIRST = 18;
const STEP_TICKS = 12;
/** Available real-time multipliers, from slow motion to high-speed batch evolution. */
const SPEEDS = [0.5, 1, 2, 5, 10, 25, 50, 100, 200, 500];

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function fmtDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function ladderFraction(h: number): number {
  return Math.pow(Math.min(1, Math.max(0, h / 100)), 0.28);
}

function modeIcon(mode: SimMode): string {
  return mode === 'natural' ? 'dna' : mode === 'laboratory' ? 'flask' : 'flag';
}

function safeFilename(name: string): string {
  return (name || 'experiment').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'experiment';
}

export class App {
  private root: HTMLElement;
  private client!: SimulationClient;
  private saves = new SaveManager();
  private clock = new SimulationClock(FIXED_DT, 3000, 0.8);
  private scene!: SceneManager;
  private left!: LeftPanel;
  private inspector!: InspectorPanel;
  private timeline!: Timeline;
  private neural!: NeuralView;
  private genome!: GenomeView;
  private stats!: StatsView;

  private snap: Snapshot | null = null;
  private running = true;
  private speed = 1;
  private currentView: ViewName = 'world';
  private needAutoSelect = true;
  private placement: PlacementMode = null;
  private uiSettings: UISettings = { grid: false, labels: true, debug: false, lowPerf: false };

  private experimentName = 'Fresh Meadow';
  private seed = 1;
  private currentConfig: SimConfig = { ...DEFAULT_CONFIG };
  private currentSaveId: string | null = null;
  private currentCreatedAt: number | null = null;

  private pendingAdvance = false;
  private pendingSteps = 0;
  private lastSnapshotWall = 0;
  private lastFrame = 0;
  private lastNeuralUpdate = 0;
  private lastGenomeUpdate = 0;
  private lastStatsUpdate = 0;
  private lastLostHandled: string | null = null;
  private lastSelectedSpecies: number | null = null;
  private recentSteps: Array<{ t: number; steps: number }> = [];
  private actualSpeed = 1;

  private configDebounce: number | null = null;
  private pendingConfig: Partial<SimConfig> = {};
  private configSyncTimer: number | null = null;

  private autosaveElapsed = 0;
  private nextAutosave = AUTOSAVE_FIRST;
  private autosaveBusy = false;
  private autosaveCreatedAt: number | null = null;
  private fatalShown = false;
  private initialised = false;
  private destroyed = false;

  // DOM refs.
  private modalRoot: HTMLElement;
  private toastRoot: HTMLElement;
  private viewportContainer: HTMLElement;
  private labelLayer: HTMLElement;
  private worldLoading: HTMLElement;
  private placementHint: HTMLElement;
  private ladderEl: HTMLElement;
  private ladderTicks: Array<{ tier: number; el: HTMLElement }> = [];
  private ladderMarker: HTMLElement | null = null;
  private modalOpen = false;
  private pendingFollowId: string | null = null;
  private pointerDown: { x: number; y: number } | null = null;
  private pendingLoadName: string | null = null;

  // Altitude-champion replay playback state.
  private replayHud: HTMLElement;
  private replay: {
    champion: AltitudeChampion;
    startT: number;
    endT: number;
    time: number;
    playing: boolean;
    wasRunning: boolean;
    speed: number;
  } | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.modalRoot = document.getElementById('modal-root') as HTMLElement;
    this.toastRoot = document.getElementById('toast-root') as HTMLElement;
    this.viewportContainer = document.getElementById('viewport-container') as HTMLElement;
    this.labelLayer = document.getElementById('label-layer') as HTMLElement;
    this.worldLoading = document.getElementById('world-loading') as HTMLElement;
    this.placementHint = document.getElementById('placement-hint') as HTMLElement;
    this.ladderEl = document.getElementById('altitude-ladder') as HTMLElement;
    this.replayHud = document.getElementById('replay-hud') as HTMLElement;
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------

  async init(): Promise<void> {
    this.loadSettings();
    this.buildTopbar();
    this.buildViewTabs();
    this.buildCameraControls();
    this.buildHudSkeletons();
    this.buildLadder();
    this.buildLeaderboard();
    this.bindReplayHud();

    this.scene = new SceneManager(this.viewportContainer, this.labelLayer);
    this.scene.setLowPerformance(this.uiSettings.lowPerf);
    this.scene.setShowLabels(this.uiSettings.labels);
    this.scene.setDebug(this.uiSettings.debug);
    this.scene.setGrid(this.uiSettings.grid);
    this.scene.onCameraModeChange = () => this.updateCameraControls();

    const leftRoot = document.getElementById('left-panel') as HTMLElement;
    const rightRoot = document.getElementById('right-panel') as HTMLElement;
    const timelineRoot = document.getElementById('timeline-root') as HTMLElement;
    this.left = new LeftPanel(leftRoot, this.leftCallbacks());
    this.inspector = new InspectorPanel(rightRoot, this.inspectorCallbacks());
    this.timeline = new Timeline(timelineRoot, this.timelineCallbacks());
    this.neural = new NeuralView(document.getElementById('view-neural') as HTMLElement);
    this.genome = new GenomeView(document.getElementById('view-genome') as HTMLElement);
    this.stats = new StatsView(document.getElementById('view-stats') as HTMLElement);
    this.left.setUiSettings(this.uiSettings);
    this.timeline.setRunning(this.running);
    this.timeline.setSpeed(this.speed);
    this.clock.paused = !this.running;
    this.clock.speed = this.speed;

    // URL parameters and initial experiment.
    const q = new URLSearchParams(window.location.search);
    const parsedSeed = q.get('seed') !== null ? tryParseSeed(q.get('seed')!) : null;
    this.seed = parsedSeed !== null && parsedSeed !== 0 ? parsedSeed : randomSeed() || 1;
    let mode: SimMode = 'natural';
    const qm = q.get('mode');
    if (qm === 'natural' || qm === 'laboratory' || qm === 'flight') mode = qm;
    let config = presetForMode(mode);
    const qTarget = Number(q.get('target'));
    if (mode === 'flight' && (TARGET_HEIGHT_OPTIONS as readonly number[]).includes(qTarget)) {
      config = { ...config, flightTargetHeight: qTarget };
    }
    config = sanitizeConfig(config);
    this.currentConfig = config;
    this.experimentName = q.get('name') || (parsedSeed !== null ? `Seeded meadow ${seedToHex(this.seed).slice(0, 4)}` : 'Fresh Meadow');

    this.client = new SimulationClient();
    this.client.onSnapshot = (s) => this.handleSnapshot(s);
    this.client.onTelemetry = (t) => this.handleTelemetry(t);
    this.client.onFatal = (msg) => this.handleFatal(new Error(msg));

    this.attachWorldInput();
    this.attachKeyboard();
    this.left.syncConfig(config);
    this.updateTopbar();
    this.updateCameraControls();

    this.needAutoSelect = true;
    await this.client.init(this.seed, config);
    this.initialised = true;
    this.left.syncConfig(this.currentConfig);
    this.updateHud();
    // Hide the loading veil once the first snapshot has been painted.
    requestAnimationFrame(() => this.worldLoading.classList.add('hidden'));
    this.lastFrame = performance.now();
    requestAnimationFrame(this.loop);
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(UI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UISettings>;
        this.uiSettings = {
          grid: parsed.grid === true,
          labels: parsed.labels !== false,
          debug: parsed.debug === true,
          lowPerf: parsed.lowPerf === true,
        };
      }
      const prefsRaw = localStorage.getItem(PREF_KEY);
      if (prefsRaw) {
        const prefs = JSON.parse(prefsRaw) as { speed?: number };
        if (typeof prefs.speed === 'number' && SPEEDS.includes(prefs.speed)) {
          this.speed = prefs.speed;
          this.clock.speed = this.speed;
        }
      }
    } catch {
      // Defaults are used if storage is unavailable.
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(this.uiSettings));
      localStorage.setItem(PREF_KEY, JSON.stringify({ speed: this.speed }));
    } catch {
      // ignore storage failures
    }
  }

  // ---------------------------------------------------------------------------
  // Static chrome
  // ---------------------------------------------------------------------------

  private buildTopbar(): void {
    const top = document.getElementById('topbar') as HTMLElement;
    top.innerHTML = `
      <div class="brand">
        <span class="brand-mark">${LOGO_SVG}</span>
        <div class="brand-copy"><div class="brand-name">EVOLUTION LAB</div><div class="brand-sub">ARTIFICIAL LIFE STUDIO</div></div>
      </div>
      <div class="top-divider"></div>
      <div class="exp-block">
        <button type="button" class="exp-name-btn" id="exp-name-btn" title="Rename experiment"><span id="exp-name">—</span>${icon('edit', 12)}</button>
        <div class="exp-meta" id="exp-meta">—</div>
      </div>
      <div class="top-spacer"></div>
      <div class="autosave" id="autosave-status"><i></i><span>autosave armed</span></div>
      <div class="drawer-toggles">
        <button type="button" class="top-btn drawer-btn" data-drawer="left" title="Experiment controls" aria-label="Toggle experiment controls">${icon('sliders', 16)}<span>Controls</span></button>
        <button type="button" class="top-btn drawer-btn" data-drawer="right" title="Organism inspector" aria-label="Toggle organism inspector">${icon('eye', 16)}<span>Inspector</span></button>
      </div>
      <div class="top-actions">
        <button type="button" class="top-btn" data-top="save" title="Save experiment" aria-label="Save experiment">${icon('save', 15)}<span>Save</span></button>
        <button type="button" class="top-btn" data-top="load" title="Load experiment" aria-label="Load experiment">${icon('folder', 15)}<span>Load</span></button>
        <button type="button" class="top-btn" data-top="settings" title="Settings" aria-label="Settings">${icon('settings', 15)}<span>Settings</span></button>
        <button type="button" class="top-btn" data-top="help" title="Help and field guide" aria-label="Help and field guide">${icon('help', 15)}<span>Help</span></button>
      </div>`;
    top.querySelectorAll<HTMLButtonElement>('[data-top]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.top;
        if (action === 'save') void this.showSaveLoadModal('save');
        else if (action === 'load') void this.showSaveLoadModal('load');
        else if (action === 'settings') this.openSettingsModal();
        else if (action === 'help') this.openHelpModal();
      });
    });
    top.querySelectorAll<HTMLButtonElement>('[data-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => this.toggleDrawer(btn.dataset.drawer as 'left' | 'right'));
    });
    (document.getElementById('exp-name-btn') as HTMLElement).addEventListener('click', () => this.openRenameModal());
    const backdrop = document.createElement('div');
    backdrop.id = 'drawer-backdrop';
    backdrop.addEventListener('click', () => this.closeDrawers());
    this.root.appendChild(backdrop);
  }

  private buildViewTabs(): void {
    const el = document.getElementById('view-tabs') as HTMLElement;
    const tabs: Array<{ id: ViewName; label: string; ic: string }> = [
      { id: 'world', label: '3D World', ic: 'globe' },
      { id: 'neural', label: 'Neural Net', ic: 'network' },
      { id: 'genome', label: 'Genome', ic: 'dna' },
      { id: 'stats', label: 'Statistics', ic: 'bars' },
    ];
    el.innerHTML = tabs
      .map((t, i) => `<button type="button" class="view-tab ${t.id === this.currentView ? 'active' : ''}" data-view="${t.id}" role="tab" aria-label="${t.label}" title="${t.label}" aria-selected="${t.id === this.currentView}">${icon(t.ic, 15)}<span>${t.label}</span><kbd>${i + 1}</kbd></button>`)
      .join('');
    el.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => this.setView(btn.dataset.view as ViewName));
    });
  }

  private buildCameraControls(): void {
    const el = document.getElementById('camera-controls') as HTMLElement;
    el.innerHTML = `
      <div class="cam-seg">
        <button type="button" class="cam-btn" data-cam="orbit" title="Orbit camera · drag to rotate, right-drag to pan">${icon('globe2', 14)}<span>Orbit</span></button>
        <button type="button" class="cam-btn" data-cam="follow" title="Follow the selected organism">${icon('camera', 14)}<span>Follow</span></button>
        <button type="button" class="cam-btn" data-cam="free" title="Free camera · WASD + QE, drag to look">${icon('move', 14)}<span>Free</span></button>
      </div>
      <button type="button" class="cam-reset" data-cam="reset" title="Reset camera">${icon('reset', 14)}</button>`;
    el.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cam]');
      if (!btn) return;
      const cam = btn.dataset.cam;
      if (cam === 'reset') {
        this.scene.setCameraMode('orbit');
        this.scene.resetCamera();
        this.updateCameraControls();
      } else if (cam === 'orbit' || cam === 'follow' || cam === 'free') {
        this.scene.setCameraMode(cam as CameraMode);
        this.updateCameraControls();
      }
    });
  }

  private updateCameraControls(): void {
    const el = document.getElementById('camera-controls');
    if (!el || !this.scene) return;
    el.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      if (btn.dataset.cam === 'reset') return;
      btn.classList.toggle('active', btn.dataset.cam === this.scene.cameraMode);
    });
  }

  private buildLeaderboard(): void {
    const el = document.getElementById('selection-board');
    if (!el) return;
    el.innerHTML = '';
    el.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-board-org]');
      const id = row?.dataset.boardOrg;
      if (id) this.selectOrganismAndFollow(id);
    });
  }

  /** Select an organism and immediately attach the close overhead follow camera. */
  private selectOrganismAndFollow(id: string): void {
    this.pendingFollowId = id;
    this.lastLostHandled = null;
    this.setView('world');
    void this.sendCommand({ type: 'select', organismId: id, appleId: null });
  }

  private lastBoardSig = '';

  private updateLeaderboard(s: Snapshot): void {
    const el = document.getElementById('selection-board');
    if (!el) return;
    const sorted = s.organisms.slice().sort((a, b) => b.summary.fitness - a.summary.fitness || (a.id < b.id ? -1 : 1));
    const top = sorted.slice(0, 3);
    const topIds = new Set(top.map((o) => o.id));
    const worst = sorted
      .slice()
      .reverse()
      .filter((o) => !topIds.has(o.id))
      .slice(0, 3);
    const sig =
      sorted.length +
      '|' +
      (s.selectedOrganismId ?? '') +
      '|' +
      top.concat(worst).map((o) => `${o.id}:${o.summary.fitness.toFixed(1)}:${Math.round(o.summary.distanceTraveled)}:${o.summary.foodConsumed}:${o.summary.maxAltitude.toFixed(1)}`).join(',');
    if (sig === this.lastBoardSig) return;
    this.lastBoardSig = sig;
    const spCode = (id: number) => {
      const sp = s.species.find((x) => x.id === id);
      return `SP-${String(sp?.id ?? id).padStart(2, '0')}`;
    };
    const row = (o: OrganismSnapshot | undefined, rank: number, tone: 'best' | 'worst') => {
      if (!o) {
        return `<div class="board-row is-empty"><span class="board-rank">${rank}</span><span class="board-main"><b>—</b><small>no organism</small></span><span class="board-val">—</span></div>`;
      }
      return `<button type="button" class="board-row ${tone} ${o.id === s.selectedOrganismId ? 'selected' : ''}" data-board-org="${escapeXml(o.id)}" title="Click to select ${escapeXml(o.name)} and attach the follow camera (${escapeXml(o.id)}) · peak ${o.summary.maxAltitude.toFixed(2)} m">
        <span class="board-rank">${rank}</span>
        <span class="board-main"><b>${escapeXml(o.name)}</b><small>${spCode(o.speciesId)} · ${o.summary.distanceTraveled.toFixed(0)} m moved · ${o.summary.foodConsumed} food</small></span>
        <span class="board-val">${o.summary.fitness.toFixed(1)}</span>
      </button>`;
    };
    el.innerHTML = `
      <div class="board-head"><span>Selection watch</span><small>live fitness</small></div>
      <div class="board-group">
        <div class="board-label best"><i></i>Top 3 · leaders</div>
        <div class="board-rows">${[0, 1, 2].map((i) => row(top[i], i + 1, 'best')).join('')}</div>
      </div>
      <div class="board-group">
        <div class="board-label worst"><i></i>Bottom 3 · struggling</div>
        <div class="board-rows">${[0, 1, 2].map((i) => row(worst[i], 4 + i, 'worst')).join('')}</div>
      </div>`;
  }

  private buildHudSkeletons(): void {
    const stats = document.getElementById('hud-stats');
    if (stats) {
      stats.innerHTML = `
        <div class="hud-chip"><span>Generation</span><b data-h="gen">—</b></div>
        <div class="hud-chip"><span>Living</span><b data-h="alive">—</b></div>
        <div class="hud-chip"><span>Species</span><b data-h="species">—</b></div>
        <div class="hud-chip"><span>Best altitude</span><b data-h="alt">—</b></div>
        <div class="hud-chip"><span>Food reaches</span><b data-h="food">—</b></div>
        <div class="hud-chip accent"><span>Throughput</span><b data-h="speed">—</b></div>`;
    }
    this.placementHint.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-placement-cancel]')) this.cancelPlacement();
    });
  }

  private buildLadder(): void {
    this.ladderEl.innerHTML = `<div class="ladder-head"><span class="ladder-title">Altitude <small>AGL</small></span><span class="ladder-value" data-ladder-value>—</span></div><div class="ladder-track"></div>`;
    const track = this.ladderEl.querySelector('.ladder-track') as HTMLElement;
    this.ladderTicks = [];
    const majors = new Set([0, 4, 6, 8]);
    for (let t = 0; t <= TIER_MAX; t++) {
      const h = TIER_HEIGHTS[t];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ladder-tick ${majors.has(t) ? 'major' : 'minor'}`;
      btn.dataset.tier = String(t);
      btn.style.left = `${(ladderFraction(h) * 100).toFixed(2)}%`;
      btn.innerHTML = `<span class="ladder-dot"></span>${majors.has(t) ? `<span class="ladder-lab">${h} m</span>` : ''}`;
      btn.addEventListener('click', () => {
        if (!this.snap) return;
        const apple = this.snap.apples.find((a) => a.tier === t && a.available) ?? this.snap.apples.find((a) => a.tier === t);
        if (apple) this.selectApple(apple.id);
        else this.toast('info', 'No apple in this tier', `Tier ${h} m is not active. Activate it in the Food panel.`);
      });
      track.appendChild(btn);
      this.ladderTicks.push({ tier: t, el: btn });
    }
    const marker = document.createElement('div');
    marker.className = 'ladder-marker';
    marker.innerHTML = `<span class="marker-dot"></span>`;
    track.appendChild(marker);
    this.ladderMarker = marker;
  }

  private closeDrawers(): void {
    this.root.classList.remove('drawer-left-open', 'drawer-right-open');
    this.updateDrawerButtons();
  }

  private toggleDrawer(side: 'left' | 'right'): void {
    const cls = side === 'left' ? 'drawer-left-open' : 'drawer-right-open';
    const other = side === 'left' ? 'drawer-right-open' : 'drawer-left-open';
    const willOpen = !this.root.classList.contains(cls);
    this.root.classList.remove(other);
    this.root.classList.toggle(cls, willOpen);
    this.updateDrawerButtons();
  }

  private updateDrawerButtons(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-drawer]').forEach((b) => {
      const side = b.dataset.drawer;
      b.classList.toggle('active', this.root.classList.contains(side === 'left' ? 'drawer-left-open' : 'drawer-right-open'));
    });
  }

  // ---------------------------------------------------------------------------
  // Callback wiring
  // ---------------------------------------------------------------------------

  private leftCallbacks(): LeftCallbacks {
    return {
      onMode: (mode) => this.handleModeChange(mode),
      onLiveConfig: (patch) => this.queueLiveConfig(patch),
      onApplyPopulation: (patch) => this.handleApplyPopulation(patch),
      onCommand: (cmd) => {
        this.closeDrawers();
        void this.sendCommand(cmd);
      },
      onSelectApple: (id) => {
        this.closeDrawers();
        this.selectApple(id);
      },
      onPlaceApple: (height) => {
        this.closeDrawers();
        this.startPlacement({ kind: 'add', height });
      },
      onRelocateApple: (id) => {
        this.closeDrawers();
        this.startPlacement({ kind: 'relocate', appleId: id });
      },
      onDisplayToggle: (key, value) => this.setUiSetting(key, value, true),
      onFile: (action) => {
        this.closeDrawers();
        void this.handleFileAction(action);
      },
      onSelectOrganism: (id) => {
        this.closeDrawers();
        this.selectOrganismAndFollow(id);
      },
      onFlightTarget: (height) => {
        this.closeDrawers();
        this.handleFlightTarget(height);
      },
      onWatchReplay: () => this.startReplay(),
    };
  }

  private inspectorCallbacks(): InspectorCallbacks {
    return {
      onClose: () => this.deselectAll(),
      onFollow: (id) => {
        this.closeDrawers();
        this.setView('world');
        this.scene.focusOnOrganism(id, true);
        this.updateCameraControls();
      },
      onFocus: (id) => {
        this.closeDrawers();
        this.setView('world');
        this.scene.focusOnOrganism(id, false);
        this.updateCameraControls();
      },
      onRelocateApple: (id) => {
        this.closeDrawers();
        this.setView('world');
        this.startPlacement({ kind: 'relocate', appleId: id });
      },
      onRemoveApple: (id) => void this.sendCommand({ type: 'removeApple', id }),
      onUpdateApple: (id, patch) => {
        if (Number.isFinite(patch.heightAGL)) {
          void this.sendCommand({ type: 'updateApple', id, patch });
        }
      },
      onSelectBest: () => this.selectSuccessor(false),
    };
  }

  private timelineCallbacks(): TimelineCallbacks {
    return {
      onToggleRun: () => this.setRunning(!this.running),
      onStep: () => this.stepForward(),
      onReset: () => this.confirmReset(),
      onSpeed: (speed) => this.setSpeed(speed),
      onCollapse: (collapsed) => {
        this.lastFrame = performance.now();
        void collapsed;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Simulation client handling
  // ---------------------------------------------------------------------------

  private handleSnapshot(s: Snapshot): void {
    this.snap = s;
    this.lastSnapshotWall = performance.now();
    this.currentConfig = s.config;
    this.seed = s.seed;
    if (s.selectedDetails && s.selectedOrganismId) {
      const sel = s.organisms.find((o) => o.id === s.selectedOrganismId);
      if (sel) this.lastSelectedSpecies = sel.speciesId;
      this.lastLostHandled = null;
      this.needAutoSelect = false;
    }
    if (s.selectedAppleId) {
      this.lastLostHandled = null;
      this.needAutoSelect = false;
    }
    if (s.lostSelectedOrganismId) {
      if (this.lastLostHandled !== s.lostSelectedOrganismId) {
        this.lastLostHandled = s.lostSelectedOrganismId;
        this.selectSuccessor(true);
      }
    }
    if (this.pendingFollowId) {
      if (s.organisms.some((o) => o.id === this.pendingFollowId)) {
        if (s.selectedOrganismId === this.pendingFollowId) {
          const id = this.pendingFollowId;
          this.pendingFollowId = null;
          this.scene.focusOnOrganism(id, true);
          this.updateCameraControls();
        }
      } else {
        this.pendingFollowId = null;
      }
    }
    if (this.needAutoSelect && !s.selectedOrganismId && !s.selectedAppleId && s.organisms.length > 0) {
      this.needAutoSelect = false;
      this.selectSuccessor(false);
    }
    if (s.selectedOrganismId && s.selectedAppleId) {
      // Defensive: the engine keeps them mutually exclusive.
    }
    this.worldLoading.classList.add('hidden');
    this.timeline.update(s);
    this.left.update(s);
    this.inspector.onSnapshot(s);
    this.updateHud();
    this.updateTopbar();
    if (this.placement?.kind === 'relocate') {
      const id = this.placement.appleId;
      if (!s.apples.some((a) => a.id === id)) this.cancelPlacement();
    }
  }

  private handleTelemetry(t: { kind: string; roundTripMs: number; steps: number }): void {
    if (t.kind !== 'advance' || t.steps <= 0) return;
    const now = performance.now();
    this.recentSteps.push({ t: now, steps: t.steps });
    while (this.recentSteps.length > 0 && now - this.recentSteps[0].t > 1200) this.recentSteps.shift();
    const total = this.recentSteps.reduce((a, b) => a + b.steps, 0);
    const span = this.recentSteps.length > 1 ? Math.max(0.25, (now - this.recentSteps[0].t) / 1000) : 1;
    this.actualSpeed = total / span / 60;
    const el = document.querySelector<HTMLElement>('[data-h="speed"]');
    if (el) el.textContent = `${this.actualSpeed >= 10 ? this.actualSpeed.toFixed(0) : this.actualSpeed.toFixed(1)}×`;
  }

  private handleFatal(err: Error): void {
    if (this.fatalShown) return;
    this.fatalShown = true;
    this.running = false;
    this.clock.paused = true;
    this.timeline.setRunning(false);
    this.openModalHTML({
      eyebrow: 'Simulation error',
      title: 'The simulation worker stopped',
      body: `<p class="modal-p">${escapeXml(err.message || 'Unknown error')}</p><p class="modal-p muted">Your last autosave can be recovered from the Load dialog after reloading the page.</p>`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>Close</button><button type="button" class="btn btn-primary" onclick="location.reload()">Reload</button>`,
      size: 'sm',
    });
  }

  private selectSuccessor(preferSameSpecies: boolean): void {
    const s = this.snap;
    if (!s || s.organisms.length === 0) return;
    let pool = s.organisms;
    if (preferSameSpecies && this.lastSelectedSpecies !== null) {
      const same = pool.filter((o) => o.speciesId === this.lastSelectedSpecies);
      if (same.length > 0) pool = same;
    }
    let best = pool[0];
    for (const o of pool) {
      if (o.summary.fitness > best.summary.fitness || (o.summary.fitness === best.summary.fitness && o.id < best.id)) best = o;
    }
    void this.sendCommand({ type: 'select', organismId: best.id, appleId: null });
  }

  private selectApple(id: string): void {
    void this.sendCommand({ type: 'select', organismId: null, appleId: id });
  }

  private deselectAll(): void {
    this.needAutoSelect = false;
    this.lastLostHandled = null;
    void this.sendCommand({ type: 'select', organismId: null, appleId: null });
  }

  // ---------------------------------------------------------------------------
  // Altitude-champion replay playback
  // ---------------------------------------------------------------------------

  private bindReplayHud(): void {
    this.replayHud.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-replay-action]');
      if (!btn || !this.replay) return;
      const act = btn.dataset.replayAction;
      e.stopPropagation();
      if (act === 'exit') {
        this.stopReplay(true, false);
      } else if (act === 'restart') {
        this.replay.time = this.replay.startT;
        this.replay.playing = true;
      } else if (act === 'toggle') {
        if (this.replay.playing) {
          this.replay.playing = false;
        } else {
          if (this.replay.time >= this.replay.endT - 0.005) this.replay.time = this.replay.startT;
          this.replay.playing = true;
        }
      }
    });
    this.replayHud.addEventListener('input', (e) => {
      const input = (e.target as HTMLElement).closest<HTMLInputElement>('[data-replay="scrub"]');
      if (!input || !this.replay) return;
      const u = Math.min(1, Math.max(0, Number(input.value) / 1000));
      this.replay.time = this.replay.startT + u * (this.replay.endT - this.replay.startT);
      this.replay.playing = false;
      const view = this.scene.updateReplay(this.replay.time);
      this.updateReplayHud(view, true);
    });
  }

  /** Open the 3D replay for the saved altitude champion (lead-up, record, tail). */
  private startReplay(): void {
    const champ = this.snap?.altitudeChampion;
    if (!champ || !champ.replay || champ.replay.length < 2) {
      this.toast('info', 'No replay available yet', 'An organism must first set an altitude record. Its lead-up and flight are then recorded automatically.');
      return;
    }
    const frames = champ.replay;
    const startT = frames[0].t;
    const endT = frames[frames.length - 1].t;
    if (endT - startT < 0.08) {
      this.toast('info', 'Replay too short', 'The record was set before enough trajectory had been recorded.');
      return;
    }
    const wasRunning = this.replay ? this.replay.wasRunning : this.running;
    if (this.replay) {
      this.scene.exitReplay();
      this.replay = null;
    } else if (this.running) {
      this.setRunning(false);
    }
    this.closeModal();
    this.closeDrawers();
    this.cancelPlacement();
    if (this.currentView !== 'world') this.setView('world');
    this.pendingFollowId = null;
    this.replay = { champion: champ, startT, endT, time: startT, playing: true, wasRunning, speed: 1 };
    this.root.classList.add('replay-active');
    this.replayHud.hidden = false;
    this.replayHud.innerHTML = `
      <div class="replay-head">
        <span class="replay-badge"><i></i> Altitude replay</span>
        <b class="replay-name">${escapeXml(champ.name)}</b>
        <span class="replay-peak">record <strong>${champ.maxAltitudeAGL.toFixed(2)} m</strong></span>
        <button type="button" class="replay-exit" data-replay-action="exit" title="Exit replay (Esc)">${icon('x', 12)} Close</button>
      </div>
      <div class="replay-controls">
        <button type="button" class="icon-btn replay-btn" data-replay-action="restart" title="Restart replay">${icon('reset', 14)}</button>
        <button type="button" class="replay-play" data-replay-action="toggle" title="Play / pause replay">${icon('pause', 15)}</button>
        <input type="range" class="replay-scrub" data-replay="scrub" min="0" max="1000" step="1" value="0" aria-label="Replay position (record happens at the midpoint)" />
        <span class="replay-time mono" data-replay="time">0.0 s</span>
      </div>
      <div class="replay-meta">
        <span data-replay="alt">—</span><span data-replay="mode">—</span><span data-replay="energy">—</span><span data-replay="growth">—</span>
        <span class="replay-hint">record at t = 0 · the camera is attached; drag or scroll to orbit freely</span>
      </div>`;
    this.scene.setReplaySeed(this.snap?.seed ?? this.seed);
    this.scene.enterReplay(champ);
    const view = this.scene.updateReplay(startT);
    this.updateReplayHud(view, true);
  }

  private stopReplay(resumeIfWasRunning = true, forceResume = false): void {
    const r = this.replay;
    if (!r) return;
    this.replay = null;
    this.scene.exitReplay();
    this.root.classList.remove('replay-active');
    this.replayHud.hidden = true;
    this.replayHud.innerHTML = '';
    this.updateCameraControls();
    const shouldResume = forceResume || (resumeIfWasRunning && r.wasRunning);
    if (shouldResume) this.setRunning(true);
    else this.updateHud();
  }

  private tickReplay(dt: number): void {
    const r = this.replay;
    if (!r) return;
    if (r.playing) {
      r.time += dt * r.speed;
      if (r.time >= r.endT) {
        r.time = r.endT;
        r.playing = false;
      }
    }
    const view = this.scene.updateReplay(r.time);
    this.updateReplayHud(view, false);
  }

  private updateReplayHud(view: { t: number; altitudeAGL: number; energy: number; growth: number; activity: string; onGround: boolean } | null, force: boolean): void {
    const r = this.replay;
    if (!r || this.replayHud.hidden) return;
    const hud = this.replayHud;
    const set = (key: string, value: string) => {
      const el = hud.querySelector<HTMLElement>(`[data-replay="${key}"]`);
      if (el && el.textContent !== value) el.textContent = value;
    };
    const span = Math.max(0.001, r.endT - r.startT);
    const u = Math.min(1, Math.max(0, (r.time - r.startT) / span));
    const scrub = hud.querySelector<HTMLInputElement>('[data-replay="scrub"]');
    if (scrub && (force || document.activeElement !== scrub)) scrub.value = String(Math.round(u * 1000));
    const tTxt = r.time > 0.005 ? `+${r.time.toFixed(2)} s` : r.time < -0.005 ? `−${Math.abs(r.time).toFixed(2)} s` : 'record ±0.00 s';
    set('time', tTxt);
    const toggle = hud.querySelector<HTMLElement>('[data-replay-action="toggle"]');
    if (toggle) {
      const state = r.playing ? 'playing' : 'paused';
      if (toggle.dataset.state !== state) {
        toggle.dataset.state = state;
        toggle.innerHTML = r.playing ? icon('pause', 15) : icon('play', 15);
        toggle.classList.toggle('paused', !r.playing);
      }
    }
    if (view) {
      const modes: Record<string, string> = {
        grounded: 'Grounded',
        ballistic: 'Ballistic hop / fall',
        gliding: 'Gliding',
        powered: 'Powered flapping',
        falling: 'Falling',
      };
      set('alt', `${view.altitudeAGL.toFixed(2)} m AGL`);
      set('mode', modes[view.activity] ?? view.activity);
      set('energy', `${view.energy.toFixed(1)} energy`);
      set('growth', `${(view.growth * 100).toFixed(0)}% grown`);
    }
  }

  private async sendCommand(cmd: EngineCommand): Promise<void> {
    try {
      await this.client.command(cmd);
    } catch (err) {
      this.toast('error', 'Action failed', err instanceof Error ? err.message : String(err));
    }
  }

  private queueLiveConfig(patch: Partial<SimConfig>): void {
    this.pendingConfig = { ...this.pendingConfig, ...patch };
    if (this.configDebounce !== null) window.clearTimeout(this.configDebounce);
    this.configDebounce = window.setTimeout(() => {
      this.configDebounce = null;
      const toSend = this.pendingConfig;
      this.pendingConfig = {};
      void this.flushConfig(toSend);
    }, 90);
  }

  private async flushConfig(patch: Partial<SimConfig>): Promise<void> {
    try {
      await this.client.command({ type: 'updateConfig', patch });
    } catch (err) {
      this.toast('error', 'Setting not applied', err instanceof Error ? err.message : String(err));
      return;
    }
    if (this.configDebounce === null && !this.isEditingInput()) {
      if (this.configSyncTimer !== null) window.clearTimeout(this.configSyncTimer);
      this.configSyncTimer = window.setTimeout(() => {
        this.configSyncTimer = null;
        if (this.snap && !this.isEditingInput()) {
          this.currentConfig = this.snap.config;
          this.left.syncConfig(this.snap.config);
          this.updateHud();
        }
      }, 160);
    }
  }

  private isEditingInput(): boolean {
    const a = document.activeElement as HTMLElement | null;
    if (!a) return false;
    return a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT';
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  private loop = (now: number): void => {
    if (this.destroyed) return;
    const rawDt = (now - this.lastFrame) / 1000;
    const dt = Math.min(0.1, Math.max(0, Number.isFinite(rawDt) ? rawDt : 0.016));
    this.lastFrame = now;
    const wall = now / 1000;

    if (this.snap) {
      if (this.running) {
        // Keep accumulating simulated time while the worker is busy; the next
        // batch picks it up so low render frame rates never slow evolution down.
        const steps = this.clock.tick(Number.isFinite(rawDt) ? rawDt : 0);
        this.pendingSteps = Math.min(3000, this.pendingSteps + steps);
        if (!this.pendingAdvance && this.pendingSteps > 0) {
          const batch = Math.min(this.pendingSteps, 2000);
          this.pendingSteps -= batch;
          const wantSnapshot = now - this.lastSnapshotWall >= 45;
          this.requestAdvance(batch, wantSnapshot);
        }
      }
      if (this.currentView === 'world') {
        if (this.replay) this.tickReplay(dt);
        this.scene.render(this.snap, dt, wall);
      } else if (this.currentView === 'neural') {
        if (now - this.lastNeuralUpdate >= 70) {
          this.lastNeuralUpdate = now;
          this.neural.setData(this.snap.selectedDetails);
        }
      } else if (this.currentView === 'genome') {
        if (now - this.lastGenomeUpdate >= 220) {
          this.lastGenomeUpdate = now;
          this.genome.update(this.snap.selectedDetails, this.speciesNameOf(this.snap, this.snap.selectedDetails?.speciesAtBirth ?? null));
        }
      } else if (this.currentView === 'stats') {
        if (now - this.lastStatsUpdate >= 420) {
          this.lastStatsUpdate = now;
          this.stats.update(this.snap);
        }
      }
      // Periodic autosave (real time while running).
      if (this.running) {
        this.autosaveElapsed += dt;
        if (this.autosaveElapsed >= this.nextAutosave) {
          this.autosaveElapsed = 0;
          this.nextAutosave = AUTOSAVE_INTERVAL;
          void this.autosave();
        }
      }
    }
    this.inspector.tick(dt);
    requestAnimationFrame(this.loop);
  };

  private requestAdvance(steps: number, withSnapshot: boolean): void {
    if (this.pendingAdvance) return;
    this.pendingAdvance = true;
    this.client
      .advance(steps, withSnapshot)
      .then(() => {
        this.pendingAdvance = false;
        if (!this.running && this.pendingSteps > 0 && this.snap) {
          const batch = Math.min(this.pendingSteps, 2000);
          this.pendingSteps -= batch;
          this.requestAdvance(batch, true);
        }
      })
      .catch((err) => {
        this.pendingAdvance = false;
        this.handleFatal(err instanceof Error ? err : new Error(String(err)));
      });
  }

  private setRunning(running: boolean): void {
    // Pressing Play (or Space) during a replay exits replay and resumes the live experiment.
    if (running && this.replay) {
      this.stopReplay(false, true);
      return;
    }
    this.running = running;
    this.clock.paused = !running;
    this.clock.resetAccumulator();
    this.pendingSteps = 0;
    this.timeline.setRunning(running);
    this.updateHud();
  }

  private setSpeed(speed: number): void {
    this.speed = speed;
    this.clock.speed = speed;
    this.clock.resetAccumulator();
    this.timeline.setSpeed(speed);
    this.saveSettings();
  }

  private stepForward(): void {
    if (this.replay) return;
    this.clock.resetAccumulator();
    this.pendingSteps += STEP_TICKS;
    if (!this.pendingAdvance) {
      const batch = Math.min(this.pendingSteps, 2000);
      this.pendingSteps -= batch;
      this.requestAdvance(batch, true);
    }
  }

  // ---------------------------------------------------------------------------
  // Views & HUD
  // ---------------------------------------------------------------------------

  private setView(view: ViewName): void {
    if (view !== 'world' && this.replay) this.stopReplay(true, false);
    this.currentView = view;
    document.querySelectorAll<HTMLButtonElement>('#view-tabs [data-view]').forEach((b) => {
      const active = b.dataset.view === view;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll<HTMLElement>('[data-view-pane]').forEach((p) => {
      p.classList.toggle('active', p.dataset.viewPane === view);
    });
    if (view === 'world') {
      this.lastFrame = performance.now();
    } else {
      this.flushActiveView(view, true);
    }
  }

  private flushActiveView(view: ViewName, force = false): void {
    if (!this.snap) return;
    const now = performance.now();
    if (view === 'neural' && (force || now - this.lastNeuralUpdate >= 70)) {
      this.lastNeuralUpdate = now;
      this.neural.setData(this.snap.selectedDetails);
    } else if (view === 'genome' && (force || now - this.lastGenomeUpdate >= 220)) {
      this.lastGenomeUpdate = now;
      this.genome.update(this.snap.selectedDetails, this.speciesNameOf(this.snap, this.snap.selectedDetails?.speciesAtBirth ?? null));
    } else if (view === 'stats' && (force || now - this.lastStatsUpdate >= 420)) {
      this.lastStatsUpdate = now;
      this.stats.update(this.snap);
    }
  }

  private speciesNameOf(snap: Snapshot, id: number | null): string | null {
    if (id === null) return null;
    const sp = snap.species.find((s) => s.id === id);
    return sp ? sp.name : null;
  }

  private updateTopbar(): void {
    const nameEl = document.getElementById('exp-name');
    const metaEl = document.getElementById('exp-meta');
    if (nameEl && nameEl.textContent !== this.experimentName) nameEl.textContent = this.experimentName;
    if (metaEl && this.snap) {
      const s = this.snap.summary;
      const text = `Seed ${seedToHex(this.seed)} · G${s.generation} · ${s.alive} living · ${MODE_LABEL[this.currentConfig.mode]}`;
      if (metaEl.textContent !== text) metaEl.textContent = text;
    }
  }

  private updateHud(): void {
    const s = this.snap;
    if (!s) return;
    const sum = s.summary;
    const cfg = s.config;
    const info = document.getElementById('world-hud-info');
    if (info) {
      const f = s.tiers[sum.frontierTier];
      const next = s.tiers[sum.frontierTier + 1];
      const isAdaptive = cfg.adaptiveChallenge;
      let challenge: string;
      if (isAdaptive) {
        const req = cfg.unlockGenerations;
        const progress = f ? f.successGens : 0;
        const pips = Array.from({ length: Math.min(6, req) }, (_, i) => `<i class="${i < progress ? 'on' : ''}"></i>`).join('');
        const lead = cfg.mode === 'flight' ? `Target ${cfg.flightTargetHeight} m` : `Frontier ${f ? f.height : '—'} m`;
        const nextText = next && sum.frontierTier < sum.targetTier ? `Next ${next.height} m unlocked after ${req} generations feeding at ${f ? f.height : '—'} m (${progress}/${req})` : 'Every tier is unlocked — the ladder is complete';
        challenge = `<div class="hud-challenge">
          <div class="hud-ch-top"><span>${icon(cfg.mode === 'flight' ? 'flag' : 'target', 13)} ${lead}</span><div class="hud-pips">${pips}</div></div>
          <div class="hud-ch-next">${nextText}</div>
        </div>`;
      } else {
        challenge = `<div class="hud-challenge free">
          <div class="hud-ch-top"><span>${icon('sliders', 13)} Fixed tiers · adaptive off</span></div>
          <div class="hud-ch-next">All food tiers are under manual experimenter control.</div>
        </div>`;
      }
      info.innerHTML = `
        <div class="hud-eyebrow">${MODE_LABEL[cfg.mode]} <span class="hud-mode-dot"></span> ${this.running ? 'live' : 'paused'}</div>
        <div class="hud-title">${escapeXml(this.experimentName)}</div>
        ${challenge}`;
    }
    this.updateLeaderboard(s);
    const setH = (key: string, val: string) => {
      const el = document.querySelector<HTMLElement>(`[data-h="${key}"]`);
      if (el && el.textContent !== val) el.textContent = val;
    };
    setH('gen', `G${String(s.generation).padStart(3, '0')}`);
    setH('alive', `${sum.alive} / ${sum.population}`);
    setH('species', `${sum.speciesActive} / ${sum.speciesTotal}`);
    setH('alt', `${sum.bestAltitudeAllTime.toFixed(2)} m`);
    setH('food', `${sum.foodReachesTotal}`);
    setH('speed', `${this.actualSpeed >= 10 ? this.actualSpeed.toFixed(0) : this.actualSpeed.toFixed(1)}×`);

    // Compact altimeter state.
    if (this.ladderMarker) {
      const selectedOrg = s.selectedOrganismId ? s.organisms.find((o) => o.id === s.selectedOrganismId) : null;
      const alt = selectedOrg ? selectedOrg.altitude : sum.bestAltitudeAllTime;
      const pct = ladderFraction(alt) * 100;
      this.ladderMarker.style.left = `${pct.toFixed(2)}%`;
      this.ladderMarker.dataset.source = selectedOrg ? 'selected' : 'best';
      this.ladderMarker.classList.toggle('visible', alt > 0.005 || !!selectedOrg);
      const val = this.ladderEl.querySelector<HTMLElement>('[data-ladder-value]');
      if (val) {
        val.textContent = `${selectedOrg ? 'specimen' : 'best'} · ${alt < 10 ? alt.toFixed(2) : alt.toFixed(1)} m`;
        val.dataset.source = selectedOrg ? 'selected' : 'best';
      }
    }
    for (const tick of this.ladderTicks) {
      const t = s.tiers[tick.tier];
      tick.el.classList.toggle('active', !!t?.active);
      tick.el.classList.toggle('locked', !!t?.locked);
      tick.el.classList.toggle('frontier', !!t?.isFrontier && cfg.adaptiveChallenge && !t?.locked);
      tick.el.title = t
        ? `${t.height} m · ${t.locked ? 'locked' : t.active ? `${t.apples} apple${t.apples === 1 ? '' : 's'}` : 'inactive'}`
        : '';
    }
  }

  // ---------------------------------------------------------------------------
  // Placement & world pointer input
  // ---------------------------------------------------------------------------

  private attachWorldInput(): void {
    const canvas = this.scene.canvas;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 0) this.pointerDown = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !this.pointerDown) return;
      const d = Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y);
      this.pointerDown = null;
      if (d > 5) return;
      this.handleWorldClick(e.clientX, e.clientY);
    });
  }

  private handleWorldClick(clientX: number, clientY: number): void {
    if (!this.snap || this.replay) return;
    if (this.placement) {
      const p = this.scene.pickGround(clientX, clientY);
      if (!p) {
        this.toast('info', 'No terrain under cursor', 'Click a point on the grassy ground.');
        return;
      }
      const r = Math.hypot(p.x, p.z);
      if (r > 29) {
        this.toast('info', 'Outside the food arena', 'Place food inside the 29 m central arena.');
        return;
      }
      if (this.placement.kind === 'add') {
        const h = this.placement.height;
        const mode = this.placement;
        this.cancelPlacement();
        void this.sendCommand({ type: 'addApple', x: p.x, z: p.z, heightAGL: h });
        this.toast('success', 'Apple placed', `${h.toFixed(1)} m above ${p.x.toFixed(1)}, ${p.z.toFixed(1)} m.${mode.kind === 'add' ? '' : ''}`);
      } else {
        const id = this.placement.appleId;
        this.cancelPlacement();
        void this.sendCommand({ type: 'updateApple', id, patch: { x: p.x, z: p.z } });
        this.toast('success', 'Apple relocated', `Moved to ${p.x.toFixed(1)}, ${p.z.toFixed(1)} m.`);
      }
      return;
    }
    const hit = this.scene.pick(clientX, clientY);
    if (hit.kind === 'apple' && hit.id) {
      this.selectApple(hit.id);
    } else if (hit.kind === 'organism' && hit.id) {
      void this.sendCommand({ type: 'select', organismId: hit.id, appleId: null });
    } else if (hit.kind === 'ground' || hit.kind === 'none') {
      this.deselectAll();
    }
  }

  private startPlacement(mode: NonNullable<PlacementMode>): void {
    this.placement = mode;
    this.setView('world');
    this.scene.canvas.classList.add('placing');
    this.placementHint.hidden = false;
    this.placementHint.innerHTML =
      mode.kind === 'add'
        ? `<span class="ph-dot"></span><span>Place apple at <b>${mode.height.toFixed(1)} m AGL</b> — click a spot on the terrain inside the arena.</span><button type="button" class="ph-cancel" data-placement-cancel>Cancel <kbd>Esc</kbd></button>`
        : `<span class="ph-dot"></span><span>Relocate selected apple — click a new spot on the terrain.</span><button type="button" class="ph-cancel" data-placement-cancel>Cancel <kbd>Esc</kbd></button>`;
    if (mode.kind === 'add') {
      const input = document.querySelector<HTMLInputElement>('[data-food="new-height"]');
      if (input) input.value = mode.height.toFixed(1);
    }
  }

  private cancelPlacement(): void {
    this.placement = null;
    this.scene?.canvas.classList.remove('placing');
    this.placementHint.hidden = true;
    this.placementHint.innerHTML = '';
  }

  // ---------------------------------------------------------------------------
  // UI settings
  // ---------------------------------------------------------------------------

  private setUiSetting(key: keyof UISettings, value: boolean, syncPanel = true): void {
    this.uiSettings = { ...this.uiSettings, [key]: value };
    this.saveSettings();
    if (key === 'grid') this.scene.setGrid(value);
    else if (key === 'labels') this.scene.setShowLabels(value);
    else if (key === 'debug') this.scene.setDebug(value);
    else if (key === 'lowPerf') {
      this.scene.setLowPerformance(value);
      const modal = this.modalRoot.querySelector<HTMLInputElement>('[data-setting="lowPerf"]');
      if (modal) modal.checked = value;
    }
    if (syncPanel) this.left.setUiSettings(this.uiSettings);
  }

  // ---------------------------------------------------------------------------
  // Experiment lifecycle
  // ---------------------------------------------------------------------------

  private handleModeChange(mode: SimMode): void {
    if (mode === this.currentConfig.mode) return;
    this.openConfirm({
      eyebrow: 'Simulation mode',
      title: `Switch to ${MODE_LABEL[mode]}?`,
      message: `${MODE_BLURB[mode]}<br/><br/>This applies the mode's <b>environment preset</b> and restarts at generation 1 with the <b>same seed</b> and world. Evolution itself is never scripted.`,
      confirmLabel: `Switch & restart`,
      onConfirm: async () => {
        const next = presetForMode(mode, this.currentConfig);
        await this.resetExperiment({ seed: this.seed, config: next, keepName: true });
        this.toast('success', MODE_LABEL[mode], 'Preset applied. A fresh founder population is running.');
      },
    });
  }

  private handleApplyPopulation(patch: Partial<SimConfig>): void {
    const size = Math.min(200, Math.max(10, Math.round(patch.populationSize ?? this.currentConfig.populationSize)));
    const demes = Math.min(20, Math.min(size, Math.max(1, Math.round(patch.populationCount ?? this.currentConfig.populationCount))));
    this.openConfirm({
      eyebrow: 'Population structure',
      title: 'Restart with this population?',
      message: `Generation 1 will restart with <b>${size} founders</b> across <b>${demes} deme${demes === 1 ? '' : 's'}</b>, each deme founded by its own clonal lineage. The seed, world, food and evolution settings are kept.`,
      confirmLabel: 'Apply & restart',
      onConfirm: async () => {
        await this.resetExperiment({ seed: this.seed, config: { ...this.currentConfig, populationSize: size, populationCount: demes, mode: this.currentConfig.mode }, keepName: true });
        this.toast('success', 'Population restarted', `${size} founders across ${demes} demes.`);
      },
    });
  }

  private handleFlightTarget(height: number): void {
    if (!(TARGET_HEIGHT_OPTIONS as readonly number[]).includes(height) || height === this.currentConfig.flightTargetHeight) return;
    this.openConfirm({
      eyebrow: 'Flight challenge',
      title: `Set target to ${height} metres?`,
      message: `The flight challenge restarts at generation 1 with the same seed. Tiers are still unlocked only through measured feeding success, up to the <b>${height} m</b> target.`,
      confirmLabel: 'Set target & restart',
      onConfirm: async () => {
        await this.resetExperiment({ seed: this.seed, config: { ...this.currentConfig, flightTargetHeight: height, initialFrontierTier: Math.min(this.currentConfig.initialFrontierTier, 1) }, keepName: true });
        this.toast('success', 'Flight target set', `Ultimate target: ${height} m AGL.`);
      },
    });
  }

  private confirmReset(): void {
    this.openConfirm({
      eyebrow: 'Reset experiment',
      title: 'Return to generation 1?',
      message: `The same seed, world and settings will be reused. All current organisms, species history and events will be replaced by a fresh founder population.${this.currentSaveId ? ' Your last explicit save is kept.' : ''}`,
      confirmLabel: 'Reset experiment',
      danger: true,
      onConfirm: async () => {
        await this.resetExperiment({ seed: this.seed, config: this.currentConfig, keepName: true });
        this.toast('success', 'Experiment reset', `Seed ${seedToHex(this.seed)} · generation 1.`);
      },
    });
  }

  private async resetExperiment(opts: { seed: number; config: Partial<SimConfig>; keepName?: boolean; name?: string }): Promise<void> {
    const seed = (opts.seed >>> 0) || 1;
    if (this.replay) this.stopReplay(true, false);
    const cfg = sanitizeConfig({ ...this.currentConfig, ...opts.config });
    this.needAutoSelect = true;
    this.lastLostHandled = null;
    this.lastSelectedSpecies = null;
    this.pendingFollowId = null;
    this.cancelPlacement();
    this.pendingSteps = 0;
    this.clock.resetAccumulator();
    this.autosaveElapsed = 0;
    this.nextAutosave = AUTOSAVE_FIRST;
    this.pendingConfig = {};
    if (this.configDebounce !== null) {
      window.clearTimeout(this.configDebounce);
      this.configDebounce = null;
    }
    try {
      await this.client.command({ type: 'reset', seed, config: cfg });
    } catch (err) {
      this.toast('error', 'Reset failed', err instanceof Error ? err.message : String(err));
      return;
    }
    this.seed = seed;
    this.currentConfig = this.snap?.config ?? cfg;
    if (opts.name !== undefined) {
      this.experimentName = opts.name;
      this.currentSaveId = null;
      this.currentCreatedAt = null;
    } else if (!opts.keepName) {
      this.currentSaveId = null;
      this.currentCreatedAt = null;
    }
    this.left.syncConfig(this.currentConfig);
    this.left.setUiSettings(this.uiSettings);
    this.updateTopbar();
    this.updateHud();
    this.autosaveElapsed = 0;
    this.nextAutosave = AUTOSAVE_FIRST;
    this.updateAutosaveStatus('armed');
  }

  private async newExperiment(): Promise<void> {
    const seed = randomSeed() || 1;
    const mode = this.currentConfig.mode;
    const nextConfig = presetForMode(mode, this.currentConfig);
    await this.resetExperiment({ seed, config: nextConfig, name: 'Fresh Meadow' });
    this.toast('success', 'New experiment seeded', `Seed ${seedToHex(seed)} · fresh meadow, fresh founders.`);
  }

  // ---------------------------------------------------------------------------
  // Save / load / autosave
  // ---------------------------------------------------------------------------

  private updateAutosaveStatus(state: 'armed' | 'saving' | 'saved' | 'error', at?: number): void {
    const el = document.getElementById('autosave-status');
    if (!el) return;
    el.dataset.state = state;
    const span = el.querySelector('span');
    if (!span) return;
    if (state === 'armed') span.textContent = 'autosave armed';
    else if (state === 'saving') span.textContent = 'autosaving…';
    else if (state === 'saved') span.textContent = `autosaved ${at ? new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : ''}`;
    else span.textContent = 'autosave failed';
  }

  private async autosave(): Promise<void> {
    if (this.autosaveBusy || !this.snap) return;
    this.autosaveBusy = true;
    this.updateAutosaveStatus('saving');
    try {
      const state = await this.client.serialize();
      const s = this.snap;
      const meta = await this.saves.save({
        id: AUTOSAVE_ID,
        name: `${this.experimentName} · autosave`,
        seed: s.seed,
        mode: s.config.mode,
        generation: s.generation,
        simTime: s.simTime,
        state,
        auto: true,
        existingCreatedAt: this.autosaveCreatedAt ?? undefined,
      });
      this.autosaveCreatedAt = meta.createdAt;
      this.updateAutosaveStatus('saved', meta.updatedAt);
      this.updateTopbar();
    } catch (err) {
      this.updateAutosaveStatus('error');
      console.warn('Autosave failed', err);
    } finally {
      this.autosaveBusy = false;
    }
  }

  private async showSaveLoadModal(mode: 'save' | 'load'): Promise<void> {
    let metas: ExperimentMeta[] = [];
    try {
      metas = await this.saves.list();
    } catch {
      metas = [];
    }
    const sorted = metas.slice().sort((a, b) => Number(!!b.auto) - Number(!!a.auto) || b.updatedAt - a.updatedAt);
    const rows = sorted.length
      ? sorted
          .map((m) => {
            const auto = !!m.auto;
            const title = auto ? m.name.replace(/ · autosave$/, ' <span class="auto-badge">autosave</span>') : escapeXml(m.name);
            return `<div class="save-row ${auto ? 'is-auto' : ''}">
              <div class="save-info">
                <div class="save-name">${title}</div>
                <div class="save-meta"><span class="mono">SEED ${seedToHex(m.seed)}</span><span>${MODE_LABEL[m.mode]}</span><span>G${m.generation}</span><span>${fmtClock(m.simTime)} sim</span><span>${fmtDate(m.updatedAt)}</span></div>
              </div>
              <div class="save-actions">
                <button type="button" class="btn btn-primary btn-xs" data-save-action="load" data-save-id="${escapeXml(m.id)}">${icon('upload', 12)} Load</button>
                <button type="button" class="btn btn-ghost btn-xs" data-save-action="dup" data-save-id="${escapeXml(m.id)}" title="Duplicate save">${icon('copy', 12)}</button>
                <button type="button" class="btn btn-ghost btn-xs" data-save-action="export" data-save-id="${escapeXml(m.id)}" title="Export as JSON">${icon('download', 12)}</button>
                <button type="button" class="btn btn-danger-ghost btn-xs" data-save-action="delete" data-save-id="${escapeXml(m.id)}" title="Delete save">${icon('trash', 12)}</button>
              </div>
            </div>`;
          })
          .join('')
      : `<div class="save-empty">${icon('folder', 20)}<div><b>No saved experiments yet</b><p>Save manually, or wait: an autosave is written every ${AUTOSAVE_INTERVAL} seconds while the simulation runs.</p></div></div>`;

    const body = `
      ${mode === 'save' ? `<div class="save-form">
        <label class="field-label" for="save-name-input">Experiment name</label>
        <div class="inline-row">
          <input type="text" id="save-name-input" class="input" maxlength="64" value="${escapeXml(this.experimentName)}" autofocus />
          <button type="button" class="btn btn-primary" data-save-primary="new">${icon('save', 14)} Save as new</button>
          ${this.currentSaveId ? `<button type="button" class="btn btn-ghost" data-save-primary="update">${icon('save', 14)} Update current</button>` : ''}
        </div>
        <p class="micro-note">Saves the complete world: genomes, live phenotypes, species record, food, environment, pending selection, RNG state and full history. Stored locally in IndexedDB.</p>
      </div>` : ''}
      <div class="save-list-head"><span>${mode === 'save' ? 'Saved experiments' : 'Load an experiment'}</span><span class="muted small">${sorted.length} saved</span></div>
      <div class="save-list">${rows}</div>`;

    const root = this.openModalHTML({
      eyebrow: 'Experiment library',
      title: mode === 'save' ? 'Save experiment' : 'Load experiment',
      body,
      footer: `<input type="file" accept="application/json,.json" data-save-import style="display:none" /><button type="button" class="btn btn-ghost btn-sm" data-save-import-btn>${icon('upload', 14)} Import JSON</button><span class="foot-spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-modal-close>Close</button>`,
      size: 'lg',
    });
    root.classList.add('modal-library');

    // Save actions.
    const savePrimary = async (kind: 'new' | 'update') => {
      if (!this.snap) return;
      const input = root.querySelector<HTMLInputElement>('#save-name-input');
      const name = (input?.value || this.experimentName).trim() || 'Untitled experiment';
      try {
        const state = await this.client.serialize();
        const meta = await this.saves.save({
          id: kind === 'update' && this.currentSaveId ? this.currentSaveId : undefined,
          name,
          seed: this.snap.seed,
          mode: this.snap.config.mode,
          generation: this.snap.generation,
          simTime: this.snap.simTime,
          state,
          existingCreatedAt: kind === 'update' ? this.currentCreatedAt ?? undefined : undefined,
        });
        this.experimentName = name;
        this.currentSaveId = meta.id;
        this.currentCreatedAt = meta.createdAt;
        this.updateTopbar();
        this.toast('success', kind === 'update' ? 'Save updated' : 'Experiment saved', `${name} · generation ${meta.generation}`);
        this.updateHud();
        await this.showSaveLoadModal(mode);
      } catch (err) {
        this.toast('error', 'Save failed', err instanceof Error ? err.message : String(err));
      }
    };
    root.querySelectorAll<HTMLElement>('[data-save-primary]').forEach((btn) => {
      btn.addEventListener('click', () => void savePrimary(btn.dataset.savePrimary as 'new' | 'update'));
    });

    // Per-row actions.
    root.querySelectorAll<HTMLElement>('[data-save-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.saveId!;
        const action = btn.dataset.saveAction;
        try {
          if (action === 'load') {
            await this.loadSavedExperiment(id);
            this.closeModal();
          } else if (action === 'dup') {
            const meta = await this.saves.duplicate(id);
            if (meta) this.toast('success', 'Save duplicated', meta.name);
            await this.showSaveLoadModal(mode);
          } else if (action === 'export') {
            const json = await this.saves.exportJson(id);
            if (json) {
              this.download(`evolution-lab-save-${safeFilename(id)}.json`, json, 'application/json');
              this.toast('success', 'Save exported', 'JSON file downloaded.');
            }
          } else if (action === 'delete') {
            await this.saves.remove(id);
            if (this.currentSaveId === id) {
              this.currentSaveId = null;
              this.currentCreatedAt = null;
            }
            this.toast('info', 'Save deleted', 'The saved experiment was removed.');
            await this.showSaveLoadModal(mode);
          }
        } catch (err) {
          this.toast('error', 'Save action failed', err instanceof Error ? err.message : String(err));
        }
      });
    });

    // Import.
    const importInput = root.querySelector<HTMLInputElement>('[data-save-import]');
    const importBtn = root.querySelector<HTMLElement>('[data-save-import-btn]');
    importBtn?.addEventListener('click', () => importInput?.click());
    importInput?.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      try {
        const raw = JSON.parse(await file.text()) as Partial<SavedExperiment>;
        if (!raw || !raw.state || !raw.meta) throw new Error('This file is not an Evolution Lab save.');
        const saved = await this.saves.save({
          name: raw.meta.name ? `${raw.meta.name} (imported)` : 'Imported experiment',
          seed: raw.meta.seed ?? 1,
          mode: raw.meta.mode ?? 'natural',
          generation: raw.meta.generation ?? 1,
          simTime: raw.meta.simTime ?? 0,
          state: raw.state,
        });
        await this.loadSavedExperiment(saved.id);
        this.closeModal();
        this.toast('success', 'Save imported', saved.name);
      } catch (err) {
        this.toast('error', 'Import failed', err instanceof Error ? err.message : String(err));
      }
    });
  }

  private async loadSavedExperiment(id: string): Promise<void> {
    const save = await this.saves.get(id);
    if (!save) throw new Error('Saved experiment not found.');
    if (this.replay) this.stopReplay(true, false);
    const meta = save.meta;
    this.needAutoSelect = true;
    this.lastLostHandled = null;
    this.lastSelectedSpecies = null;
    this.pendingFollowId = null;
    this.cancelPlacement();
    this.pendingConfig = {};
    if (this.configDebounce !== null) {
      window.clearTimeout(this.configDebounce);
      this.configDebounce = null;
    }
    this.pendingLoadName = meta.name.replace(/ · autosave$/, '');
    await this.client.loadState(save.state);
    this.seed = this.snap?.seed ?? meta.seed;
    this.currentConfig = this.snap?.config ?? this.currentConfig;
    this.experimentName = meta.auto ? meta.name.replace(/ · autosave$/, '') : meta.name;
    this.currentSaveId = meta.auto ? null : meta.id;
    this.currentCreatedAt = meta.auto ? null : meta.createdAt;
    this.left.syncConfig(this.currentConfig);
    this.left.setUiSettings(this.uiSettings);
    this.clock.resetAccumulator();
    this.autosaveElapsed = 0;
    this.nextAutosave = AUTOSAVE_FIRST;
    this.updateTopbar();
    this.updateHud();
    this.updateAutosaveStatus('armed');
    this.toast('success', 'Experiment loaded', `${this.experimentName} · generation ${this.snap?.generation ?? meta.generation}`);
  }

  // ---------------------------------------------------------------------------
  // Files
  // ---------------------------------------------------------------------------

  private download(filename: string, content: string, mime: string): void {
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 250);
  }

  private async handleFileAction(action: 'exportCsv' | 'exportGenomes' | 'exportBest' | 'exportAltitude' | 'exportReplay' | 'duplicate' | 'new'): Promise<void> {
    try {
      if (action === 'exportReplay') {
        // Save only the altitude champion's replay (not other organisms' data).
        const champ = this.snap?.altitudeChampion;
        if (!champ || !champ.replay || champ.replay.length === 0) {
          this.toast('info', 'No replay to save yet', 'Wait until an organism sets an altitude record.');
          return;
        }
        const payload = {
          kind: 'altitude-replay',
          exportedFrom: 'Evolution Lab',
          seed: this.snap?.seed ?? this.seed,
          generation: champ.generation,
          organismId: champ.organismId,
          name: champ.name,
          speciesId: champ.speciesId,
          speciesName: champ.speciesName,
          maxAltitudeAGL: champ.maxAltitudeAGL,
          capturedAtSimTime: champ.capturedAtSimTime,
          growthAtCapture: champ.growthAtCapture,
          frames: champ.replay,
        };
        this.download(`evolution-lab-altitude-replay-${safeFilename(champ.name)}-${seedToHex(this.seed)}.json`, JSON.stringify(payload), 'application/json');
        this.toast('success', 'Replay saved', `${champ.name} · ${champ.replay.length} frames around the ${champ.maxAltitudeAGL.toFixed(2)} m record.`);
        return;
      }
      if (action === 'exportAltitude') {
        const data = (await this.client.exportAltitudeChampion()) as { message?: string };
        if (data && data.message) {
          this.toast('info', 'No altitude record yet', data.message);
          return;
        }
        this.download(`evolution-lab-altitude-champion-${seedToHex(this.seed)}.json`, JSON.stringify(data, null, 2), 'application/json');
        this.toast('success', 'Altitude champion exported', 'Genome, effective weights, inherited weights and statistics saved as JSON.');
        return;
      }
      if (action === 'exportCsv') {
        const csv = await this.client.exportCsv();
        if (!csv || csv.split('\n').length <= 1) {
          this.toast('info', 'No generations yet', 'Complete at least one generation before exporting history.');
          return;
        }
        this.download(`evolution-lab-history-${seedToHex(this.seed)}.csv`, csv, 'text/csv');
        this.toast('success', 'History exported', 'CSV downloaded with per-generation statistics.');
      } else if (action === 'exportGenomes') {
        const data = await this.client.exportGenomes();
        this.download(`evolution-lab-genomes-${seedToHex(this.seed)}-g${this.snap?.generation ?? 1}.json`, JSON.stringify(data, null, 2), 'application/json');
        this.toast('success', 'Genomes exported', 'Living genomes, species representatives and hall of fame.');
      } else if (action === 'exportBest') {
        const data = (await this.client.exportBest()) as { message?: string };
        if (data && data.message) {
          this.toast('info', 'No archived champion yet', data.message);
          return;
        }
        this.download(`evolution-lab-best-organism-${seedToHex(this.seed)}.json`, JSON.stringify(data, null, 2), 'application/json');
        this.toast('success', 'Best organism exported', 'Genome, weights and archived statistics saved as JSON.');
      } else if (action === 'duplicate') {
        if (!this.snap) return;
        const state = await this.client.serialize();
        const meta = await this.saves.save({
          name: `${this.experimentName} (copy)`,
          seed: this.snap.seed,
          mode: this.snap.config.mode,
          generation: this.snap.generation,
          simTime: this.snap.simTime,
          state,
        });
        this.experimentName = meta.name;
        this.currentSaveId = meta.id;
        this.currentCreatedAt = meta.createdAt;
        this.updateTopbar();
        this.updateHud();
        this.toast('success', 'Experiment duplicated', `Saved as “${meta.name}” and switched to the copy.`);
      } else if (action === 'new') {
        this.openConfirm({
          eyebrow: 'New experiment',
          title: 'Start a new experiment?',
          message: `A fresh random seed will generate a new meadow, new food positions and new founder lineages. Current unsaved progress will be replaced.${this.currentSaveId ? ' Your explicit save is kept.' : ''}`,
          confirmLabel: 'New experiment',
          danger: true,
          onConfirm: async () => {
            await this.newExperiment();
          },
        });
      }
    } catch (err) {
      this.toast('error', 'File action failed', err instanceof Error ? err.message : String(err));
    }
  }

  // ---------------------------------------------------------------------------
  // Keyboard
  // ---------------------------------------------------------------------------

  private attachKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.modalOpen) {
          this.closeModal();
          e.preventDefault();
          return;
        }
        if (this.placement) {
          this.cancelPlacement();
          e.preventDefault();
          return;
        }
        if (this.replay) {
          this.stopReplay(true, false);
          e.preventDefault();
        }
        return;
      }
      if (this.modalOpen) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.setRunning(!this.running);
      } else if (e.code === 'KeyS' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        this.stepForward();
      } else if (e.code === 'Digit1') this.setView('world');
      else if (e.code === 'Digit2') this.setView('neural');
      else if (e.code === 'Digit3') this.setView('genome');
      else if (e.code === 'Digit4') this.setView('stats');
    });
  }

  // ---------------------------------------------------------------------------
  // Modals, toasts, settings, help
  // ---------------------------------------------------------------------------

  private openModalHTML(opts: { eyebrow?: string; title: string; body: string; footer?: string; size?: 'sm' | 'md' | 'lg'; onMount?: (root: HTMLElement) => void }): HTMLElement {
    this.closeDrawers();
    this.modalOpen = true;
    this.modalRoot.innerHTML = `
      <div class="modal-backdrop" data-modal-backdrop>
        <div class="modal modal-${opts.size ?? 'md'}" role="dialog" aria-modal="true" aria-label="${escapeXml(opts.title)}">
          <div class="modal-head">
            <div><div class="eyebrow">${escapeXml(opts.eyebrow ?? 'Evolution Lab')}</div><h2 class="modal-title">${opts.title}</h2></div>
            <button type="button" class="icon-btn" data-modal-close aria-label="Close dialog">${icon('x', 17)}</button>
          </div>
          <div class="modal-body">${opts.body}</div>
          ${opts.footer ? `<div class="modal-foot">${opts.footer}</div>` : ''}
        </div>
      </div>`;
    const backdrop = this.modalRoot.querySelector<HTMLElement>('[data-modal-backdrop]')!;
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop) this.closeModal();
    });
    this.modalRoot.querySelectorAll<HTMLElement>('[data-modal-close]').forEach((b) => b.addEventListener('click', () => this.closeModal()));
    const modal = this.modalRoot.querySelector<HTMLElement>('.modal')!;
    if (opts.onMount) opts.onMount(modal);
    const focusEl = modal.querySelector<HTMLElement>('[autofocus]');
    if (focusEl) setTimeout(() => focusEl.focus(), 30);
    return modal;
  }

  private closeModal(): void {
    this.modalOpen = false;
    this.modalRoot.innerHTML = '';
  }

  private openConfirm(opts: { eyebrow?: string; title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<void> | void }): void {
    const root = this.openModalHTML({
      eyebrow: opts.eyebrow ?? 'Confirm',
      title: opts.title,
      body: `<p class="modal-p">${opts.message}</p>`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>Cancel</button><button type="button" class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${escapeXml(opts.confirmLabel)}</button>`,
      size: 'sm',
    });
    const btn = root.querySelector<HTMLButtonElement>('[data-confirm]')!;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      this.closeModal();
      try {
        await opts.onConfirm();
      } catch (err) {
        this.toast('error', 'Action failed', err instanceof Error ? err.message : String(err));
      }
    });
  }

  private openRenameModal(): void {
    const root = this.openModalHTML({
      eyebrow: 'Experiment',
      title: 'Rename experiment',
      body: `<label class="field-label" for="rename-input">Name shown in the top bar and on saves</label><input id="rename-input" class="input" maxlength="64" value="${escapeXml(this.experimentName)}" autofocus />`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" data-rename-save>Rename</button>`,
      size: 'sm',
    });
    const input = root.querySelector<HTMLInputElement>('#rename-input')!;
    const apply = () => {
      const v = input.value.trim();
      if (v) {
        this.experimentName = v.slice(0, 64);
        this.updateTopbar();
        this.updateHud();
      }
      this.closeModal();
    };
    root.querySelector('[data-rename-save]')!.addEventListener('click', apply);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') apply();
    });
  }

  private openSettingsModal(): void {
    const s = this.uiSettings;
    const body = `
      <div class="settings-section">
        <div class="section-kicker">Rendering &amp; performance</div>
        <label class="toggle-row"><div><span class="toggle-title">Ground grid</span><small>1 m metric reference grid across the 68 m arena</small></div><input type="checkbox" data-setting="grid" ${s.grid ? 'checked' : ''} /><span class="toggle-ui"></span></label>
        <label class="toggle-row"><div><span class="toggle-title">World labels</span><small>Apple height labels and the selected-specimen tag</small></div><input type="checkbox" data-setting="labels" ${s.labels ? 'checked' : ''} /><span class="toggle-ui"></span></label>
        <label class="toggle-row"><div><span class="toggle-title">Physics debug overlay</span><small>Velocity, heading, lift / weight, body radius and food vector for the selected organism</small></div><input type="checkbox" data-setting="debug" ${s.debug ? 'checked' : ''} /><span class="toggle-ui"></span></label>
        <label class="toggle-row"><div><span class="toggle-title">Low-performance mode</span><small>No bloom, no shadows, fewer grass tufts and clouds, 1× pixel ratio</small></div><input type="checkbox" data-setting="lowPerf" ${s.lowPerf ? 'checked' : ''} /><span class="toggle-ui"></span></label>
      </div>
      <div class="settings-section">
        <div class="section-kicker">Simulation loop</div>
        <div class="kv-grid modal-kv">
          <div><span>Physics timestep</span><b>1 / 60 s fixed</b></div>
          <div><span>Simulation worker</span><b>separate thread</b></div>
          <div><span>Speed setting</span><b>${this.speed}×</b></div>
          <div><span>Measured throughput</span><b>${this.actualSpeed.toFixed(1)}× real time</b></div>
          <div><span>Autosave</span><b>every ${AUTOSAVE_INTERVAL} s</b></div>
          <div><span>Persistence</span><b>IndexedDB (local)</b></div>
        </div>
        <p class="micro-note">Simulation runs in a Web Worker at a fixed 1/60 s step. Rendering interpolates snapshots on the main thread; closing the neural or statistics views never pauses the ecosystem.</p>
      </div>
      <div class="settings-section">
        <div class="section-kicker">Keyboard</div>
        <div class="shortcut-grid">
          <span><kbd>Space</kbd> play / pause</span><span><kbd>S</kbd> step 0.2 s</span><span><kbd>Esc</kbd> cancel / close</span><span><kbd>1</kbd>–<kbd>4</kbd> switch view</span>
          <span><kbd>Drag</kbd> orbit</span><span><kbd>Wheel</kbd> zoom</span><span><kbd>Right-drag</kbd> pan</span><span><kbd>W A S D</kbd> free camera · <kbd>Q</kbd>/<kbd>E</kbd> down/up</span>
        </div>
      </div>`;
    const root = this.openModalHTML({
      eyebrow: 'Preferences',
      title: 'Settings',
      body,
      footer: `<button type="button" class="btn btn-primary" data-modal-close>Done</button>`,
      size: 'md',
    });
    root.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((input) => {
      const label = input.closest('.toggle-row');
      label?.classList.toggle('on', input.checked);
      input.addEventListener('change', () => {
        const key = input.dataset.setting as keyof UISettings;
        this.setUiSetting(key, input.checked, true);
        label?.classList.toggle('on', input.checked);
      });
    });
  }

  private openHelpModal(): void {
    const body = `
      <div class="help-lead">
        <div class="help-quote">“Can an organism that begins with a single neuron evolve the ability to fly?”</div>
        <p>Evolution Lab is an artificial-life experiment, not a scripted game. Every founder is a spherical, limbless blob with <b>exactly one computational neuron</b>, limited senses and a small energy store. There are no wings, no flight behaviours and no hidden controller. Whatever happens next is discovered by mutation, inheritance, selection and lifetime learning.</p>
      </div>
      <div class="help-grid">
        <section>
          <h3>${icon('dna', 15)} Evolution</h3>
          <p><b>NEAT-style neuroevolution.</b> Structural mutations add or delete connections, split connections with new neurons, and change activation functions or biases. Morphology genes control body size, density, appendage span/chord, muscle, flap frequency/amplitude and more. Appendage buds can become legs or wing-like membranes only through mutation.</p>
          <p><b>Selection.</b> Each generation lasts a fixed simulation window. At its end, only <b>living</b> organisms with enough energy may parent the next generation. Offspring are mutated and, when two parents are used, crossed over by historical innovation markings. Dead organisms never reproduce.</p>
          <p><b>Diversity.</b> The population lives in demes (10 by default), each founded by its own clonal lineage, with one protected reproductive slot per species in each deme, periodic juvenile migration and compatibility-based speciation.</p>
        </section>
        <section>
          <h3>${icon('network', 15)} Brains &amp; learning</h3>
          <p><b>Founder brain:</b> one tanh neuron reading food proximity, food bearing and energy, driving forward and turning. Every other sense and motor pathway must evolve.</p>
          <p><b>Lifetime learning</b> is reward-modulated Hebbian plasticity. It changes only that body’s effective connection weights during its life. The inherited genome stays unchanged. Offspring inherit the genome, not the experience — unless you explicitly enable “Inherit learned traits” as a cultural-inheritance experiment.</p>
          <p><b>Cost.</b> Every neuron, connection and plastic update adds metabolic drain. Neuron count is never used as fitness.</p>
        </section>
        <section>
          <h3>${icon('wind', 15)} Physics &amp; flight</h3>
          <p>Movement is a deterministic 60 Hz rigid-body approximation: gravity, mass, momentum, drag, ground contact, obstacle collisions, muscle impulse, lift, thrust and angular control. Aerodynamics uses relative airflow (wind), air density, wing area, angle of attack, aspect ratio and flapping stroke speed.</p>
          <p><b>Jumping</b> is a leg-generated ground impulse. <b>Gliding</b> uses passive wings. <b>Powered flight</b> uses flapping thrust and lift and costs energy. A labeller only counts <b>controlled flight</b> after sustained lift support, horizontal motion and bounded sink; ballistic hops never qualify.</p>
        </section>
        <section>
          <h3>${icon('target', 15)} The vertical challenge</h3>
          <p>Food floats at heights from 0.2 m up to 100 m AGL. In adaptive mode the next tier unlocks only after the current frontier tier is consistently eaten by multiple organisms for several consecutive generations. The 100 m apple is the ultimate challenge — it is never auto-unlocked by generation count.</p>
          <p><b>Experimenter tools:</b> add, move, raise or remove apples; introduce boulders and trees; change gravity, air density and wind; adjust mutation, selection, demes and learning; toggle strict versus cultural inheritance.</p>
        </section>
      </div>
      <div class="help-modes">
        <div><b>${icon('dna', 13)} Natural Evolution</b><span>Adaptive vertical food ladder; observe without selecting who reproduces.</span></div>
        <div><b>${icon('flask', 13)} Experimental Laboratory</b><span>Fixed-tier environment and full manual control of every parameter.</span></div>
        <div><b>${icon('flag', 13)} Flight Challenge</b><span>Choose a target height (20, 50 or 100 m) and try to evolve a lineage that reaches it.</span></div>
      </div>
      <div class="help-honest">${icon('info', 15)} <p><b>An honest instrument.</b> The simulation will not pretend an organism can fly when it cannot. If a lineage only hops, the statistics show zero flyers. If it discovers gliding or powered flight, you can inspect the exact body plan, neural signals and weights that made it possible — and export them.</p></div>`;
    this.openModalHTML({
      eyebrow: 'Field guide',
      title: 'How Evolution Lab works',
      body,
      footer: `<button type="button" class="btn btn-primary" data-modal-close>Close guide</button>`,
      size: 'lg',
    });
  }

  private toast(kind: 'info' | 'success' | 'error', title: string, message = '', ttl = 3800): void {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    const ic = kind === 'success' ? 'check' : kind === 'error' ? 'alert' : 'info';
    el.innerHTML = `<span class="toast-ic">${icon(ic, 15)}</span><div><b>${escapeXml(title)}</b>${message ? `<span>${escapeXml(message)}</span>` : ''}</div>`;
    this.toastRoot.appendChild(el);
    while (this.toastRoot.children.length > 4) this.toastRoot.firstElementChild?.remove();
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 220);
    }, ttl);
  }

  dispose(): void {
    this.destroyed = true;
    this.client?.dispose();
    this.inspector?.dispose();
    this.scene?.dispose();
  }
}

// Keep these imports referenced for generated type declarations.
void (0 as unknown as THREE.Vector3);
void (0 as unknown as Cmd);
void (0 as unknown as GenerationRecord);
void (0 as unknown as SimEvent);
void (0 as unknown as SpeciesSnapshot);
void (0 as unknown as SpeciesSnapshot[]);
void speciesColorCss;
