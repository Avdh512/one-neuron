import { clamp } from '../ai/constants';
import { MorphologyDerived, appendageAeroFactor } from '../organisms/Morphology';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AeroInput {
  morph: MorphologyDerived;
  yaw: number;
  pitch: number;
  velocity: Vec3;
  wind: Vec3;
  airDensity: number;
  /** max(0, flap actuator output), 0..1 */
  flapDrive: number;
  /** accumulated stroke phase (rad), used for future unsteady refinements */
  flapPhase: number;
  /** wing pitch actuator output, -1..1 */
  wingAngleCmd: number;
  /** wing sweep / extension actuator output, -1..1 */
  sweepCmd: number;
}

export interface AeroResult {
  /** total aerodynamic force (lift + drag + thrust) in newtons, world coords */
  force: Vec3;
  liftForce: Vec3;
  dragForce: Vec3;
  thrustForce: Vec3;
  /** world-up component of passive wing lift */
  glideLiftUp: number;
  /** world-up component of flapping lift */
  flapLiftUp: number;
  totalUpForce: number;
  /** wing lift excluding flapping (gliding) */
  glideLiftMagnitude: number;
  glidingActive: boolean;
  poweredActive: boolean;
  airspeed: number;
  alpha: number;
  liftCoefficient: number;
  wingAreaEffective: number;
  strokeSpeed: number;
  /** metabolic energy units per second while flapping */
  flapEnergyRate: number;
}

export interface Basis {
  forward: Vec3;
  up: Vec3;
  right: Vec3;
}

/** Body basis for a forward=+Z, up=+Y creature with yaw (about +Y) then pitch (nose-up positive). */
export function bodyBasis(yaw: number, pitch: number): Basis {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  return {
    forward: { x: sy * cp, y: sp, z: cy * cp },
    up: { x: -sy * sp, y: cp, z: -cy * sp },
    right: { x: cy, y: 0, z: -sy },
  };
}

/** Flat-plate lift curve with a soft stall beyond ~0.3 rad (17°). */
export function liftCoefficient(alpha: number): number {
  const a = clamp(alpha, -1.25, 1.25);
  const sign = a < 0 ? -1 : 1;
  const x = Math.abs(a);
  let cl: number;
  if (x <= 0.3) cl = 5.0 * x;
  else if (x <= 0.9) cl = 1.5 - ((x - 0.3) / 0.6) * 0.75;
  else cl = 0.75 - ((x - 0.9) / 0.35) * 0.3;
  return sign * Math.max(0.12, cl);
}

export function zeroVec(): Vec3 {
  return { x: 0, y: 0, z: 0 };
}

/**
 * Quasi-steady aerodynamic model.
 *
 *  - Passive wings produce lift from relative airflow: q·S·C_L(α) plus induced
 *    and profile drag. This is gliding.
 *  - Active flapping produces a quasi-steady stroke force from mean wing-tip
 *    speed (q_stroke·S·C_L,flap) directed along the body's lift axis, and a
 *    pitch-dependent thrust component. This is powered flight and costs energy.
 *  - Lift and drag are computed from velocity relative to the air, so wind and
 *    air density change the forces.
 */
