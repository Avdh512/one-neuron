/// <reference lib="webworker" />
import { randomSeed } from '../core/rng';
import { SimulationEngine } from '../simulation/engine';
import type { ClientMessage, WorkerMessage } from '../simulation/protocol';
import { FIXED_DT } from '../physics/aquaticPhysics';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

let engine: SimulationEngine | null = null;
let playing = true;
let speed = 1;
let lastStatsVersion = -1;
let lastEventVersion = -1;

function post(message: WorkerMessage): void {
  ctx.postMessage(message);
}

function publishSnapshot(): void {
  if (!engine) return;
  try {
    const snapshot = engine.buildSnapshot(playing, speed);
    post({ type: 'snapshot', snapshot });
    if (snapshot.statsVersion !== lastStatsVersion || snapshot.eventVersion !== lastEventVersion) {
      lastStatsVersion = snapshot.statsVersion;
      lastEventVersion = snapshot.eventVersion;
      post({ type: 'analytics', analytics: engine.buildAnalytics() });
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err), context: 'publish' });
  }
}

function publishAll(): void {
  if (!engine) return;
  try {
    const snapshot = engine.buildSnapshot(playing, speed);
    lastStatsVersion = snapshot.statsVersion;
    lastEventVersion = snapshot.eventVersion;
    post({ type: 'snapshot', snapshot });
    post({ type: 'analytics', analytics: engine.buildAnalytics() });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err), context: 'publishAll' });
  }
}

function tick(): void {
  if (!engine || !playing) return;
  try {
    const steps = Math.max(1, Math.min(12, Math.round(speed)));
    for (let i = 0; i < steps; i++) engine.step(FIXED_DT);
    publishSnapshot();
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err), context: 'tick' });
    playing = false;
  }
}

function handle(message: ClientMessage): void {
  try {
    switch (message.type) {
      case 'init': {
        if (message.serialized) {
          engine = SimulationEngine.deserialize(message.serialized);
        } else if (message.config) {
          engine = new SimulationEngine(message.config, message.seed ?? randomSeed());
        }
        if (message.playing !== undefined) playing = message.playing;
        if (message.speed !== undefined) speed = message.speed;
        publishAll();
        break;
      }
      case 'reset': {
        engine = new SimulationEngine(message.config, message.seed ?? randomSeed());
        lastStatsVersion = -1;
        lastEventVersion = -1;
        publishAll();
        break;
      }
      case 'play':
        playing = message.playing;
        publishSnapshot();
        break;
      case 'step':
        if (engine) {
          engine.step(FIXED_DT);
          publishAll();
        }
        break;
      case 'speed':
        speed = Math.max(1, Math.min(8, message.speed));
        publishSnapshot();
        break;
      case 'applyConfig':
        if (engine) {
          engine.applyConfig(message.config);
          publishAll();
        }
        break;
      case 'select':
        if (engine) {
          engine.selectOrganism(message.organismId);
          publishSnapshot();
        }
        break;
      case 'viewAncestor':
        if (engine) {
          engine.viewAncestor(message.ancestorId);
          publishSnapshot();
        }
        break;
      case 'compare':
        if (engine) {
          engine.compareOrganism(message.organismId);
          publishSnapshot();
        }
        break;
      case 'event':
        if (engine) {
          engine.triggerEvent(message.kind);
          publishAll();
        }
        break;
      case 'addFood':
        if (engine) {
          engine.addFoodBloom(message.pos, message.kind ?? 'phytoplankton', message.count ?? 5);
          publishAll();
        }
        break;
      case 'clearFood':
        if (engine) {
          engine.clearFood();
          publishAll();
        }
        break;
      case 'addFounders':
        if (engine) {
          engine.addPrimitiveFounders(message.count);
          publishAll();
        }
        break;
      case 'export': {
        let data: WorkerMessage extends infer _ ? unknown : never;
        if (!engine) {
          data = { error: 'Simulation is not initialized.' };
        } else if (message.what === 'serialize') {
          data = engine.serialize();
        } else if (message.what === 'genome') {
          data = engine.exportGenome(message.organismId);
        } else {
          data = engine.exportLineage(message.organismId);
        }
        post({ type: 'export', requestId: message.requestId, data: data as never });
        break;
      }
      default:
        break;
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err), context: message.type });
  }
}

ctx.onmessage = (event: MessageEvent<ClientMessage>) => {
  handle(event.data);
};

setInterval(tick, 33);
