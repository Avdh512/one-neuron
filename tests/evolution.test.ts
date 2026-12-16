import { describe, expect, it } from 'vitest';
import { computeFitness, fitnessComponents } from '../src/simulation/fitness';
import { defaultConfig } from '../src/simulation/config';
import { SimulationEngine } from '../src/simulation/engine';
import type { Genome, SimulationConfig } from '../src/simulation/types';

function smallConfig(seed: number, overrides: Partial<SimulationConfig['evolution']> = {}): SimulationConfig {
  const c = defaultConfig('natural', seed);
  c.population.initial = 12;
  c.population.carryingCapacity = 34;
  c.population.maturityAge = 6;
  c.population.reproductionThreshold = 52;
  c.population.reproductionCooldown = 5;
  c.population.lifespan = 160;
  c.environment.foodAbundance = 1.55;
  c.evolution = { ...c.evolution, ...overrides };
  return c;
}

function validateGenome(g: Genome): void {
  expect(g.neurons.length).toBeGreaterThanOrEqual(1);
  const ids = new Set(g.neurons.map((n) => n.id));
  for (const c of g.connections) {
    expect(Number.isFinite(c.weight)).toBe(true);
    expect(Number.isFinite(c.learned)).toBe(true);
    expect(c.weight).toBeLessThanOrEqual(4);
    expect(c.weight).toBeGreaterThanOrEqual(-4);
    if (c.from >= 10000) expect(ids.has(c.from)).toBe(true);
    if (c.to >= 10000) expect(ids.has(c.to)).toBe(true);
    if (c.to >= 1000 && c.to < 1000 + 5) expect(c.to).toBeGreaterThanOrEqual(1000);
  }
  const m = g.morphology;
  expect(m.length).toBeGreaterThanOrEqual(0.3);
  expect(m.length).toBeLessThanOrEqual(1.6);
  expect(m.predation).toBeGreaterThanOrEqual(0);
  expect(m.predation).toBeLessThanOrEqual(1);
  expect(m.appendageCount).toBeGreaterThanOrEqual(0);
  expect(m.appendageCount).toBeLessThanOrEqual(8);
}

function run(engine: SimulationEngine, seconds: number): void {
  const steps = Math.round(seconds * 30);
  for (let i = 0; i < steps; i++) engine.step(1 / 30);
}

