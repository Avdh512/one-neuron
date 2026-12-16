import { SimulationEngine } from '../core/SimulationEngine';
import { DEFAULT_CONFIG, SimConfig } from '../core/config';
import type { GenerationRecord } from '../core/types';

export const TEST_PATCH: Partial<SimConfig> = {
  mode: 'natural',
  populationSize: 12,
  populationCount: 3,
  generationDuration: 8,
  maxLifespan: 40,
  minReproAge: 1,
  initialEnergyFraction: 0.8,
  compatibilityThreshold: 1.15,
};

export function createTestEngine(seed = 24681357, patch: Partial<SimConfig> = {}): SimulationEngine {
  const engine = new SimulationEngine();
  engine.reset(seed, { ...DEFAULT_CONFIG, ...TEST_PATCH, ...patch });
  return engine;
}

export function runOneGeneration(engine: SimulationEngine, maxSteps = 40000): GenerationRecord {
  const gen = engine.generation;
  let guard = 0;
  while (engine.generation === gen && guard < maxSteps) {
    engine.step();
    guard++;
  }
  if (engine.generation === gen) throw new Error('Generation did not complete');
  return engine.history[engine.history.length - 1];
}

export function digestEngine(engine: SimulationEngine): string {
  return JSON.stringify(engine.toJSON());
}
