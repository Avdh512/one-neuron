import { describe, expect, test } from 'vitest';
import { createTestEngine } from './helpers';
import { terrainHeight } from '../core/terrain';
import { basalRate, brainRate, metabolicRates, jumpEnergyCost } from '../organisms/Metabolism';
import { SimulationClock } from '../core/SimulationClock';

describe('energy, food and the clock', () => {
  test('energy consumption formulas are consistent and scale with mass, brain size and flapping', () => {
    expect(basalRate(1)).toBeGreaterThan(basalRate(0.3));
    expect(brainRate(10, 30, false, 0)).toBeGreaterThan(brainRate(1, 5, false, 0));
    expect(brainRate(1, 5, true, 0.002)).toBeGreaterThan(brainRate(1, 5, false, 0.002));
    const rates = metabolicRates(0.5, 6, 14, 3, true, true, 0.002, 0.4);
    expect(rates.total).toBeCloseTo(rates.basal + rates.brain + rates.learning + rates.locomotion + rates.flap, 12);
    expect(rates.flap).toBeGreaterThan(0);
    expect(metabolicRates(0.5, 6, 14, 3, true, true, 0.002, 0).total).toBeLessThan(rates.total);
    // Jump cost rises with mass and with the square of take-off speed.
    expect(jumpEnergyCost(1, 4)).toBeGreaterThan(jumpEnergyCost(0.5, 4));
    expect(jumpEnergyCost(0.5, 4)).toBeGreaterThan(jumpEnergyCost(0.5, 2));
  });

  test('consuming an apple increases energy, hides the apple and records the achievement', () => {
    const engine = createTestEngine(4101, { initialEnergyFraction: 0.3, generationDuration: 20, learningEnabled: false });
    const org = engine.organisms[0];
    const apple = engine.apples.find((a) => a.tier === 0 && a.available);
    expect(apple).toBeDefined();
    if (!apple) return;
    org.pos.x = apple.x - 0.03;
    org.pos.z = apple.z;
    org.pos.y = terrainHeight(org.pos.x, org.pos.z, engine.seed) + org.derived.height / 2 + 0.005;
    org.vel = { x: 0, y: 0, z: 0 };
    org.energy = 20;
    org.prevFoodDist = null;
    const energyBefore = org.energy;
    const bestBefore = org.stats.bestFoodHeight;
    engine.step();
    expect(org.alive).toBe(true);
    expect(org.energy).toBeGreaterThan(energyBefore);
    expect(org.stats.foodConsumed).toBeGreaterThanOrEqual(1);
    expect(org.stats.energyGained).toBeGreaterThan(20);
    expect(org.stats.bestFoodHeight).toBeGreaterThanOrEqual(0.2);
    expect(org.stats.bestFoodHeight).toBeGreaterThan(bestBefore);
    expect(apple.available).toBe(false);
    expect(apple.regenTimer).toBeGreaterThan(0);
    const snap = engine.getSnapshot();
    expect(snap.summary.foodReachesTotal).toBeGreaterThanOrEqual(1);
    expect(snap.summary.bestFoodHeightAllTime).toBeGreaterThanOrEqual(0.2);
  });

  test('pausing the clock prevents any simulation progression; resuming and speed changes work', () => {
    const clock = new SimulationClock(1 / 60, 240);
    clock.speed = 1;
    expect(clock.tick(1 / 60)).toBe(1);
    clock.paused = true;
    let steps = 0;
    for (let i = 0; i < 120; i++) steps += clock.tick(1 / 60);
    expect(steps).toBe(0);
    // The accumulator did not run while paused.
    const beforeResume = clock.accumulator;
    expect(beforeResume).toBeLessThan(1 / 60);
    clock.paused = false;
    clock.speed = 10;
    const resumed = clock.tick(1 / 60);
    expect(resumed).toBeGreaterThanOrEqual(9);
    expect(resumed).toBeLessThanOrEqual(10);
    clock.speed = 0.5;
    let half = 0;
    for (let i = 0; i < 120; i++) half += clock.tick(1 / 60);
    expect(half).toBeGreaterThanOrEqual(59);
    expect(half).toBeLessThanOrEqual(61);
    // Paused clock also means a paused engine receives no step calls at all.
    clock.paused = true;
    clock.resetAccumulator();
    expect(clock.tick(0.1)).toBe(0);
  });
});
