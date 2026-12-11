# AGENTS

## Commands
- `npm test` — run Vitest tests (once)
- `npm run typecheck` — TypeScript strict typecheck (`tsc --noEmit`)

No build script until Milestone 2 (no app yet).

## Layout
```
src/core/             clock, Solver interface, scene format (no React, no DOM)
src/solvers/lj-cpu/   reference solver
src/solvers/lj-gpu/   WebGPU solver and WGSL shaders (Milestone 3)
src/render/           Three.js view (Milestone 2)
src/ui/               React components (Milestone 2)
tests/                Vitest tests
```

## Working rules
- Work one milestone at a time. After each, run all tests, report the real results, and STOP for approval.
- Never loosen a test tolerance, skip a test, or fake output to make something pass. If a test fails, find the cause or report it.
- Do not add features, libraries, or abstractions that SPEC.md does not ask for.
- If the spec is ambiguous or seems wrong, ask before coding.
- Use current stable versions of dependencies and commit the lockfile.
- Make a git commit at the end of each milestone.
- Correctness matters more than features or looks. Reduced units only (sigma = epsilon = mass = kB = 1); never label as joules/newtons.

## Milestone 1 notes (approved defaults)
- `getPositions()`/`getVelocities()` return flat xyz copies as `Float64Array` (CPU) or `Float32Array` (GPU). After `await step()`, getters reflect the new state.
- Default seed = 1, using mulberry32 + Box-Muller.
- `cutoff` stays in scene but must equal 2.5 for v0.1.
- Core validation accepts FCC counts 108, 256, 500, 864, 1372, 2048, 4000. CPU solver rejects N > 864 with a clear error.
- T1 tests r = 0.95, 1.0, 1.3, 1.5, 2.0.
- T4 samples every step; set a longer Vitest timeout for this test.
- T5: 1000 steps at dt=0.005 and 2000 at dt=0.0025; compare max |E-E0|/N; ratio (larger dt / smaller dt) >= 3; print ratio.
- T7: thermostat on => temperature matches initialTemperature within 1e-9 after each step.
- No build script until Milestone 2.
