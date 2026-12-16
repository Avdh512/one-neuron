/**
 * Procedural, pronounceable individual names for organisms.
 * Deterministic from serial, experiment seed and species, so an experiment is
 * reproducible. The engine guarantees uniqueness among all recorded names.
 */
const ONSETS = [
  'b', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'w', 'y', 'z',
  'br', 'dr', 'gr', 'kr', 'pr', 'tr', 'sh', 'th', 'ch', 'fl', 'gl', 'pl', 'st',
];
const VOWELS = ['a', 'e', 'i', 'o', 'u'];
const MIDS = ['l', 'r', 'm', 'n', 'v', 's', 'th', 'sh', 'nd', 'st', 'z', 'k', 'g', 'b', 'd', 'p', 'f', 'w', 'y', 'r', 'l', 'n'];
const ENDS = ['', 'n', 'm', 's', 'l', 'r', 'x', 'th', 'sh', 'ck', 'nd', 'rk', 'a', 'o', 'i', 'on', 'en', 'in', 'is', 'ar', 'or', 'el'];

export function organismNameFor(serial: number, seed: number, speciesId: number, salt = 0): string {
  let x =
    (Math.imul(serial >>> 0, 2654435761) ^
      Math.imul(seed >>> 0, 40503) ^
      Math.imul((speciesId + 1) >>> 0, 7919) ^
      Math.imul(salt + 1, 104729)) >>>
    0;
  const pick = <T>(arr: readonly T[]): T => {
    const v = arr[x % arr.length];
    x = Math.floor(x / arr.length) + 0x9e3779b9;
    x >>>= 0;
    return v;
  };
  const a = pick(ONSETS);
  const b = pick(VOWELS);
  const c = pick(MIDS);
  const d = pick(VOWELS);
  const e = pick(ENDS);
  const raw = `${a}${b}${c}${d}${e}`;
  const name = raw.charAt(0).toUpperCase() + raw.slice(1);
  // Clean up awkward doubled letters at the joins.
  return name.replace(/(.)\1\1+/g, '$1$1');
}
