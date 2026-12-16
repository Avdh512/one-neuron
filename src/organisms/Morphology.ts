import { AppendageGene, Genome, Morphology, WING_CHORD_MIN, isWingAppendage } from '../ai/genome';
import { clamp } from '../ai/constants';

export interface MorphologyDerived {
  length: number;
  width: number;
  height: number;
  density: number;
  hue: number;
  appendages: AppendageGene[];
  /** pairs of appendages (left + right) */
  appendagePairs: number;
  /** individual appendages */
  appendageCount: number;
  volume: number;
  bodyMass: number;
  appendageMass: number;
  mass: number;
  weight: number;
  surfaceArea: number;
  frontalArea: number;
  /** sum of aerodynamic area from both sides of every wing-like pair, m^2 */
  wingArea: number;
  wingPairs: number;
  maxWingSpan: number;
  meanWingSpan: number;
  meanWingChord: number;
  meanWingAspect: number;
  meanWingFreq: number;
  meanWingAmp: number;
  wingLengthTotal: number;
  /** sum of leg contributions; 0 for limbless blob founders */
  legContrib: number;
  legPairs: number;
  meanLegMuscle: number;
  groundPower: number;
  jumpSpeedMax: number;
  comZ: number;
  comY: number;
  /** fractional centre-of-mass offset along body length */
  comZFraction: number;
  maxAppendageLength: number;
}

/** Effective thickness of a two-sided membrane plus its structural tissue. */
const APPENDAGE_THICKNESS = 0.0085;

/** All organisms hatch as small juveniles and grow into their genetic adult form. */
export const JUVENILE_GROWTH = 0.58;
/** Seconds of well-fed life needed to grow from juvenile to adult size. */
export const GROWTH_TIME_SECONDS = 12;
/** Energy units spent per unit of structural growth (≈ 5.9 units over a full life). */
export const GROWTH_ENERGY_PER_UNIT = 14;

/**
 * Linear body scale for an organism. Structural `growth` rises with age while
 * recently acquired energy also affects turgor, so a starving adult visibly
 * slims down (never below 93% of its structural size).
 */
export function phenotypeGrowthFactor(growth: number, energyRatio: number): number {
  const structural = clamp(growth, JUVENILE_GROWTH, 1);
  const turgor = 0.93 + 0.07 * clamp(energyRatio, 0, 1);
  return structural * turgor;
}

/** Scale every linear physical dimension of the adult genetic plan by `factor`. */
export function scaleMorphology(m: Morphology, factor: number): Morphology {
  const f = clamp(factor, 0.25, 1.25);
  return {
    length: m.length * f,
    width: m.width * f,
    height: m.height * f,
    density: m.density,
    hue: m.hue,
    appendages: m.appendages.map((a) => ({
      ...a,
      span: a.span * f,
      chord: a.chord * f,
    })),
  };
}

export function appendageAeroFactor(a: AppendageGene): number {
  return clamp((a.chord - 0.02) / 0.045, 0, 1);
}

export function legContribution(a: AppendageGene): number {
  if (a.restAngle >= -0.12) return 0;
  const chordLimiter = a.chord > 0.055 ? clamp(1 - (a.chord - 0.055) / 0.085, 0.08, 1) : 1;
  return (
    clamp(a.span / 0.14, 0.2, 2.8) *
    a.muscle *
    clamp((-a.restAngle - 0.05) / 0.9, 0, 1.85) *
    chordLimiter
  );
}

