/**
 * Energy economy. One energy unit is an abstract metabolic unit; all costs and
 * rewards live in the same unit so they are directly comparable.
 */
export interface MetabolicRates {
  basal: number;
  brain: number;
  learning: number;
  locomotion: number;
  flap: number;
  total: number;
}

export function basalRate(mass: number): number {
  return 0.82 + 0.35 * Math.pow(Math.max(mass, 0.02), 0.75);
}

export function brainRate(neuronCount: number, connectionCount: number, learningEnabled: boolean, learningRate: number): number {
  const structural = 0.035 + 0.025 * neuronCount + 0.005 * connectionCount;
  const plastic = learningEnabled ? 0.012 + learningRate * 6 : 0;
  return structural + plastic;
}

export function locomotionRate(mass: number, speed: number, grounded: boolean): number {
  const m = Math.max(mass, 0.02);
  const v = Math.max(0, speed);
  // Ground contact is cheaper than propelling the whole body through air.
  return 0.05 * m * v * v + (grounded ? 0.03 : 0.045) * Math.sqrt(m) * v;
}

export function metabolicRates(
  mass: number,
  neuronCount: number,
  connectionCount: number,
  speed: number,
  grounded: boolean,
  learningEnabled: boolean,
  learningRate: number,
  flapEnergyRate: number,
): MetabolicRates {
  const basal = basalRate(mass);
  const brain = brainRate(neuronCount, connectionCount, learningEnabled, learningRate);
  const learning = 0;
  const locomotion = locomotionRate(mass, speed, grounded);
  const flap = Math.max(0, flapEnergyRate);
  return { basal, brain, learning, locomotion, flap, total: basal + brain + learning + locomotion + flap };
}

export function jumpEnergyCost(mass: number, jumpSpeed: number): number {
  return 0.3 * Math.max(mass, 0.02) * jumpSpeed * jumpSpeed;
}

export function fallImpactEnergyCost(mass: number, impactSpeed: number): number {
  if (impactSpeed <= 8) return 0;
  return 0.04 * Math.max(mass, 0.02) * (impactSpeed - 5) * (impactSpeed - 5);
}
