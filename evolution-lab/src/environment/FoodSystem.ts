import { clamp } from '../ai/constants';
import { TIER_HEIGHTS, tierForHeight } from './WorldLayout';

export interface Apple {
  id: string;
  tier: number;
  x: number;
  z: number;
  heightAGL: number;
  y: number;
  radius: number;
  energy: number;
  regenInterval: number;
  available: boolean;
  regenTimer: number;
  consumedCount: number;
  custom: boolean;
}

/** Energy released by an apple of each tier. */
export const TIER_ENERGY = [30, 31, 32, 34, 38, 44, 52, 62, 80];
/** Seconds until a consumed apple regrows. */
export const TIER_REGEN = [6, 6.5, 7, 7.5, 8, 9, 10, 11, 12];

export function defaultAppleEnergy(tier: number): number {
  return TIER_ENERGY[clamp(tier, 0, TIER_ENERGY.length - 1)];
}

export function defaultAppleRegen(tier: number): number {
  return TIER_REGEN[clamp(tier, 0, TIER_REGEN.length - 1)];
}

/** Beacon-scaled apple radius. Real apples are tiny at 100 m; size grows with height for legibility. */
export function appleRadiusFor(heightAGL: number): number {
  return clamp(0.155 + 0.036 * Math.pow(Math.max(heightAGL, 0.2), 0.56), 0.15, 0.68);
}

export function tierNominalHeight(tier: number): number {
  return TIER_HEIGHTS[clamp(tier, 0, TIER_HEIGHTS.length - 1)];
}

export function tierIndexForApple(apple: Apple): number {
  return tierForHeight(apple.heightAGL);
}