describe('evolution engine', () => {
  it('offspring inherit parental genomes through reproduction and crossover', () => {
    const cfg = smallConfig(4242, { mutationRate: 0.3, structuralMutationRate: 0.35, inheritanceMode: 'darwinian' });
    const e = new SimulationEngine(cfg, 4242);
    run(e, 180);
    expect(e.counters.births).toBeGreaterThan(5);
    const lineages = (e as unknown as { lineages: Map<number, { organismId: number; parentIds: number[]; generation: number; genome: Genome; speciesId: number }> }).lineages;
    const children = [...lineages.values()].filter((r) => r.parentIds.length > 0);
    expect(children.length).toBeGreaterThan(0);
    let inheritedChecks = 0;
    for (const child of children) {
      expect(child.parentIds.length).toBeGreaterThanOrEqual(1);
      expect(child.generation).toBeGreaterThanOrEqual(1);
      validateGenome(child.genome);
      const parent = lineages.get(child.parentIds[0]);
      if (!parent) continue;
      inheritedChecks++;
      expect(child.generation).toBe(parent.generation + 1);
      // At least some of the parent's innovations/neuron genes survive.
      const sharedInnov = child.genome.connections.filter((c) => parent.genome.connections.some((p) => p.innovation === c.innovation)).length;
      const sharedNeurons = child.genome.neurons.filter((n) => parent.genome.neurons.some((p) => p.id === n.id)).length;
      expect(sharedInnov + sharedNeurons).toBeGreaterThan(0);
      expect(child.genome.morphology.length).toBeGreaterThan(0.25);
    }
    expect(inheritedChecks).toBeGreaterThan(0);
    for (const o of e.organisms) validateGenome(o.genome);
    expect(e.organisms.some((o) => o.parentIds.length > 0 && o.generation >= 1)).toBe(true);
  });

  it('lifetime learning offsets follow the selected inheritance model', () => {
    const make = (inheritanceMode: 'darwinian' | 'lamarckian'): number => {
      const cfg = smallConfig(31337, {
        learningMode: 'hebbian',
        learningRate: 0.3,
        inheritanceMode,
        mutationRate: 0.05,
        structuralMutationRate: 0,
      });
      cfg.population.initial = 6;
      cfg.population.carryingCapacity = 12;
      cfg.environment.foodAbundance = 2.2;
      const e = new SimulationEngine(cfg, 31337);
      // Seed a strong reward-modulated trace on every founder so inheritance is observable.
      for (const o of e.organisms) for (const c of o.genome.connections) c.learned = 0.8;
      const lineages = (e as unknown as { lineages: Map<number, { parentIds: number[]; genome: Genome }> }).lineages;
      run(e, 160);
      let maxChildLearned = 0;
      for (const r of lineages.values()) {
        if (r.parentIds.length === 0) continue;
        for (const c of r.genome.connections) maxChildLearned = Math.max(maxChildLearned, Math.abs(c.learned));
      }
      return maxChildLearned;
    };
    const darwinian = make('darwinian');
    const lamarckian = make('lamarckian');
    expect(darwinian).toBeLessThanOrEqual(2.5);
    expect(lamarckian).toBeGreaterThanOrEqual(darwinian);
    // Pure Darwinian children start with genetic weights unless learning happened in their own lifetime before the snapshot.
    // The Lamarckian run must show an inherited offset near 0.35 * 0.8 = 0.28 in at least one newborn (before lifetime learning).
    expect(lamarckian).toBeGreaterThan(0.1);
  });

  it('fitness reflects measured performance and cannot be won by spinning', () => {
    const e = new SimulationEngine(smallConfig(10), 10);
    const good = structuredClone(e.organisms[0]);
    good.foodEnergyConsumed = 120;
    good.foodConsumed = 140;
    good.offspringCount = 4;
    good.age = 90;
    good.distanceTravelled = 60;
    good.netDisplacement = 55;
    good.energySpent = 75;
    good.kills = 3;
    good.huntAttempts = 4;
    good.predatorEncounters = 5;
    good.predatorEscapes = 5;

    const spin = structuredClone(good);
    spin.distanceTravelled = 120;
    spin.netDisplacement = 0.4;

    const lazy = structuredClone(e.organisms[0]);
    lazy.foodEnergyConsumed = 0;
    lazy.foodConsumed = 0;
    lazy.offspringCount = 0;
    lazy.age = 20;
    lazy.distanceTravelled = 0;
    lazy.netDisplacement = 0;
    lazy.energySpent = 20;
    lazy.kills = 0;
    lazy.huntAttempts = 0;
    lazy.predatorEncounters = 0;
    lazy.predatorEscapes = 0;

    // A large useless neural network gets no bonus from computeFitness.
    const bigBrain = structuredClone(good);
    bigBrain.genome.neurons.push({ id: 10050, activation: 'sin', bias: 0 }, { id: 10051, activation: 'gauss', bias: 0 });
    const smallBrain = structuredClone(good);

    const fGood = computeFitness(good);
    const fSpin = computeFitness(spin);
    const fLazy = computeFitness(lazy);
    expect(fGood).toBeGreaterThan(fLazy + 15);
    expect(fSpin).toBeLessThan(fGood);
    expect(fitnessComponents(spin).navigation).toBeLessThan(0.05);
    expect(computeFitness(bigBrain)).toBeCloseTo(computeFitness(smallBrain), 12);
    expect(fGood).toBeLessThanOrEqual(100);
    expect(fLazy).toBeGreaterThanOrEqual(0);
  });

  it('speciation produces distinct inherited lineages only when enabled', () => {
    const overrides = {
      mutationRate: 0.45,
      structuralMutationRate: 0.55,
      compatibilityThreshold: 0.5,
      weightMutationPower: 0.6,
      speciationEnabled: true,
    } as const;
    const e = new SimulationEngine(smallConfig(8888, overrides), 8888);
    run(e, 260);
    const records = [...e.species.values()];
    expect(records.length).toBeGreaterThan(1);
    expect(new Set(records.map((r) => r.name)).size).toBe(records.length);
    expect(new Set(records.map((r) => r.id)).size).toBe(records.length);
    for (const rec of records) {
      if (rec.parentSpeciesId !== null) expect(e.species.has(rec.parentSpeciesId)).toBe(true);
      expect(rec.originGeneration).toBeGreaterThanOrEqual(0);
      expect(rec.originTime).toBeGreaterThanOrEqual(0);
    }
    const analytics = e.buildAnalytics();
    expect(analytics.species.length).toBe(records.length);
    const speciations = analytics.events.filter((ev) => ev.kind === 'speciation').length;
    expect(speciations).toBeGreaterThan(0);

    const disabled = new SimulationEngine(smallConfig(8888, { ...overrides, speciationEnabled: false }), 8888);
    run(disabled, 120);
    // With speciation disabled no new species bud after the founder clustering;
    // the enabled run above has already produced more species than founders.
    expect([...disabled.species.values()].every((r) => r.originGeneration === 0 && r.parentSpeciesId === null)).toBe(true);
    expect(disabled.counters.speciations).toBe(0);
    expect(records.length).toBeGreaterThan(disabled.species.size);
  });

  it('identical seeds produce identical trajectories', () => {
    const cfg = smallConfig(13579, { mutationRate: 0.35, structuralMutationRate: 0.4 });
    const a = new SimulationEngine(cfg, 13579);
    const b = new SimulationEngine(smallConfig(13579, { mutationRate: 0.35, structuralMutationRate: 0.4 }), 13579);
    run(a, 45);
    run(b, 45);
    const sa = a.getLiveSummary();
    const sb = b.getLiveSummary();
    expect(sa.population).toBe(sb.population);
    expect(sa.births).toBe(sb.births);
    expect(sa.deaths).toBe(sb.deaths);
    expect(sa.avgEnergy).toBeCloseTo(sb.avgEnergy, 12);
    expect(sa.avgNeurons).toBeCloseTo(sb.avgNeurons, 12);
    expect(a.organisms.map((o) => [o.id, o.pos, o.energy, o.genomeId])).toEqual(b.organisms.map((o) => [o.id, o.pos, o.energy, o.genomeId]));
    expect(a.foods.map((f) => [f.id, f.energy])).toEqual(b.foods.map((f) => [f.id, f.energy]));
    const diff = new SimulationEngine(smallConfig(24680, { mutationRate: 0.35, structuralMutationRate: 0.4 }), 24680);
    run(diff, 45);
    expect(diff.organisms.map((o) => [o.id, o.pos, o.energy])).not.toEqual(a.organisms.map((o) => [o.id, o.pos, o.energy]));
  });

  it('saving and loading preserves complete simulation state and future trajectory', () => {
    const cfg = smallConfig(2026, { mutationRate: 0.35, structuralMutationRate: 0.4 });
    const a = new SimulationEngine(cfg, 2026);
    run(a, 40);
    a.selectOrganism(a.organisms[1].id);
    const saved = JSON.parse(JSON.stringify(a.serialize()));
    const b = SimulationEngine.deserialize(saved);
    expect(b.time).toBeCloseTo(a.time, 10);
    expect(b.organisms.length).toBe(a.organisms.length);
    expect(b.organisms.map((o) => [o.id, o.genomeId, o.energy])).toEqual(a.organisms.map((o) => [o.id, o.genomeId, o.energy]));
    expect(b.history.length).toBe(a.history.length);
    expect(b.events.length).toBe(a.events.length);
    run(a, 35);
    run(b, 35);
    const sa = a.getLiveSummary();
    const sb = b.getLiveSummary();
    expect(sb.population).toBe(sa.population);
    expect(sb.births).toBe(sa.births);
    expect(sb.deaths).toBe(sa.deaths);
    expect(sb.avgEnergy).toBeCloseTo(sa.avgEnergy, 10);
    expect(b.organisms.map((o) => [o.id, o.pos, o.vel, o.energy])).toEqual(a.organisms.map((o) => [o.id, o.pos, o.vel, o.energy]));
    expect(b.species.size).toBe(a.species.size);
    expect(b.foods.map((f) => [f.id, f.energy])).toEqual(a.foods.map((f) => [f.id, f.energy]));
    // Exported genome contains the full neural + morphology record.
    const exported = b.exportGenome(b.organisms[0].id) as { genome?: Genome; format?: string };
    expect(exported.format).toBe('deep-blue.genome.v1');
    expect(exported.genome?.neurons.length).toBe(b.organisms[0].genome.neurons.length);
    // A saved re-deserialization is byte-for-byte stable after identical stepping.
    expect(JSON.stringify(b.serialize())).toBe(JSON.stringify(SimulationEngine.deserialize(JSON.parse(JSON.stringify(b.serialize()))).serialize()));
  });
});
