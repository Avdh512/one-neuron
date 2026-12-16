import { describe, expect, test } from 'vitest';
import { ACTUATOR_INDEX } from '../ai/constants';
import { Genome } from '../ai/genome';
import { deriveMorphologyFromParts } from '../organisms/Morphology';
import { computeAerodynamics } from '../physics/aerodynamics';
import { createEmptyStats } from '../organisms/OrganismStats';
import { qualifiesAsGlider, qualifiesAsPoweredFlyer, qualifiesAsAnyFlyer } from '../physics/flight';
import { terrainHeight } from '../core/terrain';
import { createTestEngine } from './helpers';

function wingedMorph(seed = 1): ReturnType<typeof deriveMorphologyFromParts> {
  const genome: Genome = {
    id: 'G-WING',
    neurons: [],
    connections: [],
    outputBias: [],
    morph: {
      length: 0.26,
      width: 0.2,
      height: 0.17,
      density: 80 + seed,
      hue: 0.4,
      appendages: [
        {
          span: 0.7,
          chord: 0.3,
          restAngle: 0.05,
          posT: 0,
          flex: 0.7,
          flapAmp: 0.95,
          flapFreq: 6,
          basePitch: 0.28,
          muscle: 1.2,
        },
      ],
    },
  };
  return deriveMorphologyFromParts(genome.morph);
}

