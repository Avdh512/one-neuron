import {
  areaToVolume,
  clampNumber,
  dragShapeFactor,
  locomotorCapability,
  tissueDensity,
} from '../simulation/morphology';
import type { EnvironmentConfig, Organism } from '../simulation/types';

/**
 * Simplified, stable aquatic physics.
 *
 * We deliberately do not run CFD. The ocean is represented by an analytic
 * local velocity field; each body integrates thrust from its own muscle
 * commands, buoyancy from tissue density, and quadratic + viscous drag relative
 * to the water. These cause-and-effect relationships are enough for swimming,
 * drifting, hovering and sinking to emerge from morphology and neural output.
 */

export const GRAVITY = 9.81;
export const FIXED_DT = 1 / 30;

export interface PhysicsContext {
  waterDensity: number;
  current: [number, number, number];
  temperature: number;
  oxygen: number;
  pollution: number;
  floorY: number;
  width: number;
  length: number;
  depth: number;
  /** accumulated simulated seconds, used for slow current meander */
  time: number;
}

export interface LocomotionResult {
  moved: number;
  collided: boolean;
  speed: number;
  speedRelWater: number;
  mechanicalCostFactor: number;
  forward: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
  viscosityDrag: number;
}

/** Local water velocity (m/s): directional flow + slow spatial meander. */
export function currentAt(
  x: number,
  y: number,
  z: number,
  env: Pick<EnvironmentConfig, 'currentSpeed' | 'currentDirection' | 'clarity'>,
  time: number,
): [number, number, number] {
  if (env.currentSpeed <= 0) return [0, 0, 0];
  const angle = (env.currentDirection * Math.PI) / 180;
  const bx = Math.cos(angle);
  const bz = Math.sin(angle);
  const depthMod = 0.82 + 0.26 * Math.sin(y * 0.09 + time * 0.07 + x * 0.025);
  const meander = 0.24 * Math.sin(x * 0.035 + z * 0.03 + time * 0.09 + y * 0.05);
  const speed = env.currentSpeed;
  return [
    speed * (bx * depthMod - bz * meander),
    speed * 0.045 * Math.sin(x * 0.045 + time * 0.16 + z * 0.02),
    speed * (bz * depthMod + bx * meander),
  ];
}

