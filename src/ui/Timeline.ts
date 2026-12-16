import type { SimEvent, Snapshot } from '../core/types';
import { escapeXml } from './charts';
import { icon } from './icons';

export interface TimelineCallbacks {
  onToggleRun: () => void;
  onStep: () => void;
  onReset: () => void;
  onSpeed: (speed: number) => void;
  onCollapse: (collapsed: boolean) => void;
}

const EV_ICON: Record<string, string> = {
  system: 'cpu',
  experiment: 'flask',
  generation: 'layers',
  food: 'apple',
  milestone: 'sparkles',
  species: 'dna',
  challenge: 'flag',
  extinction: 'alert',
  migration: 'arrowRight',
};

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export class Timeline {
  private root: HTMLElement;
  private cb: TimelineCallbacks;
  private lastEventSig = '';
  private lastSparkSig = '';
  private lastGen = -1;
  private running = true;
  private collapsed = false;
  private els: Record<string, HTMLElement> = {};

  constructor(root: HTMLElement, cb: TimelineCallbacks) {
    this.root = root;
    this.cb = cb;
    root.className = 'timeline';
    root.innerHTML = `
      <div class="timeline-bar">
        <div class="tl-controls">
          <button type="button" class="icon-btn tl-btn" data-tl-btn="reset" title="Reset experiment (same seed)">${icon('reset', 16)}</button>
          <button type="button" class="icon-btn tl-btn" data-tl-btn="step" title="Step forward 0.2 simulated seconds">${icon('step', 16)}</button>
          <button type="button" class="play-btn" data-tl-btn="play" title="Play / pause (Space)" aria-label="Pause simulation">${icon('pause', 19)}</button>
          <button type="button" class="speed-cycle" data-tl-btn="faster" title="Speed up: click to jump to the next speed tier (2×, 5×, 10× … 500×)">${icon('fastForward', 15)}<span data-tl="speed-badge">1×</span></button>
          <label class="speed-select" title="Simulation speed">
            <span>Speed</span>
            <select data-tl="speed" aria-label="Simulation speed">
              <option value="0.5">0.5×</option>
              <option value="1" selected>1×</option>
              <option value="2">2×</option>
              <option value="5">5×</option>
              <option value="10">10×</option>
              <option value="25">25×</option>
              <option value="50">50×</option>
              <option value="100">100×</option>
              <option value="200">200×</option>
              <option value="500">500×</option>
            </select>
          </label>
        </div>
        <div class="tl-generation">
          <div class="tl-gen-badge"><span>Generation</span><b data-tl="gen">001</b></div>
          <div class="tl-progress-block">
            <div class="tl-progress-label"><span data-tl="gen-label">Generation progress</span><span class="mono"><span data-tl="gen-time">00:00</span> / <span data-tl="gen-dur">00:36</span></span></div>
            <div class="tl-progress"><div class="tl-progress-fill" data-tl="progress"></div></div>
          </div>
          <div class="tl-simtime"><span>Sim clock</span><b class="mono" data-tl="simtime">00:00</b></div>
        </div>
        <div class="tl-right-bar">
          <span class="tl-status"><i data-tl="status-dot"></i><span data-tl="status">running</span></span>
          <button type="button" class="icon-btn tl-collapse" data-tl-btn="collapse" title="Collapse timeline" aria-label="Collapse timeline">${icon('chevron', 16)}</button>
        </div>
      </div>
      <div class="tl-body">
        <div class="tl-live">
          <div class="tl-spark-wrap">
            <div class="tl-spark-head"><span>Living population</span><b data-tl="spark-label">0</b></div>
            <div class="tl-spark" data-tl="spark"></div>
          </div>
          <div class="tl-mini-grid">
            <div><span>Food reaches</span><b data-tl="mini-food">0</b></div>
            <div><span>Best altitude</span><b data-tl="mini-alt">0.00 m</b></div>
            <div><span>Avg neurons</span><b data-tl="mini-neurons">1.00</b></div>
            <div><span>Frontier</span><b data-tl="mini-frontier">0.5 m</b></div>
            <div><span>Species active</span><b data-tl="mini-species">0</b></div>
            <div><span>Fitness best</span><b data-tl="mini-fit">0.0</b></div>
          </div>
        </div>
        <div class="tl-event-panel">
          <div class="tl-event-head"><span>Event log</span><small>natural history &amp; experimenter actions</small></div>
          <div class="event-list" data-tl="events"></div>
        </div>
      </div>`;

    this.els = {
      gen: root.querySelector('[data-tl="gen"]') as HTMLElement,
      genTime: root.querySelector('[data-tl="gen-time"]') as HTMLElement,
      genDur: root.querySelector('[data-tl="gen-dur"]') as HTMLElement,
      progress: root.querySelector('[data-tl="progress"]') as HTMLElement,
      simtime: root.querySelector('[data-tl="simtime"]') as HTMLElement,
      status: root.querySelector('[data-tl="status"]') as HTMLElement,
      statusDot: root.querySelector('[data-tl="status-dot"]') as HTMLElement,
      events: root.querySelector('[data-tl="events"]') as HTMLElement,
      spark: root.querySelector('[data-tl="spark"]') as HTMLElement,
      sparkLabel: root.querySelector('[data-tl="spark-label"]') as HTMLElement,
      speed: root.querySelector('[data-tl="speed"]') as HTMLSelectElement,
      play: root.querySelector('[data-tl-btn="play"]') as HTMLButtonElement,
    };

    (root.querySelector('[data-tl-btn="reset"]') as HTMLElement).addEventListener('click', () => cb.onReset());
    (root.querySelector('[data-tl-btn="step"]') as HTMLElement).addEventListener('click', () => cb.onStep());
    this.els.play.addEventListener('click', () => cb.onToggleRun());
    this.els.speed.addEventListener('change', () => cb.onSpeed(Number((this.els.speed as HTMLSelectElement).value)));
    (root.querySelector('[data-tl-btn="faster"]') as HTMLElement).addEventListener('click', () => {
      const sel = this.els.speed as HTMLSelectElement;
      const speeds = Array.from(sel.options).map((o: HTMLOptionElement) => Number(o.value));
      const current = Number(sel.value);
      const idx = speeds.indexOf(current);
      const next = idx < 0 || idx >= speeds.length - 1 ? 1 : speeds[idx + 1];
      cb.onSpeed(next);
    });
    (root.querySelector('[data-tl-btn="collapse"]') as HTMLElement).addEventListener('click', () => this.setCollapsed(!this.collapsed));
  }

  setRunning(running: boolean): void {
    this.running = running;
    this.els.play.innerHTML = running ? icon('pause', 19) : icon('play', 19);
    this.els.play.setAttribute('aria-label', running ? 'Pause simulation' : 'Resume simulation');
    this.els.play.title = running ? 'Pause (Space)' : 'Resume (Space)';
    this.els.play.classList.toggle('paused', !running);
    this.els.status.textContent = running ? 'running' : 'paused';
    this.els.statusDot.dataset.state = running ? 'running' : 'paused';
    this.root.classList.toggle('is-paused', !running);
  }

  setSpeed(speed: number): void {
    const sel = this.els.speed as HTMLSelectElement;
    const opts = Array.from(sel.options).map((o: HTMLOptionElement) => Number(o.value));
    if (opts.includes(speed)) sel.value = String(speed);
    const badge = this.root.querySelector<HTMLElement>('[data-tl="speed-badge"]');
    if (badge) badge.textContent = `${speed}×`;
    const faster = this.root.querySelector<HTMLElement>('[data-tl-btn="faster"]');
    if (faster) {
      const idx = opts.indexOf(speed);
      const next = idx >= 0 && idx < opts.length - 1 ? opts[idx + 1] : 1;
      faster.title = `Speed up → ${next}× (click again to jump to the next tier)`;
      faster.classList.toggle('at-max', speed >= 500);
    }
  }

  setCollapsed(collapsed: boolean): void {
    this.collapsed = collapsed;
    this.root.classList.toggle('collapsed', collapsed);
    const btn = this.root.querySelector<HTMLElement>('[data-tl-btn="collapse"]');
    if (btn) {
      btn.innerHTML = icon('chevron', 16);
      btn.title = collapsed ? 'Expand timeline' : 'Collapse timeline';
    }
    this.cb.onCollapse(collapsed);
  }

  update(snapshot: Snapshot): void {
    const s = snapshot.summary;
    const genStr = String(s.generation).padStart(3, '0');
    if (this.lastGen !== s.generation) {
      this.lastGen = s.generation;
      this.els.gen.textContent = genStr;
    }
    this.els.genTime.textContent = fmtClock(s.timeInGeneration);
    this.els.genDur.textContent = fmtClock(snapshot.config.generationDuration);
    this.els.simtime.textContent = fmtClock(s.simTime);
    const prog = Math.min(100, Math.max(0, s.generationProgress * 100));
    this.els.progress.style.width = `${prog.toFixed(1)}%`;
    const set = (key: string, value: string) => {
      const el = this.root.querySelector<HTMLElement>(`[data-tl="${key}"]`);
      if (el && el.textContent !== value) el.textContent = value;
    };
    set('mini-food', String(s.foodReachesTotal));
    set('mini-alt', `${s.bestAltitudeAllTime.toFixed(2)} m`);
    set('mini-neurons', s.avgNeurons.toFixed(2));
    const tier = snapshot.tiers[s.frontierTier];
    set('mini-frontier', tier ? `${tier.height} m` : '—');
    set('mini-species', `${s.speciesActive} / ${s.speciesTotal}`);
    set('mini-fit', s.bestFitnessCurrent.toFixed(1));
    this.els.sparkLabel.textContent = `${s.alive} living`;

    // Population sparkline from the last 60 samples.
    const samples = snapshot.samples.slice(-60);
    const sparkSig = samples.map((p) => p.alive).join(',');
    if (sparkSig !== this.lastSparkSig) {
      this.lastSparkSig = sparkSig;
      const W = 240;
      const H = 40;
      const maxV = Math.max(1, snapshot.config.populationSize, ...samples.map((p) => p.alive));
      const n = samples.length;
      const pts = samples.map((p, i) => {
        const x = n <= 1 ? W : (i / (n - 1)) * W;
        const y = H - 4 - (p.alive / maxV) * (H - 10);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      const line = pts.length > 1 ? pts.join(' ') : '';
      this.els.spark.innerHTML = line
        ? `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="tl-spark-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#8bd8a4" stop-opacity=".28"/><stop offset="100%" stop-color="#8bd8a4" stop-opacity="0"/></linearGradient></defs><polygon points="0,${H} ${line} ${W},${H}" fill="url(#tl-spark-g)"/><polyline points="${line}" fill="none" stroke="#8bd8a4" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${W}" cy="${pts[pts.length - 1].split(',')[1]}" r="2.4" fill="#9be8b5"/></svg>`
        : '';
    }

    // Event log.
    const events = snapshot.events.slice(-46);
    const sig = events.length > 0 ? `${events[0].id}:${events[events.length - 1].id}:${snapshot.events.length}` : 'empty';
    if (sig !== this.lastEventSig) {
      this.lastEventSig = sig;
      const el = this.els.events;
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 26;
      el.innerHTML = events.length
        ? events.map((e) => this.eventRow(e)).join('')
        : `<div class="event-empty">The experiment is quiet. Events will appear here as the population eats, mutates, speciates and experiments unfold.</div>`;
      if (nearBottom) el.scrollTop = el.scrollHeight;
    }
  }

  private eventRow(e: SimEvent): string {
    const ic = EV_ICON[e.type] ?? 'info';
    return `<div class="event-row type-${e.type} importance-${e.importance}">
      <span class="ev-icon">${icon(ic, 12)}</span>
      <span class="ev-time mono">${fmtClock(e.t)}</span>
      <span class="ev-gen mono">G${String(e.gen).padStart(3, '0')}</span>
      <span class="ev-msg">${escapeXml(e.message)}</span>
    </div>`;
  }
}
