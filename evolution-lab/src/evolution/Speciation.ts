import type { SimConfig } from '../core/config';
import { Genome, MAX_APPENDAGE_PAIRS } from '../ai/genome';

/**
 * Compatibility distance between two genomes. Neural topology/weights and
 * morphology both contribute; neuron count itself is never a fitness signal.
 */
export function compatibilityDistance(a: Genome, b: Genome, cfg: SimConfig): number {
  const mapA = new Map<number, number>();
  const mapB = new Map<number, number>();
  for (const c of a.connections) mapA.set(c.innov, c.weight);
  for (const c of b.connections) mapB.set(c.innov, c.weight);

  let matching = 0;
  let disjoint = 0;
  let excess = 0;
  let weightDiff = 0;
  const maxA = a.connections.reduce((m, c) => Math.max(m, c.innov), 0);
  const maxB = b.connections.reduce((m, c) => Math.max(m, c.innov), 0);

  for (const [innov, wa] of mapA) {
    const wb = mapB.get(innov);
    if (wb !== undefined) {
      matching++;
      weightDiff += Math.abs(wa - wb);
    } else if (innov > maxB) {
      excess++;
    } else {
      disjoint++;
    }
  }
  for (const innov of mapB.keys()) {
    if (mapA.has(innov)) continue;
    if (innov > maxA) excess++;
    else disjoint++;
  }
  const n = Math.max(1, Math.max(a.connections.length, b.connections.length));
  const weightTerm = matching > 0 ? weightDiff / matching : 0;
  let neural = cfg.cExcess * (excess / n) + cfg.cDisjoint * (disjoint / n) + cfg.cWeight * weightTerm;

  // Activation & bias differences on shared neurons.
  const neuronA = new Map(a.neurons.map((x) => [x.id, x]));
  let sharedNeurons = 0;
  let neuronDiff = 0;
  for (const nb of b.neurons) {
    const na = neuronA.get(nb.id);
    if (!na) continue;
    sharedNeurons++;
    neuronDiff += Math.abs(na.bias - nb.bias) * 0.25 + (na.activation !== nb.activation ? 0.35 : 0);
  }
  if (sharedNeurons > 0) neural += (neuronDiff / sharedNeurons) * cfg.cWeight * 0.5;

  // Actuator readout bias differences.
  let biasDiff = 0;
  const biasCount = Math.max(a.outputBias.length, b.outputBias.length, 1);
  for (let i = 0; i < biasCount; i++) biasDiff += Math.abs((a.outputBias[i] ?? 0) - (b.outputBias[i] ?? 0));
  neural += (biasDiff / biasCount) * cfg.cWeight * 0.25;

  // Morphology.
  const ma = a.morph;
  const mb = b.morph;
  let morphSum =
    Math.abs(ma.length - mb.length) / 0.6 +
    Math.abs(ma.width - mb.width) / 0.45 +
    Math.abs(ma.height - mb.height) / 0.4 +
    Math.abs(ma.density - mb.density) / 180 +
    Math.abs(ma.appendages.length - mb.appendages.length) * 0.35;
  const sharedPairs = Math.min(ma.appendages.length, mb.appendages.length);
  for (let i = 0; i < sharedPairs; i++) {
    const x = ma.appendages[i];
    const y = mb.appendages[i];
    morphSum +=
      0.4 *
      (Math.abs(x.span - y.span) / 1.2 +
        Math.abs(x.chord - y.chord) / 0.9 +
        Math.abs(x.restAngle - y.restAngle) / 1.5 +
        Math.abs(x.posT - y.posT) / 0.6 +
        Math.abs(x.flex - y.flex) +
        Math.abs(x.flapAmp - y.flapAmp) +
        Math.abs(x.flapFreq - y.flapFreq) / 7 +
        Math.abs(x.basePitch - y.basePitch) / 0.6 +
        Math.abs(x.muscle - y.muscle) / 1.2);
  }
  const morphDist = morphSum / (4 + sharedPairs * 3.6);
  const morphTerm = cfg.cMorph * morphDist;
  void MAX_APPENDAGE_PAIRS;

  return neural + morphTerm;
}

const GENERA = [
  'Blobus',
  'Nothus',
  'Velum',
  'Pteron',
  'Lutum',
  'Anura',
  'Micra',
  'Soma',
  'Zephyra',
  'Cauda',
  'Terra',
  'Aer',
  'Mollis',
  'Gyrinus',
  'Paleo',
  'Avis',
];
const EPITHETS = [
  'primigenius',
  'natans',
  'repens',
  'volans',
  'gracilis',
  'robustus',
  'saltans',
  'plumosus',
  'minor',
  'vagans',
  'lentus',
  'agilis',
  'globosus',
  'tardus',
  'audax',
  'pendens',
];

export function speciesNameFor(id: number, seed: number): string {
  const s = seed >>> 0;
  const gi = (id * 7 + (s % 13)) % GENERA.length;
  const ei = (id * 5 + ((s >>> 5) % 17)) % EPITHETS.length;
  return `${GENERA[gi]} ${EPITHETS[ei]}`;
}
