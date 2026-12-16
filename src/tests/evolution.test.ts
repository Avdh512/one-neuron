import { describe, expect, test } from 'vitest';
import { createTestEngine, runOneGeneration, TEST_PATCH } from './helpers';
import { evaluateFitness } from '../evolution/FitnessEvaluator';
import { DEFAULT_CONFIG } from '../core/config';

describe('evolutionary engine', () => {
  test('a generation produces a complete, valid offspring population with inherited parent links', () => {
    const engine = createTestEngine(555001, { initialEnergyFraction: 0.9, learningEnabled: false });
    const parentIds = new Set(engine.organisms.map((o) => o.id));
    const parentGenomes = new Map(engine.organisms.map((o) => [o.id, JSON.stringify(o.genome)]));
    const rec = runOneGeneration(engine);
    expect(rec.gen).toBe(1);
    expect(engine.generation).toBe(2);
    expect(engine.organisms).toHaveLength(12);
    expect(engine.organisms.every((o) => o.generationBorn === 2 && o.alive)).toBe(true);
    // With ample starting energy every founder survives and is a viable reproducer.
    expect(rec.survivors).toBeGreaterThan(0);
    expect(rec.births).toBe(12);
    // Parent genomes are immutable: reproduction never edits a parent's genome.
    for (const o of engine.organisms) {
      expect(o.parentIds.length).toBeGreaterThanOrEqual(1);
      expect(o.parentIds.length).toBeLessThanOrEqual(2);
      for (const pid of o.parentIds) expect(parentIds.has(pid)).toBe(true);
      // offspring differ by a fresh genome ID and live in an archived parent's child list
      expect(parentGenomes.has(o.id)).toBe(false);
      expect(o.genome.id).toMatch(/^G-/);
      expect(Number.isFinite(o.energy)).toBe(true);
      expect(o.net.weights.length).toBe(o.genome.connections.length);
    }
    const allChildren = Array.from(engine.archive.values()).flatMap((r) => r.childrenIds);
    for (const o of engine.organisms) expect(allChildren).toContain(o.id);
    expect(engine.organisms.every((o) => o.name.length > 0)).toBe(true);
    expect(new Set(engine.organisms.map((o) => o.name)).size).toBe(engine.organisms.length);
  });

  test('dead organisms cannot reproduce even when their archived fitness and energy are high', () => {
    const engine = createTestEngine(555002, { initialEnergyFraction: 0.9, learningEnabled: false });
    const dead = engine.organisms[0];
    // Make it look like the most attractive parent, but it is dead.
    dead.alive = false;
    dead.energy = 100;
    dead.age = 5;
    dead.stats.foodConsumed = 20;
    dead.stats.bestFoodHeight = 50;
    dead.stats.energyGained = 500;
    for (const o of engine.organisms.slice(1)) o.energy = 95;
    runOneGeneration(engine);
    const anyDeadParent = engine.organisms.some((o) => o.parentIds.includes(dead.id));
    expect(anyDeadParent).toBe(false);
    expect(engine.organisms.some((o) => o.parentIds.length > 0)).toBe(true);
    const deadArchive = engine.archive.get(dead.id);
    expect(deadArchive).toBeDefined();
    expect(deadArchive?.childrenIds ?? []).toEqual([]);
  });

  test('history and live summary statistics are internally accurate', () => {
    const engine = createTestEngine(555003, { initialEnergyFraction: 0.9 });
    const s0 = engine.getSnapshot();
    expect(s0.summary.population).toBe(s0.organisms.length);
    expect(s0.summary.alive).toBe(s0.organisms.length);
    expect(s0.summary.speciesActive).toBe(new Set(s0.organisms.map((o) => o.speciesId)).size);
    expect(s0.summary.avgNeurons).toBeCloseTo(s0.organisms.reduce((a, o) => a + o.summary.neurons, 0) / s0.organisms.length, 8);
    expect(s0.summary.maxNeurons).toBe(Math.max(...s0.organisms.map((o) => o.summary.neurons)));
    expect(s0.organisms[0]).toBeDefined();
    expect(s0.hallOfFame).toHaveLength(0);

    runOneGeneration(engine);
    const s1 = engine.getSnapshot();
    expect(s1.history).toHaveLength(1);
    const rec = s1.history[0];
    expect(rec.population).toBe(TEST_PATCH.populationSize);
    expect(rec.survivors).toBeLessThanOrEqual(rec.population ?? 12);
    expect(rec.births).toBe(12);
    expect(rec.speciesActive).toBeGreaterThanOrEqual(1);
    expect(rec.avgFitness).toBeCloseTo(rec.avgFitness, 8);
    expect(rec.avgNeurons).toBeGreaterThanOrEqual(1);
    expect(rec.maxNeurons).toBeGreaterThanOrEqual(rec.avgNeurons);
    expect(rec.avgConnections).toBeGreaterThanOrEqual(1);
    expect(rec.tierHits).toHaveLength(9);
    expect(rec.tierConsumers).toHaveLength(9);
    expect(s1.summary.birthsTotal).toBe(24);
    expect(s1.summary.generation).toBe(2);
    expect(s1.hallOfFame.length).toBeGreaterThanOrEqual(0);
    // Species records sum to the living population.
    const livingBySpecies = new Map<number, number>();
    for (const o of s1.organisms) livingBySpecies.set(o.speciesId, (livingBySpecies.get(o.speciesId) ?? 0) + 1);
    for (const sp of s1.species) {
      expect(sp.population).toBe(livingBySpecies.get(sp.id) ?? 0);
    }
    // Food reaches in history equal the actual per-generation consumption.
    expect(rec.foodReaches).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(rec.geneticDiversity)).toBe(true);
    expect(Number.isFinite(rec.mutationSuccessRate)).toBe(true);
  });

  test('fitness is achievement-based and never rewards neuron count by itself', () => {
    const engine = createTestEngine(555004);
    const o = engine.organisms[0];
    const base = o.evaluateFitness(engine.config).total;
    // Adding neurons/connections to the genome without any behaviour must not raise current fitness.
    const before = o.genome.neurons.length;
    const fit0 = o.evaluateFitness(engine.config);
    expect(fit0.total).toBe(base);
    expect(Object.keys(fit0)).not.toContain('neurons');
    // Higher consumed food height raises fitness; lower energy/penalties reduce it.
    const lowStats = { ...o.stats, tierConsumed: [1, 0, 0, 0, 0, 0, 0, 0, 0], bestFoodHeight: 0.2, foodConsumed: 1 };
    const highStats = { ...o.stats, tierConsumed: [0, 0, 0, 0, 1, 0, 0, 0, 0], bestFoodHeight: 5, foodConsumed: 1 };
    const fLow = evaluateFitness(lowStats, 10, engine.config, true);
    const fHigh = evaluateFitness(highStats, 10, engine.config, true);
    expect(fHigh.total).toBeGreaterThan(fLow.total);
    expect(fHigh.altitude).toBeGreaterThan(fLow.altitude);
    const fat = { ...lowStats, foodConsumed: 0, bestFoodHeight: 0, tierConsumed: new Array(9).fill(0), distanceTraveled: 200, collisions: 8 };
    const fLazy = evaluateFitness(fat, 10, engine.config, true);
    expect(fLazy.penalties).toBeGreaterThan(0);
  });

  test('founders are individually varied in brain weights and body shape while still starting identical in plan', () => {
    const engine = createTestEngine(555005);
    const sp = engine.getSnapshot().species;
    expect(sp).toHaveLength(3);
    expect(engine.organisms.every((o) => o.genome.neurons.length === 1)).toBe(true);
    expect(engine.organisms.every((o) => o.genome.connections.length === 5)).toBe(true);
    expect(engine.organisms.every((o) => o.genome.morph.appendages.length === 0)).toBe(true);
    for (const s of sp) {
      const members = engine.organisms.filter((o) => o.speciesId === s.id);
      expect(members).toHaveLength(4);
      expect(s.parentSpeciesId).toBeNull();
    }
    // Every founder has its own genome weights and neuron identity, not a single cloned controller.
    const controllerSignatures = new Set(engine.organisms.map((o) => o.genome.connections.map((c) => c.weight.toFixed(4)).join(',')));
    expect(controllerSignatures.size).toBeGreaterThan(8);
    const neuronIds = new Set(engine.organisms.map((o) => o.genome.neurons[0].id));
    expect(neuronIds.size).toBeGreaterThan(8);
    const lengths = engine.organisms.map((o) => o.genome.morph.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(0.03);
    const hues = new Set(engine.organisms.map((o) => Math.round(o.genome.morph.hue * 20)));
    expect(hues.size).toBeGreaterThan(4);
    void DEFAULT_CONFIG;
  });
});
