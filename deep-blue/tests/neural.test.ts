import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import {
  cloneGenome,
  compatibilityDistance,
  createInitialGenome,
  crossoverGenomes,
  mutateGenome,
} from '../src/ai/genome';
import type { InnovationPool } from '../src/ai/genome';
import { createRuntime, evaluateNetwork } from '../src/ai/neuralNetwork';
import { INITIAL_INNOVATION } from '../src/ai/genome';
import { baseMorphology } from '../src/simulation/morphology';
import { OUTPUTS, SENSORS, SENSOR_INDEX, isHiddenNode, isInputNode, isOutputNode, mapOutput } from '../src/simulation/sensors';
import type { Genome } from '../src/simulation/types';

function pool(v = INITIAL_INNOVATION.poolStart): InnovationPool {
  return { value: v, registry: {} };
}

function validateGenome(g: Genome): void {
  expect(g.neurons.length).toBeGreaterThanOrEqual(1);
  const hidden = new Set(g.neurons.map((n) => n.id));
  const innovs = new Set<number>();
  for (const n of g.neurons) {
    expect(Number.isFinite(n.bias)).toBe(true);
    expect(n.id).toBeGreaterThanOrEqual(10000);
    expect(hidden.has(n.id)).toBe(true);
  }
  for (const c of g.connections) {
    expect(Number.isFinite(c.weight)).toBe(true);
    expect(Number.isFinite(c.learned)).toBe(true);
    expect(innovs.has(c.innovation)).toBe(false);
    innovs.add(c.innovation);
    expect(isInputNode(c.from) || isHiddenNode(c.from)).toBe(true);
    expect(isOutputNode(c.to) || isHiddenNode(c.to)).toBe(true);
    if (isHiddenNode(c.from)) expect(hidden.has(c.from)).toBe(true);
    if (isHiddenNode(c.to)) expect(hidden.has(c.to)).toBe(true);
  }
  for (const [k, v] of Object.entries(g.morphology)) {
    if (k !== 'sensors') expect(Number.isFinite(v as number)).toBe(true);
  }
}

