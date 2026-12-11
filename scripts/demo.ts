import { LjCpuSolver } from "../src/solvers/lj-cpu/solver";
import { DEFAULT_SCENE, boxLength } from "../src/core/scene";
import type { Scene } from "../src/core/types";

function fmt(n: number): string {
  return n.toFixed(6);
}

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i] ?? "";
  if (a.startsWith("--")) {
    const [k, v] = a.slice(2).split("=");
    if (k) args.set(k, v ?? "true");
  }
}

const steps = Number(args.get("steps") ?? "1000");
const every = Number(args.get("every") ?? "100");
const N = Number(args.get("n") ?? String(DEFAULT_SCENE.N));
const dt = Number(args.get("dt") ?? String(DEFAULT_SCENE.dt));
const temp = Number(args.get("temp") ?? String(DEFAULT_SCENE.initialTemperature));
const density = Number(args.get("density") ?? String(DEFAULT_SCENE.density));
const thermostat = (args.get("thermostat") ?? "false") === "true";
const seed = Number(args.get("seed") ?? String(DEFAULT_SCENE.seed));

const scene: Scene = {
  ...DEFAULT_SCENE,
  N,
  dt,
  density,
  initialTemperature: temp,
  thermostat,
  seed,
};

console.log("Open Ground demo (LJ CPU, reduced units)");
console.log(
  `scene: N=${scene.N} density=${scene.density} T0=${scene.initialTemperature} dt=${scene.dt} rc=${scene.cutoff} thermostat=${scene.thermostat} seed=${scene.seed}`,
);
console.log(`boxLength L=${boxLength(scene.N, scene.density)}`);
console.log(`running: steps=${steps} sampleEvery=${every}`);
console.log("");
console.log("step\tT\t\tKE/N\t\tPE/N\t\tE/N\t\t|E-E0|/N");

const solver = new LjCpuSolver();
solver.init(scene);

const t0 = solver.getTelemetry();
const e0 = t0.totalEnergyPerParticle;
let maxDrift = 0;

function report(): void {
  const t = solver.getTelemetry();
  const drift = Math.abs(t.totalEnergyPerParticle - e0);
  if (drift > maxDrift) maxDrift = drift;
  console.log(
    `${t.step}\t${fmt(t.temperature)}\t${fmt(t.kineticEnergyPerParticle)}\t${fmt(t.potentialEnergyPerParticle)}\t${fmt(t.totalEnergyPerParticle)}\t${drift.toExponential(3)}`,
  );
}

report();
for (let done = 0; done < steps; done += every) {
  const chunk = Math.min(every, steps - done);
  solver.step(chunk);
  report();
}

console.log("");
console.log(`E0/N = ${e0}`);
console.log(`max |E-E0|/N = ${maxDrift}`);
console.log(`final T = ${solver.getTelemetry().temperature}`);
