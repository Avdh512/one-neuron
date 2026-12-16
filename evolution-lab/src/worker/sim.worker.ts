/// <reference lib="webworker" />
import { SimulationEngine } from '../core/SimulationEngine';
import type { WorkerRequest, WorkerResponse } from './protocol';

const scope = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

let engine: SimulationEngine | null = null;

function reply(message: WorkerResponse): void {
  scope.postMessage(message);
}

scope.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const id = req.id;
  try {
    switch (req.type) {
      case 'init': {
        engine = new SimulationEngine();
        engine.reset(req.seed, req.config);
        reply({ id, ok: true, kind: 'snapshot', snapshot: engine.getSnapshot() });
        break;
      }
      case 'advance': {
        if (!engine) throw new Error('Simulation not initialised');
        engine.runSteps(req.steps);
        let snapshot;
        if (req.withSnapshot) snapshot = engine.getSnapshot();
        reply({
          id,
          ok: true,
          kind: 'advance',
          snapshot,
          tick: engine.tick,
          simTime: engine.simTime,
          generation: engine.generation,
        });
        break;
      }
      case 'command': {
        if (!engine) throw new Error('Simulation not initialised');
        engine.applyCommand(req.command);
        reply({ id, ok: true, kind: 'snapshot', snapshot: engine.getSnapshot() });
        break;
      }
      case 'snapshot': {
        if (!engine) throw new Error('Simulation not initialised');
        reply({ id, ok: true, kind: 'snapshot', snapshot: engine.getSnapshot() });
        break;
      }
      case 'serialize': {
        if (!engine) throw new Error('Simulation not initialised');
        reply({ id, ok: true, kind: 'data', data: engine.toJSON() });
        break;
      }
      case 'loadState': {
        engine = SimulationEngine.fromJSON(req.state);
        reply({ id, ok: true, kind: 'snapshot', snapshot: engine.getSnapshot() });
        break;
      }
      case 'exportCsv': {
        if (!engine) throw new Error('Simulation not initialised');
        reply({ id, ok: true, kind: 'data', data: engine.exportCsv() });
        break;
      }
      case 'exportGenomes': {
        if (!engine) throw new Error('Simulation not initialised');
        reply({ id, ok: true, kind: 'data', data: engine.exportGenomes() });
        break;
      }
      case 'exportBest': {
        if (!engine) throw new Error('Simulation not initialised');
        reply({ id, ok: true, kind: 'data', data: engine.exportBestOrganism() });
        break;
      }
      case 'exportAltitudeChampion': {
        if (!engine) throw new Error('Simulation not initialised');
        reply({ id, ok: true, kind: 'data', data: engine.exportAltitudeChampion() });
        break;
      }
      default:
        throw new Error('Unknown worker request');
    }
  } catch (err) {
    reply({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
