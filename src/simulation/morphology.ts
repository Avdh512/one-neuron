import type { Morphology } from './types';

export type NumericMorphKey = Exclude<keyof Morphology, 'sensors' | 'segments' | 'appendageCount'>;

export interface MorphTraitDef {
  key: NumericMorphKey;
  label: string;
  min: number;
  max: number;
  /** typical gaussian step used by mutation */
  step: number;
  unit: string;
  decimals: number;
}

/** All continuously evolvable morphology traits, with hard biological bounds. */
export const MORPH_TRAITS: MorphTraitDef[] = [
  { key: 'length', label: 'Body length', min: 0.32, max: 1.6, step: 0.035, unit: 'm', decimals: 2 },
  { key: 'widthRatio', label: 'Body width', min: 0.14, max: 0.72, step: 0.025, unit: '× length', decimals: 2 },
  { key: 'symmetry', label: 'Bilateral symmetry', min: 0, max: 1, step: 0.04, unit: '', decimals: 2 },
  { key: 'flexibility', label: 'Body flexibility', min: 0.08, max: 1, step: 0.05, unit: '', decimals: 2 },
  { key: 'appendageLength', label: 'Appendage length', min: 0.08, max: 0.95, step: 0.04, unit: '× body', decimals: 2 },
  { key: 'appendageFlex', label: 'Appendage flexibility', min: 0.1, max: 1, step: 0.06, unit: '', decimals: 2 },
  { key: 'finSize', label: 'Fin area', min: 0, max: 1, step: 0.05, unit: '', decimals: 2 },
  { key: 'tailLength', label: 'Tail length', min: 0.08, max: 0.9, step: 0.04, unit: '× body', decimals: 2 },
  { key: 'tailSize', label: 'Tail muscle', min: 0.04, max: 1, step: 0.05, unit: '', decimals: 2 },
  { key: 'undulation', label: 'Undulation', min: 0.05, max: 1, step: 0.06, unit: '', decimals: 2 },
  { key: 'metabolicRate', label: 'Metabolic rate', min: 0.65, max: 1.45, step: 0.035, unit: '×', decimals: 2 },
  { key: 'energyEfficiency', label: 'Assimilation efficiency', min: 0.65, max: 1.35, step: 0.035, unit: '×', decimals: 2 },
  { key: 'buoyancy', label: 'Gas / lipid buoyancy', min: 0, max: 1, step: 0.04, unit: '', decimals: 2 },
  { key: 'maxSpeed', label: 'Muscle power trait', min: 1.0, max: 4.4, step: 0.1, unit: '×', decimals: 2 },
  { key: 'fatigueResistance', label: 'Fatigue resistance', min: 0.18, max: 1, step: 0.05, unit: '', decimals: 2 },
  { key: 'temperatureTolerance', label: 'Thermal tolerance', min: 0.08, max: 1, step: 0.05, unit: '', decimals: 2 },
  { key: 'pressureTolerance', label: 'Pressure tolerance', min: 0.05, max: 1, step: 0.035, unit: '', decimals: 2 },
  { key: 'armour', label: 'Protective armour', min: 0, max: 1, step: 0.04, unit: '', decimals: 2 },
  { key: 'camouflage', label: 'Camouflage', min: 0, max: 1, step: 0.04, unit: '', decimals: 2 },
  { key: 'predation', label: 'Predatory apparatus', min: 0, max: 1, step: 0.035, unit: '', decimals: 2 },
];

export const MORPH_TRAIT_BY_KEY: Record<NumericMorphKey, MorphTraitDef> = Object.fromEntries(
  MORPH_TRAITS.map((t) => [t.key, t]),
) as Record<NumericMorphKey, MorphTraitDef>;

export const DISCRETE_MORPH_BOUNDS = {
  segments: { min: 2, max: 6 },
  appendageCount: { min: 0, max: 8 },
} as const;

