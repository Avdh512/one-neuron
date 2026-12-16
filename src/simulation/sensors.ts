/**
 * Explicit sensory and motor interface.
 *
 * SENSORS are the only information an organism's network can receive. Core
 * sensors are present from birth; optional sensors must evolve (each has a
 * small metabolic upkeep cost). Signals are normalised: directions in [-1, 1],
 * proximity / intensity values in [0, 1], energy in [-1, 1].
 *
 * OUTPUTS are the only way a network can influence the body. Networks emit
 * five continuous motor signals; locomotion itself is produced by the aquatic
 * physics model acting on those muscles.
 */

export interface SensorDef {
  key: string;
  label: string;
  group: 'Nutrition' | 'Threat' | 'Hunting' | 'Flow' | 'Environment' | 'Proprioception' | 'Internal';
  optional: boolean;
  description: string;
}

export const CORE_SENSORS: SensorDef[] = [
  { key: 'energy', label: 'Energy', group: 'Internal', optional: false, description: 'Energy reserve mapped from [-1, 1] (full = +1).' },
  { key: 'foodForward', label: 'Food fore', group: 'Nutrition', optional: false, description: 'Direction to nearest detectable food patch, forward axis.' },
  { key: 'foodLateral', label: 'Food lateral', group: 'Nutrition', optional: false, description: 'Direction to nearest detectable food patch, right axis.' },
  { key: 'foodVertical', label: 'Food vertical', group: 'Nutrition', optional: false, description: 'Direction to nearest detectable food patch, dorsal axis.' },
  { key: 'foodProximity', label: 'Food range', group: 'Nutrition', optional: false, description: 'Proximity of nearest detectable food patch (1 = touching).' },
  { key: 'groundProximity', label: 'Ground', group: 'Environment', optional: false, description: 'Proximity of the seafloor (1 = touching).' },
];

export const OPTIONAL_SENSORS: SensorDef[] = [
  { key: 'predatorForward', label: 'Threat fore', group: 'Threat', optional: true, description: 'Direction to nearest larger predatory organism, forward axis.' },
  { key: 'predatorLateral', label: 'Threat lateral', group: 'Threat', optional: true, description: 'Direction to nearest larger predatory organism, right axis.' },
  { key: 'predatorVertical', label: 'Threat vertical', group: 'Threat', optional: true, description: 'Direction to nearest larger predatory organism, dorsal axis.' },
  { key: 'predatorProximity', label: 'Threat range', group: 'Threat', optional: true, description: 'Proximity of nearest predatory organism.' },
  { key: 'preyForward', label: 'Prey fore', group: 'Hunting', optional: true, description: 'Direction to nearest smaller non-conspecific organism, forward axis.' },
  { key: 'preyLateral', label: 'Prey lateral', group: 'Hunting', optional: true, description: 'Direction to nearest candidate prey, right axis.' },
  { key: 'preyVertical', label: 'Prey vertical', group: 'Hunting', optional: true, description: 'Direction to nearest candidate prey, dorsal axis.' },
  { key: 'preyProximity', label: 'Prey range', group: 'Hunting', optional: true, description: 'Proximity of nearest candidate prey.' },
  { key: 'currentForward', label: 'Flow fore', group: 'Flow', optional: true, description: 'Water current component along body forward axis.' },
  { key: 'currentLateral', label: 'Flow lateral', group: 'Flow', optional: true, description: 'Water current component along body right axis.' },
  { key: 'currentVertical', label: 'Flow vertical', group: 'Flow', optional: true, description: 'Water current component along body dorsal axis.' },
  { key: 'currentSpeed', label: 'Flow speed', group: 'Flow', optional: true, description: 'Local current speed, normalised.' },
  { key: 'light', label: 'Light', group: 'Environment', optional: true, description: 'Ambient light at current depth.' },
  { key: 'depth', label: 'Depth', group: 'Environment', optional: true, description: 'Depth in the water column, [-1, 1].' },
  { key: 'temperature', label: 'Temperature', group: 'Environment', optional: true, description: 'Water temperature (0–35 °C mapped to [-1, 1]).' },
  { key: 'pressure', label: 'Pressure', group: 'Environment', optional: true, description: 'Pressure load relative to this body’s tolerance.' },
  { key: 'oxygen', label: 'Oxygen', group: 'Environment', optional: true, description: 'Dissolved oxygen saturation, [-1, 1].' },
  { key: 'movement', label: 'Vibration', group: 'Proprioception', optional: true, description: 'Local vibration from nearby moving bodies.' },
  { key: 'collision', label: 'Contact', group: 'Proprioception', optional: true, description: 'Recent collision signal (decays).' },
  { key: 'damage', label: 'Damage', group: 'Internal', optional: true, description: 'Recent tissue damage signal (decays).' },
  { key: 'fatigue', label: 'Fatigue', group: 'Internal', optional: true, description: 'Accumulated exertion / oxygen debt (0 = fresh, 1 = exhausted).' },
  { key: 'recentMeal', label: 'Recent meal', group: 'Internal', optional: true, description: 'Chemical after-effect of recent feeding (decays).' },
  { key: 'roll', label: 'Roll', group: 'Proprioception', optional: true, description: 'Body roll relative to level flight, [-1, 1].' },
];

