import { RNG } from '../core/rng';

/** Muted bioluminescent species palette (restrained, readable on dark UI). */
export const SPECIES_PALETTE = [
  '#2a8f88',
  '#3f6f9a',
  '#b88434',
  '#c46b54',
  '#7b5b94',
  '#5b8660',
  '#b56f49',
  '#3d8791',
  '#8a7f3b',
  '#8e6088',
  '#4f927d',
  '#b07a5d',
];

const GENERA = [
  'Aurelia',
  'Pelagia',
  'Noctiluca',
  'Thalassia',
  'Cytherea',
  'Ondina',
  'Halcyon',
  'Luminea',
  'Vespera',
  'Coralis',
  'Nerina',
  'Abyssa',
  'Planula',
  'Medusa',
  'Salpa',
  'Doliola',
  'Beroe',
  'Ctena',
  'Physalia',
  'Valvata',
];

/** A neutral binomial label. Names describe nothing about intelligence. */
export function speciesName(id: number, rng?: RNG): string {
  // Names are deterministic and collision-free for any realistic run length:
  // id mod 20 selects the genus, the cycle number adds a taxonomic letter tag.
  void rng;
  const genusIndex = (id - 1) % GENERA.length;
  const genus = GENERA[genusIndex];
  const stem = genus.replace(/[aeiou]$/i, '').toLowerCase();
  const suffixPool = ['ensis', 'minor', 'viridis', 'lucens', 'gracilis', 'pallida', 'ventosa', 'tenuis', 'fugax', 'errans'];
  const suffix = suffixPool[((id - 1) * 3 + Math.floor((id - 1) / GENERA.length)) % suffixPool.length];
  const cycle = Math.floor((id - 1) / GENERA.length);
  let tag = '';
  if (cycle > 0) {
    let n = cycle - 1;
    do {
      tag += String.fromCharCode(97 + (n % 26));
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
  }
  return `${genus} ${stem}${suffix}${tag ? ` ${tag}` : ''}`;
}

export function speciesColor(id: number): string {
  return SPECIES_PALETTE[(id - 1) % SPECIES_PALETTE.length];
}
