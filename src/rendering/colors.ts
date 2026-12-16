import { paletteColorFor } from '../organisms/palette';

export function paletteCss(hue: number, lightnessForUi?: number): string {
  const c = paletteColorFor(hue);
  if (c.name === 'Black') {
    // A readable charcoal swatch on the dark interface.
    return `hsl(220 8% ${(lightnessForUi ?? 30).toFixed(0)}%)`;
  }
  const l = lightnessForUi !== undefined ? Math.min(74, Math.max(36, c.lightness * 100 + (lightnessForUi - 60) * 0.5)) : c.lightness * 100;
  return `hsl(${(c.hue * 360).toFixed(0)} ${(c.saturation * 100).toFixed(0)}% ${l.toFixed(0)}%)`;
}

export function paletteCssAlpha(hue: number, alpha: number, lightnessForUi?: number): string {
  const c = paletteColorFor(hue);
  if (c.name === 'Black') return `hsla(220, 8%, ${(lightnessForUi ?? 30).toFixed(0)}%, ${alpha})`;
  const l = lightnessForUi !== undefined ? Math.min(74, Math.max(36, c.lightness * 100 + (lightnessForUi - 60) * 0.5)) : c.lightness * 100;
  return `hsla(${(c.hue * 360).toFixed(0)}, ${(c.saturation * 100).toFixed(0)}%, ${l.toFixed(0)}%, ${alpha})`;
}

/** CSS colour for a species hue, using the five-colour organism palette. */
export function speciesColorCss(hue: number, _saturation = 52, lightness = 64): string {
  return paletteCss(hue, lightness);
}

/** RGBA string version with alpha. */
export function speciesColorRgba(hue: number, alpha: number, _saturation = 52, lightness = 64): string {
  return paletteCssAlpha(hue, alpha, lightness);
}

export function hueToHex(hue: number, _saturation = 0.5, lightness = 0.55): string {
  const c = paletteColorFor(hue);
  const h = c.hue * 360;
  const s = c.name === 'Black' ? 0.08 : c.saturation;
  const l = c.name === 'Black' ? 0.25 : Math.min(0.8, c.lightness + (lightness - 0.55) * 0.5);
  // Simple HSL → RGB hex for canvas / inline uses.
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - chroma / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [chroma, x, 0];
  else if (h < 120) [r, g, b] = [x, chroma, 0];
  else if (h < 180) [r, g, b] = [0, chroma, x];
  else if (h < 240) [r, g, b] = [0, x, chroma];
  else if (h < 300) [r, g, b] = [x, 0, chroma];
  else [r, g, b] = [chroma, 0, x];
  const to = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}
