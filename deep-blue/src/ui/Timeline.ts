import type { SimEvent, Snapshot } from '../simulation/types';
import { escapeHtml, fmtClock, fmtInt } from './format';
import { icon } from './icons';

export interface TimelineHandlers {
  onPlayToggle: () => void;
  onStep: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
}

/** Bottom playback + speed + counters + event ticker/log. Collapsible. */
export class Timeline {
  private root: HTMLElement;
  private handlers: TimelineHandlers;
  private collapsed = false;
  private logOpen = false;
  private events: SimEvent[] = [];
  private playing = false;

  constructor(container: HTMLElement, handlers: TimelineHandlers) {
    this.root = container;
    this.handlers = handlers;
    this.root.classList.add('timeline');
    this.root.innerHTML = this.template();
    this.bind();
  }

  private template(): string {
    return `
      <div class="tl-main">
        <div class="tl-playback">
          <button class="tl-play" id="tl-play" type="button" title="Play / pause (Space)">${icon('play', 18)}</button>
          <button class="tl-btn" id="tl-step" type="button" title="Advance one fixed simulation step (1/30 s)">${icon('step', 16)}<span>Step</span></button>
          <button class="tl-btn" id="tl-reset" type="button" title="Reset this experiment from the seed with current settings">${icon('reset', 16)}<span>Reset</span></button>
        </div>
        <div class="tl-speed">
          <div class="tl-speed-head"><span>SPEED</span><b id="tl-speed-out">1×</b></div>
          <input class="db-range" id="tl-speed" type="range" min="1" max="8" step="1" value="1" aria-label="Simulation speed multiplier" />
        </div>
        <div class="tl-metrics">
          <div class="tl-metric"><span>GENERATION</span><strong id="tl-gen">0</strong><small id="tl-maxgen">peak 0</small></div>
          <div class="tl-metric"><span>SIM TIME</span><strong id="tl-time">00:00</strong><small id="tl-tick">tick 0</small></div>
          <div class="tl-metric"><span>POPULATION</span><strong id="tl-pop">0</strong><small id="tl-species">0 species</small></div>
        </div>
        <button class="tl-ticker" id="tl-ticker" type="button" title="Open event log">
          <span class="tl-ticker-dot"></span>
          <span class="tl-ticker-kind" id="tl-ticker-kind">EVENT</span>
          <span class="tl-ticker-text" id="tl-ticker-text">Experiment initializing…</span>
          <span class="tl-ticker-time" id="tl-ticker-time">00:00</span>
        </button>
        <button class="tl-collapse" id="tl-collapse" type="button" title="Collapse timeline">${icon('chevronDown', 17)}</button>
      </div>
      <div class="tl-log" id="tl-log" hidden>
        <div class="tl-log-head">
          <div><span class="eyebrow">EVENT LOG</span><strong>What actually happened</strong></div>
          <button class="btn small subtle" id="tl-log-close" type="button">${icon('x', 13)} Close</button>
        </div>
        <div class="tl-log-list" id="tl-log-list"></div>
      </div>`;
  }

  private bind(): void {
    this.root.querySelector('#tl-play')!.addEventListener('click', () => this.handlers.onPlayToggle());
    this.root.querySelector('#tl-step')!.addEventListener('click', () => this.handlers.onStep());
    this.root.querySelector('#tl-reset')!.addEventListener('click', () => this.handlers.onReset());
    const speed = this.root.querySelector<HTMLInputElement>('#tl-speed')!;
    speed.addEventListener('input', () => {
      const v = Number(speed.value);
      this.setSpeed(v);
      this.handlers.onSpeedChange(v);
    });
    this.root.querySelector('#tl-ticker')!.addEventListener('click', () => this.setLogOpen(!this.logOpen));
    this.root.querySelector('#tl-log-close')!.addEventListener('click', () => this.setLogOpen(false));
    this.root.querySelector('#tl-collapse')!.addEventListener('click', () => this.setCollapsed(!this.collapsed));
  }

  setSpeed(speed: number): void {
    const out = this.root.querySelector<HTMLElement>('#tl-speed-out');
    if (out) out.textContent = `${speed}×`;
    const slider = this.root.querySelector<HTMLInputElement>('#tl-speed');
    if (slider && Number(slider.value) !== speed) slider.value = String(speed);
  }

  setCollapsed(collapsed: boolean): void {
    this.collapsed = collapsed;
    this.root.classList.toggle('collapsed', collapsed);
    const btn = this.root.querySelector<HTMLElement>('#tl-collapse');
    if (btn) {
      btn.innerHTML = icon(collapsed ? 'chevronUp' : 'chevronDown', 17);
      btn.title = collapsed ? 'Expand timeline' : 'Collapse timeline';
    }
    if (collapsed) this.setLogOpen(false);
  }

  setLogOpen(open: boolean): void {
    this.logOpen = open;
    if (open) this.setCollapsed(false);
    const log = this.root.querySelector<HTMLElement>('#tl-log');
    if (log) log.hidden = !open;
    this.root.classList.toggle('log-open', open);
    if (open) this.renderEvents();
  }

  update(snapshot: Snapshot, playing: boolean): void {
    this.playing = playing;
    const playBtn = this.root.querySelector<HTMLElement>('#tl-play');
    if (playBtn) {
      playBtn.innerHTML = icon(playing ? 'pause' : 'play', 18);
      playBtn.classList.toggle('is-playing', playing);
      playBtn.title = playing ? 'Pause (Space)' : 'Play (Space)';
    }
    const set = (id: string, text: string) => {
      const el = this.root.querySelector<HTMLElement>(`#${id}`);
      if (el && el.textContent !== text) el.textContent = text;
    };
    set('tl-gen', `${snapshot.generation}`);
    set('tl-maxgen', `peak ${snapshot.maxGeneration}`);
    set('tl-time', fmtClock(snapshot.time));
    set('tl-tick', `tick ${fmtInt(snapshot.tick)}`);
    set('tl-pop', fmtInt(snapshot.summary.population));
    set('tl-species', `${snapshot.summary.speciesCount} species`);
  }

  updateEvents(events: SimEvent[]): void {
    this.events = events;
    const latest = events[events.length - 1];
    const kindEl = this.root.querySelector<HTMLElement>('#tl-ticker-kind');
    const textEl = this.root.querySelector<HTMLElement>('#tl-ticker-text');
    const timeEl = this.root.querySelector<HTMLElement>('#tl-ticker-time');
    const dot = this.root.querySelector<HTMLElement>('.tl-ticker-dot');
    if (latest) {
      if (kindEl) kindEl.textContent = latest.kind.toUpperCase();
      if (textEl) textEl.textContent = latest.text;
      if (timeEl) timeEl.textContent = fmtClock(latest.time);
      if (dot) dot.dataset.severity = latest.severity;
    }
    if (this.logOpen) this.renderEvents();
  }

  private renderEvents(): void {
    const list = this.root.querySelector<HTMLElement>('#tl-log-list');
    if (!list) return;
    const items = [...this.events].reverse().slice(0, 90);
    if (items.length === 0) {
      list.innerHTML = `<div class="empty-state small">No events recorded yet.</div>`;
      return;
    }
    list.innerHTML = items
      .map(
        (ev) => `
        <div class="log-item sev-${ev.severity}">
          <span class="log-dot"></span>
          <span class="log-time">${fmtClock(ev.time)}</span>
          <span class="log-kind">${escapeHtml(ev.kind)}</span>
          <span class="log-text">${escapeHtml(ev.text)}</span>
        </div>`,
      )
      .join('');
  }
}
