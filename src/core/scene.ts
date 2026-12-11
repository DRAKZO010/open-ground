import type { Scene } from "./types";
import { LJ_REDUCED_UNITS } from "./types";

export const ALLOWED_FCC_COUNTS = [108, 256, 500, 864, 1372, 2048, 4000] as const;
export const CPU_MAX_N = 864;
export const REQUIRED_CUTOFF = 2.5;
export const DEFAULT_SEED = 1;

export const DEFAULT_SCENE: Scene = {
  version: 1,
  solver: "lj-cpu",
  units: LJ_REDUCED_UNITS,
  N: 256,
  density: 0.8442,
  initialTemperature: 1.44,
  dt: 0.005,
  cutoff: REQUIRED_CUTOFF,
  seed: DEFAULT_SEED,
  thermostat: false,
};

export class SceneValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SceneValidationError";
  }
}

function isAllowedFccCount(n: number): boolean {
  return (ALLOWED_FCC_COUNTS as readonly number[]).includes(n);
}

export function boxLength(N: number, density: number): number {
  return Math.cbrt(N / density);
}

export function validateScene(scene: Scene): void {
  if (scene.version !== 1) {
    throw new SceneValidationError("Unsupported scene version: " + scene.version);
  }
  if (scene.units !== LJ_REDUCED_UNITS) {
    throw new SceneValidationError(
      "Unsupported units: " + String(scene.units) + ' (expected "' + LJ_REDUCED_UNITS + '")',
    );
  }
  if (!Number.isInteger(scene.N) || !isAllowedFccCount(scene.N)) {
    throw new SceneValidationError(
      "N must be a supported FCC count (" + ALLOWED_FCC_COUNTS.join(", ") + "); got " + scene.N,
    );
  }
  if (!Number.isFinite(scene.density) || scene.density <= 0) {
    throw new SceneValidationError("density must be > 0; got " + scene.density);
  }
  if (!Number.isFinite(scene.initialTemperature) || scene.initialTemperature <= 0) {
    throw new SceneValidationError("initialTemperature must be > 0; got " + scene.initialTemperature);
  }
  if (!Number.isFinite(scene.dt) || scene.dt <= 0) {
    throw new SceneValidationError("dt must be > 0; got " + scene.dt);
  }
  if (scene.cutoff !== REQUIRED_CUTOFF) {
    throw new SceneValidationError("cutoff must equal " + REQUIRED_CUTOFF + " for v0.1; got " + scene.cutoff);
  }
  if (!Number.isInteger(scene.seed)) {
    throw new SceneValidationError("seed must be an integer; got " + scene.seed);
  }
  const L = boxLength(scene.N, scene.density);
  if (L < 2 * scene.cutoff) {
    throw new SceneValidationError(
      "Box length L=" + L + " must be >= 2*cutoff (" + 2 * scene.cutoff + ")",
    );
  }
}

export function validateSceneForCpu(scene: Scene): void {
  validateScene(scene);
  if (scene.N > CPU_MAX_N) {
    throw new SceneValidationError(
      "CPU solver supports N <= " + CPU_MAX_N + "; got N=" + scene.N + ". Use the GPU solver for larger systems.",
    );
  }
}
