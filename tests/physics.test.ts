import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/simulation/config';
import { SimulationEngine } from '../src/simulation/engine';
import { buoyantAcceleration, stepLocomotion } from '../src/physics/aquaticPhysics';
import type { PhysicsContext } from '../src/physics/aquaticPhysics';
import type { Organism } from '../src/simulation/types';

function smallConfig() {
  const c = defaultConfig('natural', 12345);
  c.population.initial = 8;
  c.population.carryingCapacity = 20;
  c.population.maturityAge = 4;
  c.population.reproductionThreshold = 40;
  c.population.reproductionCooldown = 3;
  c.environment.foodAbundance = 1.6;
  return c;
}

function ctx(over: Partial<PhysicsContext> = {}): PhysicsContext {
  return {
    waterDensity: 1025,
    current: [0, 0, 0],
    temperature: 17,
    oxygen: 0.92,
    pollution: 0,
    floorY: -28,
    width: 100,
    length: 100,
    depth: 30,
    time: 0,
    ...over,
  };
}

function prep(org: Organism, pos: [number, number, number] = [0, -10, 0]): Organism {
  org.pos = [...pos];
  org.vel = [0, 0, 0];
  org.startPos = [...pos];
  org.yaw = 0;
  org.pitch = 0;
  org.roll = 0;
  org.yawVel = 0;
  org.pitchVel = 0;
  org.energy = org.maxEnergy;
  org.health = 1;
  org.fatigue = 0;
  org.muscle = { stroke: 0, steer: 0, trim: 0, heave: 0, burst: 0, phase: 0, effort: 0 };
  return org;
}

