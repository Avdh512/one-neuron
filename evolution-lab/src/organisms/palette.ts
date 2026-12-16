/**
 * Organisms are restricted to five simple colour families: Green, Red, Blue,
 * Black and Pink. Colour is a discrete heritable gene and is appended to each
 * individual's name, e.g. "Yadear Blue". Wings/bellies are tints of the same hue.
 *
 * `hue` values are also the allele identifiers used by nearest-palette snapping;
 * Black gets a distinct hue slot (0.73) even though its saturation/lightness make
 * it render as charcoal.
 */
export interface PaletteColor {
  index: number;
  name: string;
  hue: number;
  saturation: number;
  lightness: number;
}

export const COLOR_PALETTE: readonly PaletteColor[] = [
  { index: 0, name: 'Green', hue: 0.35, saturation: 0.54, lightness: 0.46 },
  { index: 1, name: 'Red', hue: 0.015, saturation: 0.64, lightness: 0.52 },
  { index: 2, name: 'Blue', hue: 0.58, saturation: 0.6, lightness: 0.55 },
  { index: 3, name: 'Black', hue: 0.73, saturation: 0.07, lightness: 0.14 },
  { index: 4, name: 'Pink', hue: 0.92, saturation: 0.62, lightness: 0.64 },
];

function hueDistance(a: number, b: number): number {
  const d = Math.abs((((a % 1) + 1) % 1) - (((b % 1) + 1) % 1));
  return Math.min(d, 1 - d);
}

export function paletteIndexForHue(hue: number): number {
  let best = 0;
  let bestDist = Infinity;
  for (const c of COLOR_PALETTE) {
    const d = hueDistance(hue, c.hue);
    if (d < bestDist) {
      bestDist = d;
      best = c.index;
    }
  }
  return best;
}

export function paletteHueFor(hue: number): number {
  return COLOR_PALETTE[paletteIndexForHue(hue)].hue;
}

export function paletteColorFor(hue: number): PaletteColor {
  return COLOR_PALETTE[paletteIndexForHue(hue)];
}

export function paletteColorName(hue: number): string {
  return COLOR_PALETTE[paletteIndexForHue(hue)].name;
}

export function paletteHueByIndex(index: number): number {
  return COLOR_PALETTE[((index % COLOR_PALETTE.length) + COLOR_PALETTE.length) % COLOR_PALETTE.length].hue;
}

/** Combine a base individual name with the organism's palette colour. */
export function colorizedName(baseName: string, hue: number): string {
  return `${baseName} ${paletteColorName(hue)}`;
}
