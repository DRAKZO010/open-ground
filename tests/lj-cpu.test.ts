import { describe, expect, it } from "vitest";
import {
  forceShiftedPotential,
  forceShiftedPotentialDerivative,
  ljPotential,
} from "../src/solvers/lj-cpu/potential";
import { LjCpuSolver } from "../src/solvers/lj-cpu/solver";
import { DEFAULT_SCENE } from "../src/core/scene";
import type { Scene } from "../src/core/types";

function cloneScene(overrides: Partial<Scene> = {}): Scene {
  return { ...DEFAULT_SCENE, ...overrides };
}

function maxAbsMomentum(velocities: Float64Array): number {
  let px = 0;
  let py = 0;
  let pz = 0;
  const n = velocities.length / 3;
  for (let i = 0; i < n; i++) {
    px += velocities[3 * i]!;
    py += velocities[3 * i + 1]!;
    pz += velocities[3 * i + 2]!;
  }
  return Math.max(Math.abs(px), Math.abs(py), Math.abs(pz));
}

function runEnergyDrift(
  scene: Scene,
  steps: number,
): { maxDrift: number; samples: number; e0: number } {
  const solver = new LjCpuSolver();
  solver.init(scene);
  const e0 = solver.getTelemetry().totalEnergyPerParticle;
  let maxDrift = 0;
  for (let i = 0; i < steps; i++) {
    solver.step(1);
    const e = solver.getTelemetry().totalEnergyPerParticle;
    const drift = Math.abs(e - e0);
    if (drift > maxDrift) maxDrift = drift;
  }
  return { maxDrift, samples: steps, e0 };
}

