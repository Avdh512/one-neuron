import { describe, expect, test } from 'vitest';
import { NeuralNetwork } from '../ai/neural';
import { Genome } from '../ai/genome';
import { InnovationRegistry } from '../ai/innovation';
import { createFounderGenome, cloneGenome } from '../ai/genome';
import { RNG } from '../core/rng';
import { DEFAULT_CONFIG } from '../core/config';
import { mutateGenome } from '../ai/mutation';

function handcraftedGenome(): Genome {
  return {
    id: 'G-TEST',
    neurons: [{ id: 1000, activation: 0, bias: 0.5 }],
    connections: [
      { innov: 1, from: 0, to: 1000, weight: 2.0 }, // foodProx -> neuron
      { innov: 2, from: 4, to: 1000, weight: -1.0 }, // energy -> neuron
      { innov: 3, from: 1000, to: 100, weight: 1.5 }, // neuron -> forward
      { innov: 4, from: 1000, to: 101, weight: -0.5 }, // neuron -> turn
    ],
    outputBias: [0.8, 0, 0, 0, 0, 0, 0],
    morph: { length: 0.2, width: 0.2, height: 0.17, density: 80, hue: 0.4, appendages: [] },
  };
}

describe('neural network', () => {
  test('a single neuron computes its activation and drives actuator outputs', () => {
    const net = new NeuralNetwork(handcraftedGenome());
    const sensors = new Array(20).fill(0);
    sensors[0] = 0.5;
    sensors[4] = 0.25;
    const out = net.step(sensors);
    const activation = Math.tanh(0.5 + 2.0 * 0.5 - 1.0 * 0.25);
    expect(net.activations[0]).toBeCloseTo(activation, 10);
    expect(out[0]).toBeCloseTo(Math.tanh(0.8 + 1.5 * activation), 10);
    expect(out[1]).toBeCloseTo(Math.tanh(-0.5 * activation), 10);
    // One computational neuron, two output devices driven by it.
    expect(net.neuronIds).toHaveLength(1);
  });

  test('signals propagate through multiple connections and direct sensor-to-actuator paths', () => {
    const g = handcraftedGenome();
    g.connections.push({ innov: 5, from: 7, to: 102, weight: 1.2 }); // groundContact -> jump
    g.outputBias[2] = 0.1;
    const net = new NeuralNetwork(g);
    const sensors = new Array(20).fill(0);
    sensors[0] = 0.5;
    sensors[4] = 0.25;
    sensors[7] = 1.0;
    const out = net.step(sensors);
    const forwardWithFoodSignal = out[0];
    const jumpOutput = out[2];
    expect(jumpOutput).toBeCloseTo(Math.tanh(0.1 + 1.2), 10);
    // Changing an input changes the output through two hops (sensor -> neuron -> actuator).
    const sensors2 = sensors.slice();
    sensors2[0] = 0.0;
    const out2 = net.step(sensors2);
    expect(out2[0]).not.toBeCloseTo(forwardWithFoodSignal, 3);
  });

  test('recurrent weights and learned weights stay separate from inherited weights', () => {
    const g = handcraftedGenome();
    const net = new NeuralNetwork(g);
    const sensors = new Array(20).fill(0.2);
    net.step(sensors);
    const inheritedBefore = Array.from(net.inheritedWeights);
    // Reward-modulated learning updates the phenotype weights, not the inherited copy.
    net.learn(1, 0.001);
    for (let i = 0; i < 10; i++) {
      net.step(sensors);
      net.learn(0.8, 0.001);
    }
    expect(Array.from(net.inheritedWeights)).toEqual(inheritedBefore);
    const changed = Array.from(net.weights).some((w, i) => Math.abs(w - inheritedBefore[i]) > 1e-9);
    expect(changed).toBe(true);
    expect(net.maxLearnDelta).toBeGreaterThan(0);
  });
});

describe('mutation operators', () => {
  test('weight mutations change neural weights while preserving topology', () => {
    const reg = new InnovationRegistry();
    const genome = createFounderGenome(reg, new RNG(7), 'G-M');
    const original = cloneGenome(genome);
    const cfg = {
      ...DEFAULT_CONFIG,
      mutationRate: 1,
      weightMutationRate: 1,
      weightPerturbChance: 1,
      weightStep: 0.8,
      addConnectionRate: 0,
      addNeuronRate: 0,
      deleteConnectionRate: 0,
      activationMutationRate: 0,
      morphMutationRate: 0,
      appendageAddRate: 0,
      appendageDeleteRate: 0,
      biasMutationRate: 0,
    };
    mutateGenome(genome, reg, new RNG(99), cfg);
    expect(genome.connections.length).toBe(original.connections.length);
    expect(genome.neurons.length).toBe(original.neurons.length);
    const changed = genome.connections.some((c, i) => Math.abs(c.weight - original.connections[i].weight) > 1e-9);
    expect(changed).toBe(true);
  });

  test('structural add-neuron mutation splits a connection with a new neuron gene', () => {
    const reg = new InnovationRegistry();
    const genome = createFounderGenome(reg, new RNG(11), 'G-S');
    const beforeNeurons = genome.neurons.length;
    const beforeConns = genome.connections.length;
    const cfg = {
      ...DEFAULT_CONFIG,
      mutationRate: 1,
      weightMutationRate: 0,
      biasMutationRate: 0,
      addConnectionRate: 0,
      addNeuronRate: 1,
      deleteConnectionRate: 0,
      activationMutationRate: 0,
      morphMutationRate: 0,
      appendageAddRate: 0,
      appendageDeleteRate: 0,
    };
    mutateGenome(genome, reg, new RNG(123), cfg);
    expect(beforeNeurons).toBe(1);
    expect(genome.neurons.length).toBe(beforeNeurons + 1);
    expect(genome.connections.length).toBe(beforeConns + 1);
    const newNeuron = genome.neurons[genome.neurons.length - 1];
    expect(genome.connections.some((c) => c.to === newNeuron.id)).toBe(true);
    expect(genome.connections.some((c) => c.from === newNeuron.id)).toBe(true);
    // Every connection still refers to valid nodes.
    const ids = new Set(genome.neurons.map((n) => n.id));
    for (const c of genome.connections) {
      expect(c.from < 100 || ids.has(c.from)).toBe(true);
      expect((c.to >= 100 && c.to < 107) || ids.has(c.to)).toBe(true);
    }
  });

  test('structural add-connection mutation increases connection count without adding neurons', () => {
    const reg = new InnovationRegistry();
    const genome = createFounderGenome(reg, new RNG(13), 'G-C');
    const beforeConns = genome.connections.length;
    const cfg = {
      ...DEFAULT_CONFIG,
      mutationRate: 1,
      weightMutationRate: 0,
      biasMutationRate: 0,
      addConnectionRate: 1,
      addNeuronRate: 0,
      deleteConnectionRate: 0,
      activationMutationRate: 0,
      morphMutationRate: 0,
      appendageAddRate: 0,
      appendageDeleteRate: 0,
    };
    mutateGenome(genome, reg, new RNG(5), cfg);
    expect(genome.neurons.length).toBe(1);
    expect(genome.connections.length).toBe(beforeConns + 1);
  });
});
