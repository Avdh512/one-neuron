import type { SimConfig } from '../core/config';
import { clamp } from '../ai/constants';
import { OrganismStats } from '../organisms/OrganismStats';
import { qualifiesAsGlider, qualifiesAsPoweredFlyer } from '../physics/flight';

export interface FitnessBreakdown {
  total: number;
  sustenance: number;
  altitude: number;
  flight: number;
  locomotion: number;
  survival: number;
  penalties: number;
}

/**
 * Multi-objective achievement fitness. Neuron count and connection count never
 * appear here. The dominant term is the height of food actually consumed;
 * flight counts only once it is sustained and controlled.
 */
export function evaluateFitness(stats: OrganismStats, age: number, cfg: SimConfig, alive: boolean): FitnessBreakdown {
  const foodCount = stats.foodConsumed;
  const sustenance =
    Math.min(foodCount, 8) * 1.6 +
    Math.min(stats.energyGained, 240) / 24 +
    Math.min(2, stats.foodConsumed / 4);

  let repeated = 0;
  for (let t = 0; t < stats.tierConsumed.length; t++) {
    const c = stats.tierConsumed[t];
    repeated += Math.min(c, 4) * (t >= 3 ? 0.5 : t >= 1 ? 0.32 : 0.16);
  }
  repeated = Math.min(4, repeated);
  const altitude = stats.bestFoodHeight > 0 ? 5.5 * Math.log2(1 + stats.bestFoodHeight / 0.25) + repeated : 0;

  let flight =
    Math.min(stats.controlledFlightTime, 15) * 0.7 +
    Math.min(stats.poweredFlightTime, 15) * 0.8 +
    Math.min(stats.glideTime, 15) * 0.35 +
    Math.min(stats.bestPoweredRun, 4) * 0.6 +
    Math.min(stats.bestGlideRun, 5) * 0.3 +
    Math.min(stats.flightDistance, 60) * 0.06 +
    Math.min(stats.maxFlightAltitude, 40) * 0.12;
  if (qualifiesAsPoweredFlyer(stats)) flight += 5;
  else if (qualifiesAsGlider(stats)) flight += 2;

  // Distance actually covered is part of live fitness (capped, and unproductive
  // wandering without any food is penalised below).
  const locomotion = Math.min(stats.distanceTraveled / 35, 2.2);
  const lifeFraction = cfg.generationDuration > 0 ? age / cfg.generationDuration : 0;
  const survival = clamp(lifeFraction, 0, 1.2) * 2.0;

  const collisionPenalty = Math.min(2.0, stats.collisions * 0.2);
  const hardLandingPenalty = Math.min(2.0, stats.hardLandings * 0.5);
  const startBudget = cfg.initialEnergyFraction * cfg.maxEnergy;
  const overexertion = Math.max(0, stats.energySpent - (stats.energyGained + startBudget + 25));
  const overexertionPenalty = Math.min(1.5, overexertion * 0.06);
  const unproductivePenalty =
    stats.foodConsumed === 0 ? Math.min(1.2, stats.distanceTraveled / 60 + stats.collisions * 0.15) : 0;
  const deathPenalty = alive ? 0 : 0.75;
  const penalties = collisionPenalty + hardLandingPenalty + overexertionPenalty + unproductivePenalty + deathPenalty;

  const total = Math.max(0, sustenance + altitude + flight + locomotion + survival - penalties);
  return {
    total,
    sustenance,
    altitude,
    flight,
    locomotion,
    survival,
    penalties,
  };
}