export function clampNumber(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Base morphology for a primitive first-generation organism. */
export function baseMorphology(overrides: Partial<Morphology> = {}): Morphology {
  return {
    length: 0.56,
    widthRatio: 0.3,
    segments: 3,
    symmetry: 1,
    flexibility: 0.52,
    appendageCount: 2,
    appendageLength: 0.32,
    appendageFlex: 0.55,
    finSize: 0.22,
    tailLength: 0.38,
    tailSize: 0.32,
    undulation: 0.4,
    sensors: {},
    metabolicRate: 1.0,
    energyEfficiency: 1.0,
    buoyancy: 0.5,
    maxSpeed: 2.0,
    fatigueResistance: 0.55,
    temperatureTolerance: 0.55,
    pressureTolerance: 0.35,
    armour: 0.08,
    camouflage: 0.12,
    predation: 0.04,
    ...overrides,
  };
}

/** A one-neuron organism tuned as a visual predator, still with one neuron. */
export function predatorMorphology(overrides: Partial<Morphology> = {}): Morphology {
  return baseMorphology({
    length: 0.66,
    widthRatio: 0.33,
    segments: 4,
    appendageCount: 4,
    appendageLength: 0.28,
    tailLength: 0.5,
    tailSize: 0.48,
    finSize: 0.32,
    undulation: 0.52,
    maxSpeed: 2.65,
    predation: 0.8,
    camouflage: 0.26,
    armour: 0.2,
    metabolicRate: 1.02,
    ...overrides,
  });
}

export function bodyWidth(m: Morphology): number {
  return m.length * m.widthRatio;
}

export function bodyHeight(m: Morphology): number {
  return bodyWidth(m) * 0.94;
}

/** Simplified ellipsoid volume in m³. */
export function bodyVolume(m: Morphology): number {
  return bodyLengthVolumeFactor(m) * m.length * bodyWidth(m) * bodyWidth(m);
}

function bodyLengthVolumeFactor(m: Morphology): number {
  // slightly fuller bodies for radial symmetry; streamed bilateral bodies stay lean
  return 0.42 + 0.06 * (1 - m.symmetry);
}

/** Tissue density in kg/m³ for a given water density and buoyancy trait. */
export function tissueDensity(m: Morphology, waterDensity: number): number {
  return waterDensity * (1.04 - 0.08 * m.buoyancy);
}

export function bodyMass(m: Morphology, waterDensity: number): number {
  return bodyVolume(m) * tissueDensity(m, waterDensity);
}

export function locomotorCapability(m: Morphology): number {
  const tailPower = m.tailSize * (0.45 + 0.55 * clampNumber(m.tailLength / 0.6, 0, 1.3)) * (0.6 + 0.4 * m.undulation);
  const pairs = m.appendageCount / 2;
  const appPower =
    clampNumber(pairs * 0.5, 0, 1.4) * clampNumber(m.appendageLength / 0.5, 0.35, 1.3) * (0.5 + 0.5 * m.appendageFlex);
  const finPower = m.finSize * (0.4 + 0.6 * m.flexibility) * 0.4;
  const trim = 0.42 + 0.95 * (tailPower + appPower + finPower) * (0.75 + 0.25 * m.flexibility);
  return clampNumber(trim, 0.24, 2.1);
}

/** Shape-dependent quadratic drag coefficient factor (1/m). */
export function dragShapeFactor(m: Morphology): number {
  const slender = clampNumber(0.58 + 0.42 * (m.widthRatio / 0.5), 0.5, 1.15);
  const rough = 1 + m.appendageCount * 0.035 + m.finSize * 0.16 + m.armour * 0.12;
  return slender * rough;
}

/** Cross-sectional area / volume ratio used for drag acceleration. */
export function areaToVolume(m: Morphology): number {
  return 1 / (bodyLengthVolumeFactor(m) * bodyWidth(m));
}

export function maxPressureDepth(m: Morphology): number {
  const t = clampNumber(m.pressureTolerance, 0, 1);
  return 100 + t * 2500 + t ** 4 * 9000;
}

export function maxLifespanFor(m: Morphology, baseLifespan: number): number {
  return baseLifespan * (0.85 + 0.3 * m.fatigueResistance) * (0.92 + 0.16 * m.energyEfficiency);
}

export function formatMorphTrait(key: NumericMorphKey, value: number): string {
  const def = MORPH_TRAIT_BY_KEY[key];
  return `${value.toFixed(def.decimals)}${def.unit ? ' ' + def.unit : ''}`;
}

/** Fixed-size morphology feature vector for diversity/compatibility distance. */
export function morphologyVector(m: Morphology): number[] {
  return [
    (m.length - 0.56) / 0.4,
    (m.widthRatio - 0.3) / 0.2,
    (m.flexibility - 0.5) / 0.35,
    (m.appendageCount / 2 - 1) * 0.35,
    (m.appendageLength - 0.32) / 0.25,
    (m.appendageFlex - 0.55) / 0.3,
    (m.finSize - 0.22) / 0.3,
    (m.tailLength - 0.38) / 0.25,
    (m.tailSize - 0.32) / 0.25,
    (m.undulation - 0.4) / 0.3,
    (m.maxSpeed - 2.0) / 0.7,
    (m.fatigueResistance - 0.55) / 0.3,
    (m.predation - 0.04) / 0.3,
    (m.camouflage - 0.12) / 0.3,
    (m.armour - 0.08) / 0.3,
    (m.buoyancy - 0.5) / 0.3,
    (m.metabolicRate - 1.0) / 0.2,
    (m.energyEfficiency - 1.0) / 0.2,
    (m.pressureTolerance - 0.35) / 0.3,
    (m.temperatureTolerance - 0.55) / 0.3,
  ];
}
