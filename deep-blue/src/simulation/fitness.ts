import { clampNumber } from './morphology';
import type { Organism } from './types';

/**
 * Multi-objective, lifetime fitness. Every component is bounded and derived
 * from events recorded by the simulation. Scores are expressed on a 0–100 index
 * purely for readability; they are not intelligence measurements.
 *
 * Anti-reward-hacking notes:
 *  - navigation multiplies path straightness by net displacement AND requires
 *    actual food energy, so spinning in circles scores zero.
 *  - food and efficiency are separate so eating a lot while burning more energy
 *    than is assimilated is not automatically rewarded.
 *  - adding neurons or connections never contributes to fitness. Brains pay
 *    metabolic upkeep instead.
 */
export interface FitnessComponents {
  food: number;
  reproduction: number;
  survival: number;
  navigation: number;
  efficiency: number;
  predation: number;
  avoidance: number;
}

export const FITNESS_WEIGHTS: Record<keyof FitnessComponents, number> = {
  food: 0.24,
  reproduction: 0.28,
  survival: 0.15,
  navigation: 0.09,
  efficiency: 0.1,
  predation: 0.06,
  avoidance: 0.08,
};

export const FITNESS_WEIGHT_LABELS: { key: keyof FitnessComponents; label: string; weight: number; description: string }[] = [
  { key: 'food', label: 'Food energy', weight: 0.24, description: 'Assimilated food energy, bounded saturation curve.' },
  { key: 'reproduction', label: 'Reproduction', weight: 0.28, description: 'Number of surviving offspring produced.' },
  { key: 'survival', label: 'Survival', weight: 0.15, description: 'Age reached, bounded by a saturating curve.' },
  { key: 'navigation', label: 'Navigation', weight: 0.09, description: 'Straightness × net displacement, gated by food actually acquired. Spinning scores zero.' },
  { key: 'efficiency', label: 'Energy economy', weight: 0.1, description: 'Assimilated food energy relative to energy spent.' },
  { key: 'predation', label: 'Hunting', weight: 0.06, description: 'Successful kills (zero for non-predators; no bonus for attempts alone).' },
  { key: 'avoidance', label: 'Threat avoidance', weight: 0.08, description: 'Share of close predator encounters survived; 0.5 neutral before any encounter.' },
];

export function fitnessComponents(org: Organism): FitnessComponents {
  const age = Math.max(0, org.age);
  const food = clampNumber(org.foodEnergyConsumed / (org.foodEnergyConsumed + 35), 0, 1);
  const reproduction = clampNumber(org.offspringCount / (org.offspringCount + 2), 0, 1);
  const survival = clampNumber(age / (age + 60), 0, 1);

  const straightness = org.distanceTravelled > 0.15 ? clampNumber(org.netDisplacement / org.distanceTravelled, 0, 1) : 0;
  const effectiveProgress = clampNumber(org.netDisplacement / Math.max(1, age * 0.6), 0, 1);
  const feedingGate = clampNumber(org.foodEnergyConsumed / (age * 0.18 + 10), 0, 1);
  const navigation = clampNumber(straightness * effectiveProgress * feedingGate, 0, 1);

  const efficiency = clampNumber(org.foodEnergyConsumed / (org.energySpent + 8), 0, 1);
  const predation = clampNumber(org.kills / (org.kills + 1.5), 0, 1);
  const avoidance = org.predatorEncounters > 0 ? clampNumber(org.predatorEscapes / org.predatorEncounters, 0, 1) : 0.5;

  return { food, reproduction, survival, navigation, efficiency, predation, avoidance };
}

export function computeFitness(org: Organism): number {
  const c = fitnessComponents(org);
  let score = 0;
  for (const key of Object.keys(FITNESS_WEIGHTS) as (keyof FitnessComponents)[]) {
    score += c[key] * FITNESS_WEIGHTS[key];
  }
  return clampNumber(score * 100, 0, 100);
}
