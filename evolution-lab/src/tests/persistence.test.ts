import { describe, expect, test } from 'vitest';
import { SimulationEngine } from '../core/SimulationEngine';
import { createTestEngine, digestEngine } from './helpers';

describe('determinism & persistence', () => {
  test('identical seeds and settings reproduce identical simulation outcomes', () => {
    const a = createTestEngine(9001, { initialEnergyFraction: 0.6 });
    const b = createTestEngine(9001, { initialEnergyFraction: 0.6 });
    for (let i = 0; i < 620; i++) {
      a.step();
      b.step();
    }
    expect(a.tick).toBe(620);
    expect(digestEngine(a)).toBe(digestEngine(b));
    expect(a.history.length).toBeGreaterThanOrEqual(1);
    expect(a.history.length).toEqual(b.history.length);
    // A different seed gives a different world and evolutionary trajectory.
    const c = createTestEngine(9002, { initialEnergyFraction: 0.6 });
    for (let i = 0; i < 120; i++) c.step();
    expect(digestEngine(c)).not.toBe(digestEngine(b));
    // Names are deterministic too.
    expect(a.organisms.map((o) => o.name)).toEqual(b.organisms.map((o) => o.name));
  });

  test('save/load through JSON preserves complete experiment state and exact future trajectory', () => {
    const engine = createTestEngine(9003, { initialEnergyFraction: 0.65, learningEnabled: true });
    // Advance across at least one generation so history, species, hall of fame and archive are populated.
    let guard = 0;
    while (engine.history.length < 1 && guard < 40000) {
      engine.step();
      guard++;
    }
    for (let i = 0; i < 95; i++) engine.step();
    engine.applyCommand({ type: 'select', organismId: engine.organisms.find((o) => o.alive)!.id, appleId: null });
    const stateText = JSON.stringify(engine.toJSON());
    const restored = SimulationEngine.fromJSON(JSON.parse(stateText));
    expect(restored.seed).toBe(engine.seed);
    expect(restored.generation).toBe(engine.generation);
    expect(restored.tick).toBe(engine.tick);
    expect(restored.history).toHaveLength(engine.history.length);
    expect(restored.organisms.map((o) => ({ id: o.id, name: o.name, energy: o.energy, pos: o.pos, genome: o.genome }))).toEqual(
      engine.organisms.map((o) => ({ id: o.id, name: o.name, energy: o.energy, pos: o.pos, genome: o.genome })),
    );
    expect(restored.apples).toEqual(engine.apples);
    expect(restored.species.size).toBe(engine.species.size);
    expect(restored.getSnapshot().summary).toEqual(engine.getSnapshot().summary);
    // Continued simulation must be bit-for-bit identical to the original.
    for (let i = 0; i < 140; i++) {
      engine.step();
      restored.step();
    }
    expect(digestEngine(restored)).toBe(digestEngine(engine));
    // Re-exporting the restored engine produces valid, self-consistent JSON.
    const again = SimulationEngine.fromJSON(JSON.parse(JSON.stringify(restored.toJSON())));
    expect(again.tick).toBe(restored.tick);
    expect(again.organisms[0]?.name).toBe(restored.organisms[0]?.name);
  });

  test('invalid saved states are rejected rather than silently mis-loading', () => {
    expect(() => SimulationEngine.fromJSON(null)).toThrow();
    expect(() => SimulationEngine.fromJSON({ nope: true })).toThrow();
  });

  test('CSV and genome exports reflect the current engine state', () => {
    const engine = createTestEngine(9004, { initialEnergyFraction: 0.9 });
    let guard = 0;
    while (engine.history.length < 1 && guard < 40000) {
      engine.step();
      guard++;
    }
    const csv = engine.exportCsv();
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('avgNeurons');
    expect(lines[0]).toContain('bestFoodHeight');
    expect(lines.length).toBeGreaterThanOrEqual(2);
    const exported = engine.exportGenomes() as {
      livingOrganisms: Array<{ id: string; name: string; genome: unknown }>;
      hallOfFame: unknown[];
    };
    expect(exported.livingOrganisms.length).toBe(engine.getSnapshot().organisms.length);
    expect(exported.livingOrganisms.every((o) => typeof o.name === 'string' && o.name.length > 0)).toBe(true);
    expect(Array.isArray(exported.hallOfFame)).toBe(true);
    const best = engine.exportBestOrganism() as { genome?: unknown; organismId?: string; message?: string };
    // Either a champion exists with a full genome, or the honest "no archive yet" message is returned.
    if (best.genome) {
      expect(best.organismId).toBeDefined();
    } else {
      expect(typeof best.message).toBe('string');
    }
  });
});
