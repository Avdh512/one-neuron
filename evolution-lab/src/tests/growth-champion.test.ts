import { describe, expect, test } from 'vitest';
import { createTestEngine, digestEngine } from './helpers';
import { GROWTH_TIME_SECONDS, JUVENILE_GROWTH } from '../organisms/Morphology';
import { SimulationEngine } from '../core/SimulationEngine';
import { COLOR_PALETTE, paletteColorName, paletteHueFor } from '../organisms/palette';

describe('lifetime growth & altitude champion archive', () => {
  test('organisms hatch small, grow into their adult body plan over time and spend energy growing', () => {
    const engine = createTestEngine(7001, { initialEnergyFraction: 0.85, generationDuration: 30, learningEnabled: false });
    const org = engine.organisms[0];
    expect(org.growth).toBeCloseTo(JUVENILE_GROWTH, 6);
    expect(org.bodyScale).toBeLessThan(0.62);
    expect(org.derived.length).toBeLessThan(org.genome.morph.length * 0.65);
    expect(org.derived).not.toBe(org.genome.morph);
    const snap0 = engine.getSnapshot().organisms.find((o) => o.id === org.id)!;
    expect(snap0.growth).toBeCloseTo(org.bodyScale, 6);
    // 10 simulated seconds (600 ticks): a well-fed juvenile should be well on its way to adult size.
    for (let i = 0; i < 600; i++) engine.step();
    expect(org.growth).toBeGreaterThan(JUVENILE_GROWTH + 0.25);
    expect(org.growth).toBeLessThanOrEqual(1);
    expect(org.bodyScale).toBeGreaterThan(snap0.growth + 0.2);
    expect(org.derived.length).toBeGreaterThan(snap0.growth * 0.99 * org.genome.morph.length);
    expect(org.stats.energySpent).toBeGreaterThan(0);
    // Growth requires time proportional to GROWTH_TIME_SECONDS, never instant.
    expect(GROWTH_TIME_SECONDS).toBeGreaterThanOrEqual(8);
    // Even a starving juvenile barely grows (condition factor drops).
    const starved = createTestEngine(7002, { initialEnergyFraction: 0.12, generationDuration: 30, learningEnabled: false });
    const sOrg = starved.organisms[0];
    sOrg.energy = 1;
    for (let i = 0; i < 120; i++) starved.step();
    expect(sOrg.growth).toBeLessThan(JUVENILE_GROWTH + 0.05);
  });

  test('only five colours exist and each name is "Individual Colour" matching its genome', () => {
    const engine = createTestEngine(7004);
    const paletteNames = COLOR_PALETTE.map((c) => c.name);
    expect(paletteNames).toEqual(['Green', 'Red', 'Blue', 'Black', 'Pink']);
    const paletteHues = COLOR_PALETTE.map((c) => c.hue);
    const seenColours = new Set<string>();
    for (const org of engine.organisms) {
      expect(paletteHues).toContain(org.genome.morph.hue);
      expect(org.genome.morph.hue).toBe(paletteHueFor(org.genome.morph.hue));
      const colour = paletteColorName(org.genome.morph.hue);
      expect(paletteNames).toContain(colour);
      const parts = org.name.split(' ');
      expect(parts.length).toBe(2);
      expect(parts[1]).toBe(colour);
      expect(parts[0].length).toBeGreaterThan(2);
      seenColours.add(colour);
    }
    expect(engine.organisms.every((o) => o.name === `${o.name.split(' ')[0]} ${paletteColorName(o.genome.morph.hue)}`)).toBe(true);
    expect(seenColours.size).toBeGreaterThanOrEqual(2);
    // Mutating colour stays inside the five-colour palette.
    const e2 = createTestEngine(7005, { morphMutationRate: 1 });
    const before = e2.organisms[0].genome.morph.hue;
    for (let i = 0; i < 120; i++) e2.step();
    expect(paletteHues).toContain(e2.organisms[0].genome.morph.hue);
    expect(paletteHues).toContain(before);
  });

  test('the all-time altitude record holder is frozen with genome, weights and stats', () => {
    const engine = createTestEngine(7003, { initialEnergyFraction: 0.9, generationDuration: 20, learningEnabled: true });
    engine.runSteps(160);
    const champ = engine.altitudeChampion;
    expect(champ).not.toBeNull();
    if (!champ) return;
    expect(champ.name.length).toBeGreaterThan(0);
    const summaryPeak = engine.getSnapshot().summary.bestAltitudeAllTime;
    expect(champ.maxAltitudeAGL).toBeGreaterThanOrEqual(summaryPeak - 1e-9);
    expect(champ.maxAltitudeAGL).toBeCloseTo(summaryPeak, 9);
    expect(champ.genome.neurons.length).toBeGreaterThanOrEqual(1);
    expect(champ.effectiveWeights).toHaveLength(champ.genome.connections.length);
    expect(champ.inheritedWeights).toHaveLength(champ.genome.connections.length);
    expect(champ.effectiveWeights.every((w) => Number.isFinite(w))).toBe(true);
    expect(champ.stats.maxAltitudeAGL).toBeGreaterThanOrEqual(0);
    expect(champ.growthAtCapture).toBeGreaterThanOrEqual(0.4);
    expect(champ.growthAtCapture).toBeLessThanOrEqual(1.25);
    // The replay holds only this champion's sampled trajectory around the record.
    expect(champ.replay.length).toBeGreaterThanOrEqual(2);
    expect(champ.replay.some((f) => f.t <= 0)).toBe(true);
    for (let i = 0; i < champ.replay.length; i++) {
      const f = champ.replay[i];
      expect(Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.z)).toBe(true);
      expect(f.growth).toBeGreaterThan(0.35);
      expect(f.altitudeAGL).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(f.t).toBeGreaterThanOrEqual(champ.replay[i - 1].t);
    }
    const replayFrames = champ.replay.length;
    engine.runSteps(200);
    // The champion's replay only grows within its short post-record window and is frozen afterwards.
    expect(engine.altitudeChampion?.replay.length).toBeGreaterThanOrEqual(replayFrames);
    expect(engine.altitudeChampion?.replay.length).toBeLessThan(300);
    const snap = engine.getSnapshot();
    expect(snap.altitudeChampion?.organismId).toBe(champ.organismId);
    const exported = engine.exportAltitudeChampion() as { kind?: string; effectiveWeights?: number[]; genome?: unknown; maxAltitudeAGL?: number };
    expect(exported.kind).toBe('altitude-champion');
    expect(exported.effectiveWeights).toHaveLength(champ.effectiveWeights.length);
    expect(exported.genome).toBeDefined();
    // The record survives JSON save/load exactly, including weights and genome.
    const restored = SimulationEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())));
    expect(restored.altitudeChampion).toEqual(champ);
    expect(restored.altitudeChampion?.effectiveWeights).toEqual(champ.effectiveWeights);
    expect(digestEngine(restored)).toBe(digestEngine(engine));
  });
});
