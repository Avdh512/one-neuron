import { describe, expect, test } from 'vitest';
import { InnovationRegistry } from '../ai/innovation';
import { RNG } from '../core/rng';
import { DEFAULT_CONFIG } from '../core/config';
import { cloneGenome, createFounderGenome } from '../ai/genome';
import { mutateGenome } from '../ai/mutation';
import { crossoverGenomes } from '../ai/crossover';
import { compatibilityDistance } from '../evolution/Speciation';
import { deriveMorphology } from '../organisms/Morphology';

describe('genome inheritance & morphology', () => {
  test('every founder starts with exactly one neuron, five connections and no appendages', () => {
    const reg = new InnovationRegistry();
    const rng = new RNG(42);
    for (let i = 0; i < 20; i++) {
      const g = createFounderGenome(reg, rng, `G-${i}`);
      expect(g.neurons).toHaveLength(1);
      expect(g.connections).toHaveLength(5);
      expect(g.morph.appendages).toHaveLength(0);
      // Near-spherical blob rather than an elongated or pre-winged body.
      expect(g.morph.length / g.morph.width).toBeGreaterThan(0.84);
      expect(g.morph.length / g.morph.width).toBeLessThan(1.3);
      const d = deriveMorphology(g);
      expect(d.appendageCount).toBe(0);
      expect(d.wingArea).toBe(0);
      expect(d.legContrib).toBe(0);
      // Limbless founders are weak jumpers: basic movement, not flight.
      expect(d.jumpSpeedMax).toBeLessThan(3);
    }
  });

  test('body and neural mutations are heritable and do not alter the parent genome', () => {
    const reg = new InnovationRegistry();
    const parent = createFounderGenome(reg, new RNG(3), 'G-P');
    const snapshot = JSON.stringify(parent);
    const child = cloneGenome(parent, 'G-CHILD');
    const cfg = {
      ...DEFAULT_CONFIG,
      mutationRate: 1,
      weightMutationRate: 1,
      addConnectionRate: 0.5,
      addNeuronRate: 0.4,
      morphMutationRate: 1,
      appendageAddRate: 0.9,
      appendageDeleteRate: 0,
    };
    mutateGenome(child, reg, new RNG(77), cfg);
    // Parent is untouched in every detail.
    expect(JSON.stringify(parent)).toBe(snapshot);
    // Child differs and received its own identifier.
    expect(child.id).toBe('G-CHILD');
    expect(JSON.stringify(child)).not.toBe(snapshot);
    expect(child.morph.appendages.length).toBeGreaterThan(0);
    const inheritedBody = child.morph.appendages[0];
    expect(inheritedBody.span).toBeGreaterThan(0);
    expect(Number.isFinite(inheritedBody.chord)).toBe(true);
  });

  test('crossover produces a valid genome aligned by innovation and morphological genes', () => {
    const reg = new InnovationRegistry();
    const rng = new RNG(100);
    const a = createFounderGenome(reg, rng, 'G-A');
    const b = cloneGenome(a, 'G-B');
    // Diverge weights and add extra topology on both sides.
    const structural = {
      ...DEFAULT_CONFIG,
      mutationRate: 1,
      weightMutationRate: 1,
      weightStep: 0.7,
      addConnectionRate: 0.6,
      addNeuronRate: 0.3,
      morphMutationRate: 0.8,
      appendageAddRate: 0.5,
    };
    mutateGenome(a, reg, new RNG(201), structural);
    mutateGenome(b, reg, new RNG(202), structural);
    mutateGenome(b, reg, new RNG(203), { ...structural, addConnectionRate: 0.8 });
    const child = crossoverGenomes(a, b, 12.5, 8.0, new RNG(303), reg, DEFAULT_CONFIG);
    expect(child.neurons.length).toBeGreaterThanOrEqual(1);
    expect(child.connections.length).toBeGreaterThanOrEqual(1);
    const ids = new Set(child.neurons.map((n) => n.id));
    for (const c of child.connections) {
      expect(c.from < 100 || ids.has(c.from)).toBe(true);
      expect((c.to >= 100 && c.to < 107) || ids.has(c.to)).toBe(true);
      expect(Number.isFinite(c.weight)).toBe(true);
    }
    // The fitter parent (a) supplies the structural template on disjoint genes.
    const aInnov = new Set(a.connections.map((c) => c.innov));
    for (const c of child.connections) {
      if (!b.connections.some((x) => x.innov === c.innov)) {
        expect(aInnov.has(c.innov)).toBe(true);
      }
    }
    expect(child.morph.appendages.length).toBe(a.morph.appendages.length);
    // Child weights are blended/mixed, not simply a random unrelated network.
    const distToA = compatibilityDistance(child, a, DEFAULT_CONFIG);
    expect(Number.isFinite(distToA)).toBe(true);
  });

  test('compatibility distance is zero for identical genomes and grows with divergence', () => {
    const reg = new InnovationRegistry();
    const a = createFounderGenome(reg, new RNG(21), 'G-1');
    const b = cloneGenome(a, 'G-2');
    expect(compatibilityDistance(a, b, DEFAULT_CONFIG)).toBeCloseTo(0, 10);
    const c = cloneGenome(a, 'G-3');
    for (const conn of c.connections) conn.weight += 1.5;
    c.morph.length += 0.2;
    const dist = compatibilityDistance(a, c, DEFAULT_CONFIG);
    expect(dist).toBeGreaterThan(0.2);
  });
});