export const SENSORS: SensorDef[] = [...CORE_SENSORS, ...OPTIONAL_SENSORS];
export const SENSOR_INDEX: Record<string, number> = Object.fromEntries(SENSORS.map((s, i) => [s.key, i]));

export interface OutputDef {
  key: string;
  label: string;
  description: string;
  /** Maps the raw output-layer sum to a motor command. */
  map: 'stroke' | 'burst' | 'tanh';
}

/**
 * Primitive stroke muscle tone. A silent output layer still produces this much
 * swimming effort; neural drive modulates it up or down. This gives newborn
 * organisms basic movement potential without encoding any navigation policy.
 */
export const STROKE_TONE = 0.28;

export const OUTPUTS: OutputDef[] = [
  { key: 'stroke', label: 'Stroke', map: 'stroke', description: 'Swimming effort 0..1 = clamp(0.28 + weighted drive): tonic undulation modulated by neurons.' },
  { key: 'steer', label: 'Steer', map: 'tanh', description: 'Yaw turning command −1..1.' },
  { key: 'trim', label: 'Trim', map: 'tanh', description: 'Pitch / fin trim command −1..1.' },
  { key: 'heave', label: 'Heave', map: 'tanh', description: 'Vertical active swimming / buoyancy trimming −1..1.' },
  { key: 'burst', label: 'Burst', map: 'burst', description: 'Fast-start effort 0..1 for escape and attack lunges (clamped neural drive, no baseline).' },
];

export const NODE_ID = {
  input: (sensorIndex: number) => 100 + sensorIndex,
  output: (outputIndex: number) => 1000 + outputIndex,
  hiddenMin: 10000,
} as const;

export function isInputNode(id: number): boolean {
  return id >= 100 && id < 100 + SENSORS.length;
}
export function isOutputNode(id: number): boolean {
  return id >= 1000 && id < 1000 + OUTPUTS.length;
}
export function isHiddenNode(id: number): boolean {
  return id >= NODE_ID.hiddenMin;
}
export function inputIndexFromNode(id: number): number {
  return id - 100;
}
export function outputIndexFromNode(id: number): number {
  return id - 1000;
}
export function sensorKeyFromNode(id: number): string {
  return SENSORS[inputIndexFromNode(id)]?.key ?? 'unknown';
}
export function nodeLabel(id: number): string {
  if (isInputNode(id)) return SENSORS[inputIndexFromNode(id)]?.label ?? `Input ${id}`;
  if (isOutputNode(id)) return OUTPUTS[outputIndexFromNode(id)]?.label ?? `Output ${id}`;
  return `H${id - NODE_ID.hiddenMin + 1}`;
}

export function nodeKey(id: number): string {
  if (isInputNode(id)) return `in:${SENSORS[inputIndexFromNode(id)]?.key ?? id}`;
  if (isOutputNode(id)) return `out:${OUTPUTS[outputIndexFromNode(id)]?.key ?? id}`;
  return `h:${id}`;
}

/** Maps a raw output-layer sum to the motor command actually used by physics. */
export function mapOutput(index: number, raw: number): number {
  const mode = OUTPUTS[index]?.map;
  if (mode === 'stroke') return Math.max(0, Math.min(1, STROKE_TONE + raw));
  if (mode === 'burst') return Math.max(0, Math.min(1, raw));
  return Math.tanh(raw);
}
