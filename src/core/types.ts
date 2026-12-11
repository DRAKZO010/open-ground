export const LJ_REDUCED_UNITS = "lj-reduced" as const;
export type Units = typeof LJ_REDUCED_UNITS;

export interface Scene {
  version: number;
  solver: string;
  units: Units;
  N: number;
  density: number;
  initialTemperature: number;
  dt: number;
  cutoff: number;
  seed: number;
  thermostat: boolean;
}

export interface Telemetry {
  step: number;
  time: number;
  kineticEnergyPerParticle: number;
  potentialEnergyPerParticle: number;
  totalEnergyPerParticle: number;
  temperature: number;
}

export type PositionArray = Float64Array | Float32Array;
export type VelocityArray = Float64Array | Float32Array;

export interface Solver {
  init(scene: Scene): void | Promise<void>;
  step(nSteps: number): void | Promise<void>;
  getPositions(): PositionArray;
  getVelocities(): VelocityArray;
  getTelemetry(): Telemetry;
  reset(): void | Promise<void>;
  dispose(): void | Promise<void>;
}