describe('physics & flight', () => {
  test('gravity accelerates organisms downward and stronger gravity produces a larger drop', () => {
    const low = createTestEngine(3001, { gravityScale: 0.1, initialEnergyFraction: 0.9 });
    const high = createTestEngine(3001, { gravityScale: 2.0, initialEnergyFraction: 0.9 });
    for (const e of [low, high]) {
      const o = e.organisms[0];
      o.pos.x = 1.5;
      o.pos.z = 1.5;
      o.pos.y = terrainHeight(1.5, 1.5, e.seed) + 9;
      o.vel = { x: 0, y: 0, z: 0 };
      o.grounded = false;
      o.energy = 100;
    }
    for (let i = 0; i < 30; i++) {
      low.step();
      high.step();
    }
    const lo = low.organisms[0];
    const hi = high.organisms[0];
    expect(lo.vel.y).toBeLessThan(0);
    expect(hi.vel.y).toBeLessThan(lo.vel.y - 0.5);
    expect(hi.pos.y).toBeLessThan(lo.pos.y - 0.2);
  });

  test('jumping produces a real upward physical impulse and consumes energy', () => {
    const engine = createTestEngine(3002, { initialEnergyFraction: 0.9, learningEnabled: false });
    const org = engine.organisms[0];
    org.genome.outputBias[ACTUATOR_INDEX.jump] = 4; // jump readout saturated
    org.pos.x = 0.5;
    org.pos.z = 0.5;
    org.pos.y = terrainHeight(0.5, 0.5, engine.seed) + org.derived.height / 2 + 0.01;
    org.vel = { x: 0, y: 0, z: 0 };
    org.grounded = true;
    org.jumpCooldown = 0;
    org.energy = 80;
    org.prevFoodDist = null;
    const groundY = terrainHeight(0.5, 0.5, engine.seed);
    engine.step();
    expect(org.stats.jumps).toBe(1);
    expect(org.vel.y).toBeGreaterThan(1.0);
    expect(org.pos.y).toBeGreaterThan(groundY + org.derived.height / 2 + 0.02);
    expect(org.grounded).toBe(false);
    expect(org.energy).toBeLessThan(80);
    expect(org.stats.energySpent).toBeGreaterThan(0);
  });

  test('aerodynamic forces respond to airflow, air density and wind', () => {
    const morph = wingedMorph();
    const base = {
      morph,
      yaw: 0,
      pitch: 0,
      velocity: { x: 0, y: 0, z: 6 },
      wind: { x: 0, y: 0, z: 0 },
      airDensity: 1.225,
      flapDrive: 0,
      flapPhase: 0,
      wingAngleCmd: 0,
      sweepCmd: 0,
    };
    const moving = computeAerodynamics(base);
    const still = computeAerodynamics({ ...base, velocity: { x: 0, y: 0, z: 0 } });
    expect(Math.abs(moving.liftForce.y)).toBeGreaterThan(1);
    expect(Math.abs(still.liftForce.y)).toBeLessThan(1e-6);
    // More air density -> more lift and drag at the same airspeed.
    const thick = computeAerodynamics({ ...base, airDensity: 2.0 });
    const thin = computeAerodynamics({ ...base, airDensity: 0.4 });
    expect(thick.liftForce.y).toBeGreaterThan(thin.liftForce.y * 2);
    expect(Math.hypot(thick.dragForce.z, thick.dragForce.y)).toBeGreaterThan(Math.hypot(thin.dragForce.z, thin.dragForce.y) * 2);
    // A tailwind equal to body velocity removes relative airflow and therefore lift.
    const noAirflow = computeAerodynamics({ ...base, wind: { x: 0, y: 0, z: 6 } });
    expect(Math.abs(noAirflow.liftForce.y)).toBeLessThan(1e-6);
    // Headwind adds relative airflow, changing the force.
    const headwind = computeAerodynamics({ ...base, velocity: { x: 0, y: 0, z: 2 }, wind: { x: 0, y: 0, z: -4 } });
    expect(Math.abs(headwind.liftForce.y)).toBeGreaterThan(1);
    expect(headwind.airspeed).toBeCloseTo(6, 5);
  });

  test('gliding and powered flapping are distinct aerodynamic regimes', () => {
    const morph = wingedMorph();
    const common = {
      morph,
      yaw: 0,
      pitch: 0,
      velocity: { x: 0, y: 0, z: 6 },
      wind: { x: 0, y: 0, z: 0 },
      airDensity: 1.225,
      flapPhase: 0,
      wingAngleCmd: 0,
      sweepCmd: 0.6,
    };
    const glide = computeAerodynamics({ ...common, flapDrive: 0 });
    const flap = computeAerodynamics({ ...common, flapDrive: 1 });
    expect(glide.glidingActive).toBe(true);
    expect(glide.poweredActive).toBe(false);
    expect(glide.flapLiftUp).toBe(0);
    expect(glide.flapEnergyRate).toBe(0);
    expect(glide.glideLiftUp).toBeGreaterThan(glide.glideLiftMagnitude * 0.5);

    expect(flap.poweredActive).toBe(true);
    expect(flap.flapLiftUp).toBeGreaterThan(0.2 * morph.weight);
    expect(flap.flapEnergyRate).toBeGreaterThan(0);
    expect(flap.liftForce.y).toBeGreaterThan(glide.liftForce.y + 1);
    expect(Math.abs(flap.thrustForce.z)).toBeGreaterThan(0.1);
  });

  test('flight success requires sustained controlled movement, not a ballistic jump', () => {
    const empty = createEmptyStats();
    expect(qualifiesAsAnyFlyer(empty)).toBe(false);
    const ballistic = {
      ...createEmptyStats(),
      jumps: 8,
      airborneTime: 12,
      maxAltitudeAGL: 3.8,
      bestFoodHeight: 2,
      controlledFlightTime: 0,
      glideTime: 0.4,
      poweredFlightTime: 0.3,
    };
    expect(qualifiesAsGlider(ballistic)).toBe(false);
    expect(qualifiesAsPoweredFlyer(ballistic)).toBe(false);
    expect(qualifiesAsAnyFlyer(ballistic)).toBe(false);

    const shortGlide = { ...createEmptyStats(), bestGlideRun: 0.9, bestGlideRunDistance: 2 };
    expect(qualifiesAsGlider(shortGlide)).toBe(false);
    const glide = { ...createEmptyStats(), bestGlideRun: 1.3, bestGlideRunDistance: 1.1, controlledFlightTime: 2.0, glideTime: 1.3 };
    expect(qualifiesAsGlider(glide)).toBe(true);
    expect(qualifiesAsPoweredFlyer(glide)).toBe(false);

    const weakFlap = { ...createEmptyStats(), bestPoweredRun: 1.6, bestPoweredRunGain: 0.1, bestPoweredRunDistance: 1.0 };
    expect(qualifiesAsPoweredFlyer(weakFlap)).toBe(false);
    const hovering = { ...createEmptyStats(), bestPoweredRun: 2.0, bestPoweredRunGain: 1.0, bestPoweredRunDistance: 0.2 };
    expect(qualifiesAsPoweredFlyer(hovering)).toBe(false);
    const powered = { ...createEmptyStats(), bestPoweredRun: 1.6, bestPoweredRunGain: 0.4, bestPoweredRunDistance: 1.2, poweredFlightTime: 2.4, controlledFlightTime: 2.4 };
    expect(qualifiesAsPoweredFlyer(powered)).toBe(true);
    expect(qualifiesAsGlider(powered)).toBe(false);
    expect(qualifiesAsAnyFlyer(powered)).toBe(true);
  });
});