describe('neural system', () => {
  it('starts with exactly one computational neuron and six core sensory connections', () => {
    const g = createInitialGenome(1, new RNG(1), pool(), baseMorphology());
    expect(g.neurons).toHaveLength(1);
    expect(g.connections).toHaveLength(11); // 6 core inputs + 5 outputs
    expect(g.connections.filter((c) => isInputNode(c.from))).toHaveLength(6);
    expect(g.connections.filter((c) => isOutputNode(c.to))).toHaveLength(5);
    validateGenome(g);
  });

  it('a single neuron computes its output exactly', () => {
    const rng = new RNG(42);
    const g = createInitialGenome(7, rng, pool(), baseMorphology());
    const rt = createRuntime(g);
    const inputs = new Array<number>(SENSORS.length).fill(0);
    inputs[SENSOR_INDEX.energy] = 0.4;
    inputs[SENSOR_INDEX.foodForward] = 0.9;
    inputs[SENSOR_INDEX.foodLateral] = -0.3;
    inputs[SENSOR_INDEX.foodVertical] = 0.2;
    inputs[SENSOR_INDEX.foodProximity] = 0.65;
    inputs[SENSOR_INDEX.groundProximity] = 0.1;
    rt.inputs = inputs;
    evaluateNetwork(g, rt, 1 / 30, false);
    // Manual expectation for one neuron: bias + Σ(w_in * input), tanh, then linear projections.
    const n = g.neurons[0];
    let drive = n.bias;
    for (const c of g.connections) if (isInputNode(c.from)) drive += c.weight * inputs[c.from - 100];
    const hidden = Math.tanh(drive);
    expect(rt.hidden[0]).toBeCloseTo(hidden, 10);
    for (let o = 0; o < OUTPUTS.length; o++) {
      const con = g.connections.find((c) => c.to === 1000 + o)!;
      const raw = con.weight * hidden;
      expect(rt.rawOutputs[o]).toBeCloseTo(raw, 10);
      expect(rt.outputs[o]).toBeCloseTo(mapOutput(o, raw), 10);
    }
    expect(rt.outputs[0]).toBeGreaterThanOrEqual(0);
    expect(rt.outputs[0]).toBeLessThanOrEqual(1);
  });

  it('signals propagate through hidden neurons and recurrent edges use the previous step', () => {
    const g = createInitialGenome(2, new RNG(3), pool(), baseMorphology());
    const h1 = g.neurons[0];
    const h2 = { id: 10001, activation: 'tanh' as const, bias: 0.05 };
    g.neurons.push(h2);
    h1.bias = 0.2;
    h2.bias = -0.1;
    g.connections = g.connections.filter((c) => c.from !== h1.id && c.to !== 1000);
    g.connections.push({ innovation: 501, from: h1.id, to: h2.id, weight: 0.9, enabled: true, learned: 0 });
    g.connections.push({ innovation: 502, from: h2.id, to: 1000, weight: 1.2, enabled: true, learned: 0 });
    const rt = createRuntime(g);
    evaluateNetwork(g, rt, 1 / 30, false);
    expect(rt.hidden[0]).toBeCloseTo(Math.tanh(h1.bias), 10);
    expect(rt.hidden[1]).toBeCloseTo(Math.tanh(h2.bias), 10); // recurrent edge sees previous value 0
    expect(rt.rawOutputs[0]).toBeCloseTo(1.2 * rt.hidden[1], 10);
    evaluateNetwork(g, rt, 1 / 30, false);
    const expectedH2 = Math.tanh(h2.bias + 0.9 * rt.hidden[0]);
    expect(rt.hidden[1]).toBeCloseTo(expectedH2, 10);
    expect(rt.rawOutputs[0]).toBeCloseTo(1.2 * expectedH2, 10);
    expect(rt.hidden[1]).not.toBeCloseTo(Math.tanh(h2.bias), 3);
  });

  it('weight mutations change weights while keeping every gene valid', () => {
    const rng = new RNG(8);
    const p = pool();
    const parent = createInitialGenome(3, rng, p, baseMorphology());
    const before = parent.connections.map((c) => c.weight);
    const { genome, notes } = mutateGenome(parent, rng, { mutationRate: 1, structuralMutationRate: 0, weightMutationPower: 0.5 }, p);
    expect(notes.length).toBeGreaterThan(0);
    expect(genome.connections.some((c, i) => c.weight !== before[i] || Math.abs(c.weight - before[i]) > 1e-9)).toBe(true);
    expect(genome.mutationCount).toBe(1);
    validateGenome(genome);
  });

  it('structural mutations can add neurons, add connections, delete neurons and toggle senses', () => {
    const rng = new RNG(99);
    const p = pool();
    let g = createInitialGenome(4, rng, p, baseMorphology());
    let added = 0;
    let removed = 0;
    let addedCon = 0;
    let sense = 0;
    for (let i = 0; i < 500 && (added === 0 || removed === 0 || addedCon === 0 || sense === 0); i++) {
      const r = mutateGenome(g, rng, { mutationRate: 0.2, structuralMutationRate: 1, weightMutationPower: 0.4 }, p);
      g = r.genome;
      validateGenome(g);
      for (const n of r.notes) {
        if (n.startsWith('Added neuron')) added++;
        if (n.startsWith('Removed neuron')) removed++;
        if (n.startsWith('New connection')) addedCon++;
        if (n.startsWith('Evolved sensor')) sense++;
      }
      expect(g.neurons.length).toBeLessThanOrEqual(24);
      if (g.neurons.length === 1 && i > 200) {
        // Keep the loop moving if deletions reduce the chain back to one cell.
      }
    }
    expect(added).toBeGreaterThan(0);
    expect(removed).toBeGreaterThan(0);
    expect(addedCon).toBeGreaterThan(0);
    expect(sense).toBeGreaterThan(0);
  });

  it('genomes survive JSON serialization and crossover', () => {
    const rng = new RNG(123);
    const p = pool();
    let a = createInitialGenome(10, rng, p, baseMorphology());
    let b = createInitialGenome(11, rng, p, baseMorphology());
    for (let i = 0; i < 14; i++) {
      a = mutateGenome(a, rng, { mutationRate: 0.8, structuralMutationRate: 0.9, weightMutationPower: 0.5 }, p).genome;
      b = mutateGenome(b, rng, { mutationRate: 0.8, structuralMutationRate: 0.9, weightMutationPower: 0.5 }, p).genome;
    }
    const round = JSON.parse(JSON.stringify(a)) as Genome;
    expect(round).toEqual(a);
    const child = crossoverGenomes(a, b, true, rng, 12);
    expect(child.id).toBe(12);
    validateGenome(child);
    expect(child.neurons.length).toBeGreaterThanOrEqual(1);
    expect(child.connections.every((c) => a.connections.some((x) => x.innovation === c.innovation) || c.enabled === false)).toBe(true);
    // Child must not contain genes from the non-fitter parent under a novel innovation.
    const aInnov = new Set(a.connections.map((c) => c.innovation));
    expect(child.connections.every((c) => aInnov.has(c.innovation))).toBe(true);
    expect(compatibilityDistance(a, cloneGenome(a))).toBeCloseTo(0, 12);
    expect(compatibilityDistance(a, child)).toBeGreaterThan(0);
  });
});