describe("Milestone 1: LJ CPU reference solver", () => {
  it("T1: analytic force matches numerical derivative of Usf (relative error < 1e-5)", () => {
    const rc = 2.5;
    const rs = [0.95, 1.0, 1.3, 1.5, 2.0];
    const h = 1e-6;
    for (const r of rs) {
      const numeric = (forceShiftedPotential(r + h, rc) - forceShiftedPotential(r - h, rc)) / (2 * h);
      const analytic = forceShiftedPotentialDerivative(r, rc);
      const relErr = Math.abs(numeric - analytic) / Math.max(Math.abs(numeric), Math.abs(analytic));
      console.log(
        `T1 r=${r.toFixed(2)} numeric=${numeric.toExponential(9)} analytic=${analytic.toExponential(9)} relErr=${relErr.toExponential(3)}`,
      );
      expect(relErr).toBeLessThan(1e-5);
    }
  });

  it("T2: unshifted LJ potential minimum at r=2^(1/6) with value -1", () => {
    const rMin = Math.pow(2, 1 / 6);
    const uMin = ljPotential(rMin);
    console.log(`T2 rMin=${rMin} U(rMin)=${uMin}`);
    expect(Math.abs(rMin - Math.pow(2, 1 / 6))).toBeLessThan(1e-15);
    expect(Math.abs(uMin - -1)).toBeLessThan(1e-12);
    // confirm it's a minimum locally
    expect(ljPotential(rMin - 1e-4)).toBeGreaterThan(uMin);
    expect(ljPotential(rMin + 1e-4)).toBeGreaterThan(uMin);
  });

  it("T3: net momentum stays below 1e-9 over 1000 steps", () => {
    const solver = new LjCpuSolver();
    solver.init(cloneScene());
    let maxMom = maxAbsMomentum(solver.getVelocities());
    for (let i = 0; i < 1000; i++) {
      solver.step(1);
      const m = maxAbsMomentum(solver.getVelocities());
      if (m > maxMom) maxMom = m;
    }
    console.log(`T3 max |net momentum component| over 1000 steps = ${maxMom.toExponential(3)}`);
    expect(maxMom).toBeLessThan(1e-9);
  });

  it(
    "T4: default scene, 10000 steps, |E(t)-E(0)|/N < 0.005 at every sample",
    { timeout: 180_000 },
    () => {
      const scene = cloneScene();
      const solver = new LjCpuSolver();
      solver.init(scene);
      const e0 = solver.getTelemetry().totalEnergyPerParticle;
      let maxDrift = 0;
      let maxDriftStep = 0;
      for (let i = 1; i <= 10000; i++) {
        solver.step(1);
        const e = solver.getTelemetry().totalEnergyPerParticle;
        const drift = Math.abs(e - e0);
        if (drift > maxDrift) {
          maxDrift = drift;
          maxDriftStep = i;
        }
      }
      console.log(`T4 E0/N=${e0}`);
      console.log(`T4 max |E-E0|/N = ${maxDrift} at step ${maxDriftStep} (samples=10000)`);
      expect(maxDrift).toBeLessThan(0.005);
    },
  );

  it("T5: halving dt reduces energy fluctuation (ratio >= 3)", { timeout: 180_000 }, () => {
    const base = cloneScene();
    const sceneCoarse = cloneScene({ dt: 0.005 });
    const sceneFine = cloneScene({ dt: 0.0025 });

    // same simulated time: 1000 * 0.005 = 5.0, 2000 * 0.0025 = 5.0
    const coarse = runEnergyDrift(sceneCoarse, 1000);
    const fine = runEnergyDrift(sceneFine, 2000);
    const ratio = coarse.maxDrift / fine.maxDrift;

    console.log(`T5 coarse dt=${sceneCoarse.dt} steps=1000 max|E-E0|/N=${coarse.maxDrift}`);
    console.log(`T5 fine   dt=${sceneFine.dt} steps=2000 max|E-E0|/N=${fine.maxDrift}`);
    console.log(`T5 ratio (coarse/fine) = ${ratio}`);
    // Sanity: same scene settings otherwise
    expect(sceneCoarse.N).toBe(base.N);
    expect(sceneFine.N).toBe(base.N);
    expect(ratio).toBeGreaterThanOrEqual(3);
  });

  it("T6: same seed gives identical results", () => {
    const scene = cloneScene({ seed: 42, N: 108 });
    const a = new LjCpuSolver();
    const b = new LjCpuSolver();
    a.init(scene);
    b.init(scene);

    a.step(200);
    b.step(200);

    const pa = a.getPositions();
    const pb = b.getPositions();
    const va = a.getVelocities();
    const vb = b.getVelocities();
    const ta = a.getTelemetry();
    const tb = b.getTelemetry();

    expect(pa.length).toBe(pb.length);
    expect(va.length).toBe(vb.length);
    for (let i = 0; i < pa.length; i++) {
      expect(pa[i]).toBe(pb[i]);
    }
    for (let i = 0; i < va.length; i++) {
      expect(va[i]).toBe(vb[i]);
    }
    expect(ta.totalEnergyPerParticle).toBe(tb.totalEnergyPerParticle);
    expect(ta.temperature).toBe(tb.temperature);
    expect(ta.step).toBe(tb.step);
  });

  it("T7: thermostat on keeps temperature at initialTemperature within 1e-9 after each step", () => {
    const scene = cloneScene({ thermostat: true, initialTemperature: 1.44, N: 108 });
    const solver = new LjCpuSolver();
    solver.init(scene);
    let maxDelta = 0;
    // check initial state after init (init applies thermostat when enabled)
    const tInit = solver.getTelemetry().temperature;
    maxDelta = Math.max(maxDelta, Math.abs(tInit - scene.initialTemperature));
    for (let i = 0; i < 500; i++) {
      solver.step(1);
      const t = solver.getTelemetry().temperature;
      const delta = Math.abs(t - scene.initialTemperature);
      if (delta > maxDelta) maxDelta = delta;
      expect(delta).toBeLessThanOrEqual(1e-9);
    }
    console.log(`T7 max |T - T0| over 500 steps = ${maxDelta.toExponential(3)}`);
  });
});
