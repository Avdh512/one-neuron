import { NEURON_NODE_MIN } from './constants';

/**
 * Historical markings for structural mutations. Innovations are keyed by
 * (from, to) so independent lineages that discover the same connection are
 * aligned during crossover.
 */
export class InnovationRegistry {
  private nextInnov = 1;
  private nextNeuronId = NEURON_NODE_MIN;
  private map = new Map<string, number>();

  getInnov(from: number, to: number): number {
    const key = `${from}>${to}`;
    const existing = this.map.get(key);
    if (existing !== undefined) return existing;
    const id = this.nextInnov++;
    this.map.set(key, id);
    return id;
  }

  hasInnov(from: number, to: number): boolean {
    return this.map.has(`${from}>${to}`);
  }

  newNeuronId(): number {
    return this.nextNeuronId++;
  }

  toJSON(): { nextInnov: number; nextNeuronId: number; map: Array<[string, number]> } {
    return { nextInnov: this.nextInnov, nextNeuronId: this.nextNeuronId, map: Array.from(this.map.entries()) };
  }

  static fromJSON(data: { nextInnov: number; nextNeuronId: number; map: Array<[string, number]> }): InnovationRegistry {
    const reg = new InnovationRegistry();
    reg.nextInnov = data.nextInnov;
    reg.nextNeuronId = data.nextNeuronId;
    reg.map = new Map(data.map);
    return reg;
  }
}
