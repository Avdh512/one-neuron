/**
 * Shared identifiers for the sensor and actuator interface.
 * Sensors have node ids 0..SENSORS.length-1.
 * Actuators ("readout devices", not computational neurons) have ids 100..100+ACTUATORS.length-1.
 * Evolvable computational neurons use ids >= 1000.
 */

export const SENSORS = [
  'foodProx',
  'foodBearingSin',
  'foodBearingCos',
  'foodElev',
  'energy',
  'hunger',
  'groundContact',
  'altitude',
  'verticalVelocity',
  'speedForward',
  'speedLateral',
  'horizontalSpeed',
  'airspeed',
  'bodyPitch',
  'bodyRoll',
  'obstacleProx',
  'obstacleBearingSin',
  'windForward',
  'windSide',
  'progress',
] as const;

export type SensorName = (typeof SENSORS)[number];
export const SENSOR_COUNT = SENSORS.length;
export const SENSOR_INDEX = Object.fromEntries(SENSORS.map((s, i) => [s, i])) as Record<SensorName, number>;

export const ACTUATORS = ['forward', 'turn', 'jump', 'sweep', 'flap', 'wingAngle', 'posture'] as const;
export type ActuatorName = (typeof ACTUATORS)[number];
export const ACTUATOR_COUNT = ACTUATORS.length;
export const ACTUATOR_INDEX = Object.fromEntries(ACTUATORS.map((s, i) => [s, i])) as Record<ActuatorName, number>;

export const ACTUATOR_NODE_BASE = 100;
export const NEURON_NODE_MIN = 1000;

export const ACT_LABEL: Record<ActuatorName, string> = {
  forward: 'Forward',
  turn: 'Turn',
  jump: 'Jump',
  sweep: 'Sweep',
  flap: 'Flap',
  wingAngle: 'Wing pitch',
  posture: 'Posture',
};

export const SENSOR_LABEL: Record<SensorName, string> = {
  foodProx: 'Food proximity',
  foodBearingSin: 'Food bearing sin',
  foodBearingCos: 'Food bearing cos',
  foodElev: 'Food elevation',
  energy: 'Energy level',
  hunger: 'Hunger',
  groundContact: 'Ground contact',
  altitude: 'Altitude AGL',
  verticalVelocity: 'Vertical velocity',
  speedForward: 'Forward speed',
  speedLateral: 'Lateral speed',
  horizontalSpeed: 'Horizontal speed',
  airspeed: 'Airspeed',
  bodyPitch: 'Body pitch',
  bodyRoll: 'Body roll',
  obstacleProx: 'Obstacle proximity',
  obstacleBearingSin: 'Obstacle bearing',
  windForward: 'Wind (forward)',
  windSide: 'Wind (lateral)',
  progress: 'Recent progress',
};

export const ACTIVATION_NAMES = ['tanh', 'sigmoid', 'relu', 'sin', 'gauss', 'linear'] as const;
export type ActivationName = (typeof ACTIVATION_NAMES)[number];

export function activate(type: number, x: number): number {
  switch (type) {
    case 0:
      return Math.tanh(x);
    case 1:
      return 1 / (1 + Math.exp(-clamp(x, -30, 30)));
    case 2:
      return Math.max(0, Math.min(x, 4));
    case 3:
      return Math.sin(x);
    case 4:
      return Math.exp(-x * x);
    case 5:
      return clamp(x, -4, 4);
    default:
      return Math.tanh(x);
  }
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function isSensorNode(id: number): boolean {
  return id >= 0 && id < SENSOR_COUNT;
}

export function isActuatorNode(id: number): boolean {
  return id >= ACTUATOR_NODE_BASE && id < ACTUATOR_NODE_BASE + ACTUATOR_COUNT;
}

export function isNeuronNode(id: number): boolean {
  return id >= NEURON_NODE_MIN;
}

export function actuatorNode(actuatorIndex: number): number {
  return ACTUATOR_NODE_BASE + actuatorIndex;
}

export function actuatorIndexOfNode(id: number): number {
  return id - ACTUATOR_NODE_BASE;
}

export function nodeName(id: number): string {
  if (isSensorNode(id)) return SENSOR_LABEL[SENSORS[id]];
  if (isActuatorNode(id)) return ACT_LABEL[ACTUATORS[actuatorIndexOfNode(id)]];
  return `Neuron ${id}`;
}