export function deriveMorphologyFromParts(m: Morphology): MorphologyDerived {
  const { length: L, width: W, height: H, density } = m;
  const volume = (Math.PI / 6) * L * W * H;
  const bodyMass = volume * density;

  let appendageMass = 0;
  let wingArea = 0;
  let wingPairs = 0;
  let maxWingSpan = 0;
  let wingSpanSum = 0;
  let chordWeightedSum = 0;
  let chordWeightSum = 0;
  let meanWingAspect = 0;
  let freqAreaSum = 0;
  let ampAreaSum = 0;
  let wingLengthTotal = 0;
  let legContrib = 0;
  let legPairs = 0;
  let legMuscleWeighted = 0;
  let legWeight = 0;
  let comZNumerator = 0;
  let comYNumerator = 0;
  let maxAppendageLength = 0;

  for (const a of m.appendages) {
    const pairMass = 2 * a.span * Math.max(a.chord, 0.012) * APPENDAGE_THICKNESS * density;
    appendageMass += pairMass;
    const attachZ = a.posT * L * 0.8;
    const attachY = H * 0.02;
    comZNumerator += pairMass * attachZ;
    comYNumerator += pairMass * attachY;
    maxAppendageLength = Math.max(maxAppendageLength, a.span);

    const af = appendageAeroFactor(a);
    const area = 2 * a.span * a.chord * af;
    if (a.chord >= 0.035 && af > 0.1) {
      chordWeightedSum += a.chord * area;
      chordWeightSum += area;
    }
    if (area > 0.0005) {
      wingArea += area;
      wingSpanSum += a.span * area;
      freqAreaSum += a.flapFreq * area;
      ampAreaSum += a.flapAmp * area;
      wingLengthTotal += area;
      maxWingSpan = Math.max(maxWingSpan, a.span);
      if (isWingAppendage(a)) wingPairs++;
    }
    const leg = legContribution(a);
    if (leg > 0) {
      legContrib += leg;
      legPairs++;
      legMuscleWeighted += a.muscle * leg;
      legWeight += leg;
    }
  }
  const mass = Math.max(0.02, bodyMass + appendageMass);
  const weight = mass * 9.80665;

  // Knud Thomsen ellipsoid surface area approximation.
  const a = L / 2;
  const b = W / 2;
  const c = H / 2;
  const p = 1.6075;
  const surfaceArea = 4 * Math.PI * Math.pow((Math.pow(a * b, p) + Math.pow(a * c, p) + Math.pow(b * c, p)) / 3, 1 / p);
  const frontalArea = (Math.PI / 4) * W * H;

  const meanWingSpan = wingArea > 0 ? wingSpanSum / wingArea : 0;
  const meanWingChord = chordWeightSum > 0 ? chordWeightedSum / chordWeightSum : 0;
  if (wingArea > 0.0005) {
    // Equivalent aspect ratio b^2 / S using the total wing area and mean span per side.
    meanWingAspect = Math.pow(2 * meanWingSpan, 2) / Math.max(wingArea, 1e-6);
  }

  const meanLegMuscle = legWeight > 0 ? legMuscleWeighted / legWeight : 0.5;
  const groundPower = clamp(0.26 + 0.36 * legContrib, 0.26, 2.25);
  const jumpSpeedMax = clamp(
    2.4 + 3.5 * Math.sqrt(Math.max(0, legContrib)) * (0.7 + 0.3 * meanLegMuscle) + 0.4 * Math.sqrt(Math.max(0, legContrib)),
    2.4,
    12.5,
  );
  const comZ = comZNumerator / mass;
  const comY = comYNumerator / mass;

  return {
    length: L,
    width: W,
    height: H,
    density,
    hue: m.hue,
    appendages: m.appendages,
    appendagePairs: m.appendages.length,
    appendageCount: m.appendages.length * 2,
    volume,
    bodyMass,
    appendageMass,
    mass,
    weight,
    surfaceArea,
    frontalArea,
    wingArea,
    wingPairs,
    maxWingSpan,
    meanWingSpan,
    meanWingChord,
    meanWingAspect,
    meanWingFreq: wingArea > 0 ? freqAreaSum / wingArea : 0,
    meanWingAmp: wingArea > 0 ? ampAreaSum / wingArea : 0,
    wingLengthTotal,
    legContrib,
    legPairs,
    meanLegMuscle,
    groundPower,
    jumpSpeedMax,
    comZ,
    comY,
    comZFraction: comZ / Math.max(L, 0.01),
    maxAppendageLength,
  };
}

export function deriveMorphology(genome: Genome): MorphologyDerived {
  return deriveMorphologyFromParts(genome.morph);
}

/** True when this pair can act as a weight-bearing leg. */
export function isLegLike(a: AppendageGene): boolean {
  return legContribution(a) > 0.08;
}
