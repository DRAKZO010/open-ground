# The Open Ground

A browser-based sandbox for simulations. v0.1 does one thing: a Lennard-Jones fluid in 3D, in reduced units, with a CPU solver whose numbers are checked by tests.

## Status

Working now:

- `lj-cpu`, a reference Lennard-Jones solver: FCC start, velocity Verlet, force-shifted potential at rc = 2.5, seeded velocities, optional thermostat. N = 108 to 864.
- 3D view of the box and particles, orbit camera, particles coloured by speed.
- Controls for play, pause, single step, reset, N, density, initial temperature, dt, seed and thermostat.
- Live readouts (KE, PE and total energy per particle, temperature, step, FPS), a rolling energy chart, telemetry CSV export, scene JSON import and export.
- The solver runs in a Web Worker, so the interface stays responsive.
- `npm test` passes 7/7, `npm run typecheck` is clean, and `npm run build` produces a static site in `dist/`.

Not there yet:

- No WebGPU solver. Milestone 3 has not been started, so there is no `src/solvers/lj-gpu/` and the interface caps N at 864 because only the CPU solver exists.
- No `VALIDATION.md` and no comparison against LAMMPS or any other code. The tests below are the only validation so far.
- Nothing is deployed. `dist/` is a plain static build you can put on any static host.

Known limits of the CPU solver: it is a plain O(N²) pair loop with no neighbour list, so cost grows with N squared. Cutoff is fixed at 2.5. The thermostat is velocity rescaling, which is a crude way to hold a temperature and not physically rigorous. Energies are force-shifted, so absolute values depend on the cutoff.

## Why it exists

The longer plan is a sandbox for things like rigid bodies, fluids and particle life. None of that is in v0.1. v0.1 starts with the boring part: one simulation where correctness can be checked instead of eyeballed. A Lennard-Jones fluid has known answers, so the solver can be held to tolerances rather than to how it looks.

## Run it

Needs a current Node and npm. Built and tested here on Node 22.23 and npm 10.

```bash
npm install
npm run dev        # http://localhost:5173
```

Other commands:

```bash
npm test           # Vitest, 7 tests, about 15 s
npm run typecheck  # tsc --noEmit, strict
npm run build      # static build in dist/
npm run preview    # serve the build
npm run demo       # headless run in the terminal, no browser
```

`npm run demo` runs the CPU solver from Node and prints a telemetry table:

```bash
npm run demo -- --steps=10000 --every=500 --n=256 --dt=0.005 --temp=1.44 --density=0.8442 --thermostat=false --seed=1
```

## Layout

```
src/core/             scene format, defaults, validation, Solver interface (no React, no DOM)
src/solvers/lj-cpu/   reference solver: lattice, potential, rng, integrator
src/render/           Three.js view
src/ui/               React components, CSV and scene export
src/worker/           Web Worker that owns the solver, plus its message protocol
tests/                Vitest tests for the solver
scripts/demo.ts       headless CLI run
```

## Physics

Everything is in reduced units: sigma = epsilon = mass = kB = 1. Values are labelled reduced units and never joules or newtons.

- Pair potential, force-shifted at rc = 2.5:

  U(r) = 4(r^-12 - r^-6)
  Usf(r) = U(r) - U(rc) - (r - rc)U'(rc) for r < rc, and 0 beyond.
- Cubic periodic box, L = (N / density)^(1/3), minimum image convention. The scene is rejected unless L >= 2 rc.
- Velocity Verlet, dt = 0.005 by default.
- Start from an FCC lattice (N = 108, 256, 500, 864 on the CPU), seeded Gaussian velocities, net momentum removed, then rescaled to the initial temperature.
- Temperature = 2 KE / (3N - 3).
- Default scene: N = 256, density = 0.8442, initial temperature = 1.44, thermostat off.

## Scene format

Scenes are JSON, exported and imported from the UI:

```json
{
  "version": 1,
  "solver": "lj-cpu",
  "units": "lj-reduced",
  "N": 256,
  "density": 0.8442,
  "initialTemperature": 1.44,
  "dt": 0.005,
  "cutoff": 2.5,
  "seed": 1,
  "thermostat": false
}
```

`version` must be 1, `units` must be `"lj-reduced"`, `cutoff` must be 2.5, `N` must be a supported FCC count, and `seed` must be an integer. Invalid input is rejected with a message rather than clamped, both in the UI and in the solver.

## Solver interface

Anything that implements this can drive the UI and renderer:

```ts
interface Solver {
  init(scene: Scene): void | Promise<void>;
  step(nSteps: number): void | Promise<void>;
  getPositions(): Float64Array | Float32Array;  // flat xyz
  getVelocities(): Float64Array | Float32Array; // flat xyz
  getTelemetry(): Telemetry;
  reset(): void | Promise<void>;
  dispose(): void | Promise<void>;
}
```

`step` may be async so a GPU solver can await buffer readback. After a step resolves, the getters return the new state. Positions and velocities are copies, in flat xyz order.

## Tests

The seven tests in `tests/lj-cpu.test.ts` are the contract for the solver:

1. Analytic force matches a numerical derivative of Usf at r = 0.95, 1.0, 1.3, 1.5, 2.0 (relative error < 1e-5).
2. The unshifted potential has its minimum at r = 2^(1/6) with value -1.
3. Net momentum stays below 1e-9 over 1,000 steps.
4. Default scene, 10,000 steps: |E(t) - E(0)| / N < 0.005 at every step.
5. Halving dt cuts the energy fluctuation by at least 3x over the same simulated time (about 4x is expected from second-order integration).
6. The same seed gives bit-identical results.
7. With the thermostat on, temperature stays within 1e-9 of the target after every step.

Last full run, default scene on the CPU solver: energy drift 0.0011 over 10,000 steps, momentum 8.5e-14, dt-halving ratio 4.0.

Tolerances are not to be loosened, skipped or faked to make a run pass. If a test fails, the cause gets found or reported.

## Contributing

Read `AGENTS.md` and `SPEC.md` first. The rules that matter: work one milestone at a time, run the tests after each and report the real numbers, do not add libraries or abstractions the spec does not ask for, and do not touch a test tolerance. Ask before coding when the spec is ambiguous. Commit the lockfile.

## Licence

GPL-3.0-only. See `LICENSE`.
