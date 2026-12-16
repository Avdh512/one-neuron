export interface OrganismStats {
  distanceTraveled: number;
  foodConsumed: number;
  energyGained: number;
  energySpent: number;
  collisions: number;
  hardLandings: number;
  jumps: number;
  maxAltitudeAGL: number;
  bestFoodHeight: number;
  bestTier: number;
  /** number of apples consumed in each vertical band 0..8 */
  tierConsumed: number[];
  airborneTime: number;
  controlledFlightTime: number;
  poweredFlightTime: number;
  glideTime: number;
  maxSustainedFlightTime: number;
  flightDistance: number;
  flightEnergy: number;
  flightEfficiencySum: number;
  flightEfficiencyTime: number;
  /** current continuous runs */
  currentControlledRun: number;
  currentControlledDistance: number;
  currentControlledStartAlt: number;
  currentPoweredRun: number;
  currentPoweredDistance: number;
  currentPoweredStartAlt: number;
  currentGlideRun: number;
  currentGlideDistance: number;
  currentGlideStartAlt: number;
  /** best runs */
  bestPoweredRun: number;
  bestPoweredRunGain: number;
  bestPoweredRunDistance: number;
  bestGlideRun: number;
  bestGlideRunDistance: number;
  poweredDistanceTotal: number;
  glideDistanceTotal: number;
  maxFlightAltitude: number;
  deathTime: number | null;
}

export function createEmptyStats(): OrganismStats {
  return {
    distanceTraveled: 0,
    foodConsumed: 0,
    energyGained: 0,
    energySpent: 0,
    collisions: 0,
    hardLandings: 0,
    jumps: 0,
    maxAltitudeAGL: 0,
    bestFoodHeight: 0,
    bestTier: -1,
    tierConsumed: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    airborneTime: 0,
    controlledFlightTime: 0,
    poweredFlightTime: 0,
    glideTime: 0,
    maxSustainedFlightTime: 0,
    flightDistance: 0,
    flightEnergy: 0,
    flightEfficiencySum: 0,
    flightEfficiencyTime: 0,
    currentControlledRun: 0,
    currentControlledDistance: 0,
    currentControlledStartAlt: 0,
    currentPoweredRun: 0,
    currentPoweredDistance: 0,
    currentPoweredStartAlt: 0,
    currentGlideRun: 0,
    currentGlideDistance: 0,
    currentGlideStartAlt: 0,
    bestPoweredRun: 0,
    bestPoweredRunGain: 0,
    bestPoweredRunDistance: 0,
    bestGlideRun: 0,
    bestGlideRunDistance: 0,
    poweredDistanceTotal: 0,
    glideDistanceTotal: 0,
    maxFlightAltitude: 0,
    deathTime: null,
  };
}

export function cloneStats(s: OrganismStats): OrganismStats {
  return { ...s, tierConsumed: s.tierConsumed.slice() };
}