export function computeAerodynamics(input: AeroInput): AeroResult {
  const { morph, yaw, pitch, velocity, wind } = input;
  const rho = Math.max(0.0001, input.airDensity);
  const basis = bodyBasis(yaw, pitch);
  const { forward, up } = basis;

  const vx = velocity.x - wind.x;
  const vy = velocity.y - wind.y;
  const vz = velocity.z - wind.z;
  const airspeed = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const q = 0.5 * rho * airspeed * airspeed;

  const flapDrive = clamp(input.flapDrive, 0, 1);
  const sweep = clamp(input.sweepCmd, -1, 1);
  const wingCmd = clamp(input.wingAngleCmd, -1, 1);

  let totalArea = 0;
  let areaPitchSum = 0;
  let flapLiftScalar = 0;
  let flapThrustScalar = 0;
  let flapEnergyRate = 0;
  let strokeWeighted = 0;
  let areaStrokeWeighted = 0;

  for (const a of morph.appendages) {
    const baseArea = 2 * a.span * a.chord * appendageAeroFactor(a);
    if (baseArea < 0.0004) continue;
    const ext = clamp(0.7 + 0.35 * sweep, 0.35, 1.05);
    const spanEff = a.span * ext;
    const area = 2 * spanEff * a.chord * appendageAeroFactor(a);
    const wingPitch = clamp(a.basePitch + 0.55 * wingCmd, -0.35, 1.05);

    totalArea += area;
    areaPitchSum += area * wingPitch;

    if (flapDrive > 0.001) {
      const stroke = 2.6 * a.flapFreq * spanEff * Math.sin(clamp(a.flapAmp, 0, 1.45)) * flapDrive;
      const qStroke = 0.5 * rho * stroke * stroke;
      const clFlap = clamp(2.2 * (wingPitch + 0.12), -0.5, 1.7);
      flapLiftScalar += qStroke * area * clFlap;
      flapThrustScalar += qStroke * area * 0.55 * clamp(0.55 - wingPitch, -0.25, 0.95);
      strokeWeighted += stroke * area;
      areaStrokeWeighted += area;
      // Profile + induced power proxy. Scales with swept area and stroke rate.
      flapEnergyRate += 0.16 * flapDrive * area * (a.flapAmp * a.flapFreq) * (1 + 0.25 * spanEff);
    }
  }

  // Passive (gliding) aerodynamics.
  let glideLiftScalar = 0;
  let glideCl = 0;
  let alpha = 0;
  let dragVector: Vec3 = zeroVec();
  const wingPitchArea = totalArea > 0 ? areaPitchSum / totalArea : 0.1;

  if (totalArea > 0.0005 && airspeed > 1e-4) {
    const u = vx * forward.x + vy * forward.y + vz * forward.z;
    const w = vx * up.x + vy * up.y + vz * up.z;
    const flowAngle = Math.atan2(w, Math.max(0.7, Math.abs(u)));
    alpha = clamp(wingPitchArea - flowAngle, -1.25, 1.25);
    glideCl = liftCoefficient(alpha);
    glideLiftScalar = q * totalArea * glideCl;
    const aspect = clamp(morph.meanWingAspect, 0.7, 12);
    const cdWing = clamp(0.045 + (glideCl * glideCl) / (Math.PI * aspect * 0.82), 0.02, 1.8);
    const dragWing = q * totalArea * cdWing;
    const cdBody = 0.32 * morph.frontalArea + 0.012 * morph.surfaceArea;
    const dragBody = q * cdBody;
    const dragMag = dragWing + dragBody;
    const inv = 1 / airspeed;
    dragVector = { x: -vx * inv * dragMag, y: -vy * inv * dragMag, z: -vz * inv * dragMag };
  }

  const glideLiftForce: Vec3 = {
    x: up.x * glideLiftScalar,
    y: up.y * glideLiftScalar,
    z: up.z * glideLiftScalar,
  };
  const flapLiftForce: Vec3 = {
    x: up.x * flapLiftScalar,
    y: up.y * flapLiftScalar,
    z: up.z * flapLiftScalar,
  };
  const fwdHlen = Math.hypot(Math.sin(yaw), Math.cos(yaw)) || 1;
  const fwdHx = Math.sin(yaw) / fwdHlen;
  const fwdHz = Math.cos(yaw) / fwdHlen;
  const thrustForce: Vec3 = {
    x: fwdHx * flapThrustScalar,
    y: 0,
    z: fwdHz * flapThrustScalar,
  };
  const liftForce: Vec3 = {
    x: glideLiftForce.x + flapLiftForce.x,
    y: glideLiftForce.y + flapLiftForce.y,
    z: glideLiftForce.z + flapLiftForce.z,
  };
  const force: Vec3 = {
    x: liftForce.x + thrustForce.x + dragVector.x,
    y: liftForce.y + dragVector.y,
    z: liftForce.z + thrustForce.z + dragVector.z,
  };

  const glideLiftUp = glideLiftForce.y;
  const flapLiftUp = flapLiftForce.y;
  const weight = morph.weight;
  const glidingActive = totalArea >= 0.012 && airspeed > 0.8 && glideLiftUp > 0.16 * weight;
  const poweredActive = flapDrive > 0.05 && flapLiftUp > 0.2 * weight && flapEnergyRate > 0;

  return {
    force,
    liftForce,
    dragForce: dragVector,
    thrustForce,
    glideLiftUp,
    flapLiftUp,
    totalUpForce: glideLiftUp + flapLiftUp,
    glideLiftMagnitude: glideLiftScalar,
    glidingActive,
    poweredActive,
    airspeed,
    alpha,
    liftCoefficient: glideCl,
    wingAreaEffective: totalArea,
    strokeSpeed: areaStrokeWeighted > 0 ? strokeWeighted / areaStrokeWeighted : 0,
    flapEnergyRate,
  };
}
