import type { OrganismStats } from '../organisms/OrganismStats';

export type ActivityMode = 'grounded' | 'ballistic' | 'gliding' | 'powered' | 'falling';

/** Minimum continuous, controlled run required before a glide is counted as sustained flight. */
export const GLIDE_MIN_RUN = 1.2;
export const GLIDE_MIN_DISTANCE = 1.0;
/** Minimum continuous, controlled run for powered flight - longer than a hop or a jump. */
export const POWERED_MIN_RUN = 1.5;
export const POWERED_MIN_GAIN = 0.3;
export const POWERED_MIN_DISTANCE = 0.8;
/** Controlled flight requires a minimum horizontal speed and a non-plummeting sink rate. */
export const CONTROLLED_MIN_HORIZONTAL_SPEED = 0.8;
export const CONTROLLED_MAX_SINK = 6.0;
export const CONTROLLED_MIN_ALTITUDE = 0.3;
export const CONTROLLED_MIN_AIRBORNE_TIME = 0.6;

export function qualifiesAsGlider(stats: OrganismStats): boolean {
  return stats.bestGlideRun >= GLIDE_MIN_RUN && stats.bestGlideRunDistance >= GLIDE_MIN_DISTANCE;
}

export function qualifiesAsPoweredFlyer(stats: OrganismStats): boolean {
  return (
    stats.bestPoweredRun >= POWERED_MIN_RUN &&
    stats.bestPoweredRunGain >= POWERED_MIN_GAIN &&
    stats.bestPoweredRunDistance >= POWERED_MIN_DISTANCE
  );
}

export function qualifiesAsAnyFlyer(stats: OrganismStats): boolean {
  return qualifiesAsGlider(stats) || qualifiesAsPoweredFlyer(stats);
}