export function forwardVector(yaw: number, pitch: number): [number, number, number] {
  const cp = Math.cos(pitch);
  return [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
}

export function rightVector(yaw: number): [number, number, number] {
  return [Math.cos(yaw), 0, -Math.sin(yaw)];
}

export function upVector(yaw: number, pitch: number): [number, number, number] {
  const f = forwardVector(yaw, pitch);
  const r = rightVector(yaw);
  // forward x right = dorsal up axis
  return [
    f[1] * r[2] - f[2] * r[1],
    f[2] * r[0] - f[0] * r[2],
    f[0] * r[1] - f[1] * r[0],
  ];
}

/**
 * Step one organism's body through the water for dt seconds.
 * Reads org.muscle commands (stroke, steer, trim, heave, burst) and mutates
 * position, velocity, orientation, phase and smoothed effort.
 */
export function stepLocomotion(org: Organism, dt: number, ctx: PhysicsContext): LocomotionResult {
  const m = org.genome.morphology;
  const previous: [number, number, number] = [org.pos[0], org.pos[1], org.pos[2]];
  const stroke = clampNumber(org.muscle.stroke, 0, 1);
  const burst = clampNumber(org.muscle.burst, 0, 1);
  const steer = clampNumber(org.muscle.steer, -1, 1);
  const trim = clampNumber(org.muscle.trim, -1, 1);
  const heave = clampNumber(org.muscle.heave, -1, 1);

  // Mechanical effort responds to the actual motor commands with inertia.
  const targetEffort = clampNumber(stroke * 0.82 + burst, 0, 1.5);
  org.muscle.effort += (targetEffort - org.muscle.effort) * Math.min(1, dt * 4);

  // Stroke oscillator speed follows effort and body undulation trait.
  const beatRate = 2.2 + stroke * 8.4 + burst * 10.5;
  org.phase += dt * beatRate * (0.6 + 0.45 * m.undulation);
  if (org.phase > Math.PI * 2) org.phase -= Math.PI * 2;
  org.muscle.phase = org.phase;

  // Fatigue builds during sustained effort and recovers at rest. Fatigue
  // resistance slows accumulation; a fast burst costs a little extra.
  const fatigueTarget = clampNumber((stroke * 0.62 + burst * 0.5) * (1 - 0.55 * m.fatigueResistance), 0, 1);
  const fatigueRate = fatigueTarget > org.fatigue ? 0.55 * (1 - 0.4 * m.fatigueResistance) : 1.15 * (0.5 + m.fatigueResistance);
  org.fatigue += (fatigueTarget - org.fatigue) * Math.min(1, dt * fatigueRate);

  // Vitality: exhausted or starving bodies generate less thrust.
  const energyRatio = org.energy / org.maxEnergy;
  const vitality =
    clampNumber(0.42 + 0.72 * energyRatio, 0.42, 1) *
    clampNumber(0.55 + 0.45 * org.health, 0.55, 1) *
    clampNumber(1 - org.fatigue * 0.4, 0.55, 1);
  const oxygenFactor = clampNumber(0.45 + 0.62 * ctx.oxygen - ctx.pollution * 0.18, 0.25, 1.05);
  const capability = locomotorCapability(m);
  const powerTrait = clampNumber(m.maxSpeed / 2, 0.45, 2.3);

  // Turning around the vertical axis and pitching via fin / body trim.
  const finAuthority = 0.52 + 0.48 * m.finSize;
  const flexibilityFactor = 0.72 + 0.28 * m.flexibility;
  const yawAccel = steer * 7.8 * finAuthority * flexibilityFactor * vitality;
  const pitchAccel = trim * 4.8 * (0.45 + 0.55 * m.finSize + 0.2 * m.tailSize) * vitality;
  // A fast start can kick the yaw axis slightly, coupling burst and steering.
  const burstKick = steer * burst * 1.3 * dt;
  org.yawVel += (yawAccel * dt + burstKick);
  org.pitchVel += pitchAccel * dt;
  const yawDamp = Math.exp(-3.4 * dt);
  const pitchDamp = Math.exp(-4.2 * dt);
  org.yawVel *= yawDamp;
  org.pitchVel *= pitchDamp;
  org.yawVel = clampNumber(org.yawVel, -4.5, 4.5);
  org.pitchVel = clampNumber(org.pitchVel, -2.8, 2.8);
  org.yaw += org.yawVel * dt;
  org.pitch += org.pitchVel * dt;
  const pitchLimit = 1.02; // about 58° up or down
  if (org.pitch > pitchLimit) {
    org.pitch = pitchLimit;
    org.pitchVel *= -0.2;
  } else if (org.pitch < -pitchLimit) {
    org.pitch = -pitchLimit;
    org.pitchVel *= -0.2;
  }
  if (org.yaw > Math.PI * 2) org.yaw -= Math.PI * 2;
  if (org.yaw < -Math.PI * 2) org.yaw += Math.PI * 2;

  // Visual roll: banks into turns and sways slightly with the tail beat.
  const targetRoll = -steer * 0.35 + Math.sin(org.phase) * stroke * 0.08 * m.flexibility;
  org.roll += (targetRoll - org.roll) * Math.min(1, dt * 5);

  const forward = forwardVector(org.yaw, org.pitch);
  const right = rightVector(org.yaw);
  const pulseFactor = 1 + 0.1 * Math.sin(org.phase * 2);
  const thrustAccel =
    (3.3 * Math.pow(stroke, 1.35) + 1.9 * Math.pow(burst, 1.4)) *
    powerTrait *
    capability *
    vitality *
    oxygenFactor *
    pulseFactor;

  // Lateral recoil from the tail / appendage stroke. Symmetric strokes cancel
  // over a full beat; drag converts the oscillating motion into wiggle.
  const recoilMag =
    Math.sin(org.phase) * (stroke * 0.34 + burst * 0.46) * m.flexibility * capability * powerTrait * vitality;
  // Heave: active vertical swimming using appendages and fins.
  const heaveAuthority = 0.62 + 0.38 * clampNumber(m.appendageCount / 4, 0, 1) + 0.28 * m.finSize + 0.15 * m.undulation;
  const heaveAccel = heave * 1.35 * heaveAuthority * vitality * oxygenFactor;

  const density = tissueDensity(m, ctx.waterDensity);
  // Positive when the body is lighter than the water around it.
  const buoyantAccel = GRAVITY * (ctx.waterDensity / density - 1);

  let ax = forward[0] * thrustAccel + right[0] * recoilMag;
  let ay = forward[1] * thrustAccel + right[1] * recoilMag + buoyantAccel + heaveAccel;
  let az = forward[2] * thrustAccel + right[2] * recoilMag;

  // Hydrodynamic drag relative to the moving water.
  const relX = org.vel[0] - ctx.current[0];
  const relY = org.vel[1] - ctx.current[1];
  const relZ = org.vel[2] - ctx.current[2];
  const relSpeed = Math.sqrt(relX * relX + relY * relY + relZ * relZ);
  const quadCoeff = 0.16 * areaToVolume(m) * dragShapeFactor(m);
  const viscousLoad = 0.32 * (1 + ctx.pollution * 0.2) + 0.06 * (ctx.oxygen < 0.4 ? 1 : 0);
  const relDrag = viscousLoad + quadCoeff * relSpeed;
  ax -= relDrag * relX;
  ay -= relDrag * 1.32 * relY; // broader vertical projected area
  az -= relDrag * relZ;

  org.vel[0] += ax * dt;
  org.vel[1] += ay * dt;
  org.vel[2] += az * dt;
  // Hard safety clamp at extreme currents/edge cases; ordinary swimming never
  // comes close (max ~ 3–4 m/s).
  const speedAbs = Math.sqrt(org.vel[0] ** 2 + org.vel[1] ** 2 + org.vel[2] ** 2);
  if (speedAbs > 8) {
    const k = 8 / speedAbs;
    org.vel[0] *= k;
    org.vel[1] *= k;
    org.vel[2] *= k;
  }
  org.pos[0] += org.vel[0] * dt;
  org.pos[1] += org.vel[1] * dt;
  org.pos[2] += org.vel[2] * dt;

  // --- World boundaries and seafloor ---
  let collided = false;
  const halfW = ctx.width * 0.5 - 1.2;
  const halfL = ctx.length * 0.5 - 1.2;
  if (org.pos[0] < -halfW) {
    org.pos[0] = -halfW;
    if (org.vel[0] < 0) org.vel[0] *= -0.25;
    collided = true;
  } else if (org.pos[0] > halfW) {
    org.pos[0] = halfW;
    if (org.vel[0] > 0) org.vel[0] *= -0.25;
    collided = true;
  }
  if (org.pos[2] < -halfL) {
    org.pos[2] = -halfL;
    if (org.vel[2] < 0) org.vel[2] *= -0.25;
    collided = true;
  } else if (org.pos[2] > halfL) {
    org.pos[2] = halfL;
    if (org.vel[2] > 0) org.vel[2] *= -0.25;
    collided = true;
  }
  const surfaceLimit = -0.55;
  if (org.pos[1] > surfaceLimit) {
    org.pos[1] = surfaceLimit;
    if (org.vel[1] > 0) org.vel[1] *= -0.15;
    collided = true;
  }
  const floorLimit = ctx.floorY + 0.35;
  if (org.pos[1] < floorLimit) {
    org.pos[1] = floorLimit;
    if (org.vel[1] < 0) org.vel[1] *= -0.22;
    org.vel[0] *= 0.82;
    org.vel[2] *= 0.82;
    collided = true;
  }
  // Never let a body escape the configured world depth.
  const deepest = -ctx.depth + 0.4;
  if (org.pos[1] < deepest) {
    org.pos[1] = deepest;
    if (org.vel[1] < 0) org.vel[1] = 0;
    collided = true;
  }
  if (collided) {
    org.yawVel *= 0.72;
    org.pitchVel *= 0.72;
  }

  const moved = Math.hypot(org.pos[0] - previous[0], org.pos[1] - previous[1], org.pos[2] - previous[2]);
  const speed = Math.hypot(org.vel[0], org.vel[1], org.vel[2]);
  const speedRelWater = Math.sqrt((org.vel[0] - ctx.current[0]) ** 2 + (org.vel[1] - ctx.current[1]) ** 2 + (org.vel[2] - ctx.current[2]) ** 2);

  // Mechanical energy cost before mass/basal scaling. This is deliberately a
  // function of actual motor effort, not distance: spinning costs energy too.
  const burstCost = 0.85 * Math.pow(burst, 1.5);
  const mechanicalCostFactor = 0.46 * Math.pow(stroke, 1.3) + burstCost;

  return {
    moved,
    collided,
    speed,
    speedRelWater,
    mechanicalCostFactor,
    forward,
    right,
    up: upVector(org.yaw, org.pitch),
    viscosityDrag: relDrag,
  };
}

/** Net upward buoyant acceleration (m/s²) at a given water density. */
export function buoyantAcceleration(org: Organism, waterDensity: number): number {
  const density = tissueDensity(org.genome.morphology, waterDensity);
  return GRAVITY * (waterDensity / density - 1);
}

/**
 * Basal metabolic cost per second before mass scaling: temperature and oxygen
 * stress both make maintenance more expensive. This is genuine cause/effect:
 * mismatched environments drain energy faster and injure the body elsewhere.
 */
export function environmentalStress(
  m: Organism['genome']['morphology'],
  env: Pick<EnvironmentConfig, 'temperature' | 'oxygen' | 'pollution'>,
): { thermal: number; hypoxia: number; pollution: number } {
  const comfortHalfWidth = 3.5 + m.temperatureTolerance * 13;
  const deviation = Math.abs(env.temperature - 16);
  const thermal = clampNumber(Math.max(0, deviation - comfortHalfWidth * 0.55) / (comfortHalfWidth * 1.2), 0, 2.5);
  const hypoxia = clampNumber((0.55 - env.oxygen) / 0.45, 0, 2) * (1.15 - 0.3 * m.fatigueResistance);
  const pollution = clampNumber(env.pollution, 0, 1) * (1.05 - 0.35 * m.armour);
  return { thermal, hypoxia, pollution };
}