describe('aquatic physics and ecosystem fundamentals', () => {
  it('gravity and buoyancy respond to tissue density', () => {
    const e = new SimulationEngine(smallConfig(), 12345);
    const light = prep(e.organisms[0]);
    light.genome.morphology.buoyancy = 1; // low tissue density
    const heavy = prep(e.organisms[1]);
    heavy.genome.morphology.buoyancy = 0; // dense tissue
    expect(buoyantAcceleration(light, 1025)).toBeGreaterThan(0);
    expect(buoyantAcceleration(heavy, 1025)).toBeLessThan(0);
    for (let i = 0; i < 45; i++) {
      stepLocomotion(light, 1 / 30, ctx({ floorY: -100, current: [0, 0, 0] }));
      stepLocomotion(heavy, 1 / 30, ctx({ floorY: -100, current: [0, 0, 0] }));
    }
    expect(light.vel[1]).toBeGreaterThan(0.05);
    expect(light.pos[1]).toBeGreaterThan(-10);
    expect(heavy.vel[1]).toBeLessThan(-0.05);
    expect(heavy.pos[1]).toBeLessThan(-10);
  });

  it('drag opposes relative motion and water currents carry passive bodies', () => {
    const e = new SimulationEngine(smallConfig(), 2468);
    const a = prep(e.organisms[0]);
    a.vel = [2, 0, 0];
    stepLocomotion(a, 1 / 30, ctx());
    expect(a.vel[0]).toBeLessThan(2);
    expect(a.vel[0]).toBeGreaterThan(0);

    const passive = prep(e.organisms[1]);
    for (let i = 0; i < 90; i++) stepLocomotion(passive, 1 / 30, ctx({ current: [0.8, 0, 0] }));
    expect(passive.vel[0]).toBeGreaterThan(0.4);
    expect(passive.pos[0]).toBeGreaterThan(1);
  });

  it('swimming forces generate real forward displacement and cost energy', () => {
    const e = new SimulationEngine(smallConfig(), 999);
    const swimmer = prep(e.organisms[0]);
    swimmer.muscle.stroke = 1;
    const idle = prep(e.organisms[1]);
    let lastRes = stepLocomotion(swimmer, 1 / 30, ctx());
    for (let i = 0; i < 119; i++) lastRes = stepLocomotion(swimmer, 1 / 30, ctx());
    expect(swimmer.pos[2]).toBeGreaterThan(0.8);
    expect(swimmer.vel[2]).toBeGreaterThan(0.3);
    expect(lastRes.mechanicalCostFactor).toBeGreaterThan(0.4);
    const idleRes = stepLocomotion(idle, 1 / 30, ctx());
    expect(idleRes.mechanicalCostFactor).toBe(0);
    expect(idle.pos[2]).toBeCloseTo(0, 6);
    expect(swimmer.distanceTravelled).toBe(0); // engine updates this, not the pure step
    const before = e.organisms[3].energySpent;
    e.step(1 / 30);
    expect(e.organisms[3].energySpent).toBeGreaterThan(before);
    expect(e.counters.totalEnergySpent).toBeGreaterThan(0);
  });

  it('collisions keep bodies inside the seafloor and boundaries', () => {
    const e = new SimulationEngine(smallConfig(), 22);
    const org = prep(e.organisms[0], [0, -10.4, 0]);
    org.vel[1] = -2;
    const res = stepLocomotion(org, 1 / 30, ctx({ floorY: -10.5 }));
    expect(res.collided).toBe(true);
    expect(org.pos[1]).toBeGreaterThanOrEqual(-10.5 + 0.35 - 1e-9);
    expect(org.vel[1]).toBeGreaterThanOrEqual(0);
    const wall = prep(e.organisms[1], [49.6, -10, 0]);
    wall.vel[0] = 3;
    stepLocomotion(wall, 1 / 30, ctx({ floorY: -28 }));
    expect(wall.pos[0]).toBeLessThanOrEqual(50 - 1.2 + 1e-9);
    expect(wall.vel[0]).toBeLessThanOrEqual(0);
  });

  it('feeding consumes food, restores energy and never exceeds capacity', () => {
    const e = new SimulationEngine(smallConfig(), 333);
    const org = e.organisms[0];
    const patch = e.foods.find((f) => f.kind === 'phytoplankton' && f.energy > 1)!;
    org.pos = [...patch.pos];
    org.energy = 10;
    const foodBefore = patch.energy;
    (e as unknown as { feed(o: Organism, dt: number): void }).feed(org, 1 / 30);
    expect(org.energy).toBeGreaterThan(10);
    expect(org.foodConsumed).toBeGreaterThan(0);
    expect(org.foodEnergyConsumed).toBeGreaterThan(0);
    expect(patch.energy).toBeLessThan(foodBefore);
    expect(patch.energy).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 600; i++) (e as unknown as { feed(o: Organism, dt: number): void }).feed(org, 1 / 30);
    expect(org.energy).toBeLessThanOrEqual(org.maxEnergy + 1e-9);
  });

  it('food regeneration respects light, dt and capacity', () => {
    const e = new SimulationEngine(smallConfig(), 444);
    const patch = e.foods.find((f) => f.kind === 'phytoplankton')!;
    const priv = e as unknown as { regenerateFood(dt: number, env: ReturnType<SimulationEngine['getEffectiveEnvironment']>): void };
    const env = e.getEffectiveEnvironment();
    patch.energy = 0;
    env.light = 0;
    priv.regenerateFood(20, env);
    expect(patch.energy).toBe(0);
    env.light = 0.9;
    env.foodAbundance = 1;
    env.pollution = 0;
    priv.regenerateFood(1, env);
    const afterOne = patch.energy;
    expect(afterOne).toBeGreaterThan(0);
    patch.energy = 0;
    priv.regenerateFood(2, env);
    expect(patch.energy).toBeCloseTo(afterOne * 2, 4);
    patch.energy = patch.maxEnergy - 0.0001;
    priv.regenerateFood(100, env);
    expect(patch.energy).toBeLessThanOrEqual(patch.maxEnergy + 1e-9);
  });

  it('predators can kill and consume prey; dead organisms cannot reproduce', () => {
    const cfg = defaultConfig('predator-prey', 77);
    cfg.population.initial = 12;
    cfg.population.carryingCapacity = 30;
    const e = new SimulationEngine(cfg, 77);
    const pred = e.organisms.find((o) => o.genome.morphology.predation >= 0.5)!;
    const prey = e.organisms.find((o) => o.genome.morphology.predation < 0.2)!;
    expect(pred).toBeDefined();
    expect(prey).toBeDefined();
    prep(pred, [0, -10, 0]);
    prep(prey, [0.15, -10, 0]);
    prey.genome.morphology.camouflage = 0;
    prey.genome.morphology.armour = 0;
    prey.genome.morphology.length = 0.45;
    prey.genome.morphology.widthRatio = 0.25;
    pred.genome.morphology.predation = 1;
    pred.genome.morphology.length = 0.8;
    pred.genome.morphology.widthRatio = 0.4;
    const hunter = e as unknown as { handlePredatorPrey(dt: number): void };
    for (let i = 0; i < 25 && prey.alive; i++) {
      pred.attackCooldown = 0;
      pred.muscle.burst = 1;
      hunter.handlePredatorPrey(1 / 30);
    }
    expect(prey.alive).toBe(false);
    expect(pred.kills).toBeGreaterThanOrEqual(1);
    expect(e.counters.totalKills).toBeGreaterThanOrEqual(1);
    expect(e.counters.totalHuntAttempts).toBeGreaterThanOrEqual(1);
    expect(e.organisms.includes(prey)).toBe(false);
    expect(e.foods.some((f) => f.kind === 'carrion')).toBe(true);

    // A dead organism cannot breed even with a full reserve.
    const before = e.counters.births;
    pred.energy = pred.maxEnergy;
    pred.age = 999;
    (e as unknown as { killOrganism(o: Organism, cause: string): void }).killOrganism(pred, 'age');
    pred.energy = pred.maxEnergy;
    pred.reproductionCooldown = 0;
    (e as unknown as { handleReproduction(): void }).handleReproduction();
    expect(e.counters.births).toBe(before);
  });

  it('energy exhaustion is lethal and population statistics stay consistent', () => {
    const e = new SimulationEngine(smallConfig(), 555);
    const initial = e.organisms.length;
    const victim = e.organisms[0];
    victim.energy = -1;
    victim.health = 0.0001;
    (e as unknown as { handleDeaths(dt: number, env: ReturnType<SimulationEngine['getEffectiveEnvironment']>): void }).handleDeaths(0.1, e.getEffectiveEnvironment());
    expect(victim.alive).toBe(false);
    expect(victim.deathCause).toBe('starvation');
    expect(e.organisms.includes(victim)).toBe(false);
    expect(e.counters.deaths).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 300; i++) e.step(1 / 30);
    const s = e.getLiveSummary();
    expect(s.population).toBe(e.organisms.length);
    expect(s.population).toBe(initial + e.counters.births - e.counters.deaths);
    expect(s.predators + s.prey).toBe(s.population);
    expect(s.speciesCount).toBeGreaterThanOrEqual(0);
    expect(s.foodStock).toBeLessThanOrEqual(e.foods.reduce((a, f) => a + f.maxEnergy, 0) + 1e-6);
  });
});
