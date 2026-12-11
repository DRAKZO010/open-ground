# The Open Ground, v0.1: build specification

You are building the first version of The Open Ground, a browser-based simulation sandbox. This version does ONE thing well: a correct, visual, 3D Lennard-Jones molecular dynamics simulation. Correctness matters more than features or looks.

## Working rules
- Work one milestone at a time. After each, run all tests, report the real results, and STOP for my approval.
- Never loosen a test tolerance, skip a test or fake output to make something pass. If a test fails, find the cause or tell me.
- Do not add features, libraries or abstractions that this spec does not ask for.
- If the spec is ambiguous or you think it is wrong, ask before coding.
- Use current stable versions of dependencies and commit the lockfile.
- Make a git commit at the end of each milestone.
- In Milestone 1, create AGENTS.md with the commands, folder layout and these rules.

## Stack
TypeScript (strict), Vite, React, Three.js, Vitest. Plain CSS. No backend. Licence: GPL-3.0.

## Structure
```
src/core/             clock, Solver interface, scene format (no React, no DOM)
src/solvers/lj-cpu/   reference solver
src/solvers/lj-gpu/   WebGPU solver and WGSL shaders
src/render/           Three.js view
src/ui/               React components
tests/
```

## Solver interface
Each solver provides: init(scene), step(nSteps) (may be async), getPositions(), getTelemetry(), reset(), dispose().
The UI and renderer use only this interface.

## Scene format
JSON with: version, solver, units ("lj-reduced"), N, density, initialTemperature, dt, cutoff, seed, thermostat (boolean).

## Physics
- Reduced units: sigma = epsilon = mass = kB = 1. Label all values as reduced units, never as joules or newtons.
- Potential: U(r) = 4(r^-12 - r^-6), force-shifted at rc = 2.5:
  Usf(r) = U(r) - U(rc) - (r - rc) U'(rc) for r < rc, else 0.
- Cubic periodic box, L = (N / density)^(1/3), minimum image convention. Require L >= 2 rc.
- Integrator: velocity Verlet, dt = 0.005.
- Start: FCC lattice (N = 108, 256, 500 or 864). Seeded random Gaussian velocities, remove net momentum, then rescale to the initial temperature.
- Temperature = 2 KE / (3N - 3).
- Default: N = 256, density = 0.8442, initial temperature = 1.44, thermostat off.
- Optional thermostat: simple velocity rescaling. Label it as not physically rigorous.

## Milestone 1: CPU reference solver (no graphics)
Use Float64Array and a plain O(N^2) loop. Write readable code.

Required tests:
1. The analytic force matches a numerical derivative of Usf at several distances (relative error < 1e-5).
2. The unshifted U has its minimum at r = 2^(1/6) with value -1.
3. Net momentum stays below 1e-9 over 1,000 steps.
4. Default scene, 10,000 steps: |E(t) - E(0)| / N < 0.005 at every sample.
5. Over the same simulated time, halving dt clearly reduces the energy fluctuation (expect about 4x).
6. The same seed gives identical results.

## Milestone 2: View and controls
- Instanced spheres in a wireframe box, orbit camera, colour by speed.
- Controls: play, pause, single step, reset, N, density, temperature, thermostat, steps per frame.
- Live readouts: kinetic, potential and total energy per particle, temperature, step number, FPS.
- A rolling energy chart drawn on a canvas.
- Run the solver in a Web Worker so the interface stays responsive.
- Export telemetry as CSV and import/export the scene as JSON.

Done when: tests pass, N = 256 runs smoothly, and invalid inputs show a clear message.

## Milestone 3: WebGPU solver
- Same physics and interface, f32, compute shaders in WGSL.
- Use separate input and output buffers where needed so no thread reads data another is writing.
- Reading positions back to the CPU for Three.js is acceptable. Do not block each frame on it.
- Allow N = 1372, 2048 and 4000 on the GPU only.
- Without WebGPU, show a message and use the CPU solver.

Required checks, on a browser test page because Node may have no GPU:
1. From identical starting data, positions match the CPU within 1e-3 after 100 steps.
2. Over 10,000 steps, |E(t) - E(0)| / N < 0.02.
3. Average temperature and potential energy are within 2% of the CPU result.

Report measured FPS for each N and name the hardware. Do not guess performance.

## Milestone 4: Publish
- README: what it is, how to run it, what is and is not validated, known limits.
- VALIDATION.md with the measured test results. If you cannot run an outside comparison, say so. I may compare against LAMMPS (lj/smooth/linear) myself.
- Static build that can be deployed to any static host.

## Not in v0.1
Rigid bodies, Rapier, bacteria, rockets, fluids, material library, particle life, accounts, payments, AI features.
