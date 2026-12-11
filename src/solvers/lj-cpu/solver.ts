import type { Scene, Solver, Telemetry } from "../../core/types";
import { boxLength, validateSceneForCpu } from "../../core/scene";
import { createFccPositions } from "./lattice";
import { boxMuller, mulberry32 } from "./rng";
import { forceOverR, forceShiftedPotential } from "./potential";

export class LjCpuSolver implements Solver {
  private scene: Scene | null = null;
  private n = 0;
  private l = 0;
  private rc = 0;
  private dt = 0;
  private stepCount = 0;
  private positions: Float64Array = new Float64Array(0);
  private velocities: Float64Array = new Float64Array(0);
  private forces: Float64Array = new Float64Array(0);
  private potentialEnergy = 0;

  init(scene: Scene): void {
    validateSceneForCpu(scene);
    this.scene = { ...scene };
    this.n = scene.N;
    this.l = boxLength(scene.N, scene.density);
    this.rc = scene.cutoff;
    this.dt = scene.dt;
    this.stepCount = 0;
    this.positions = createFccPositions(this.n, this.l);
    this.velocities = new Float64Array(3 * this.n);
    this.forces = new Float64Array(3 * this.n);
    this.initializeVelocities(scene.seed, scene.initialTemperature);
    this.computeForcesAndPotential();
    if (scene.thermostat) {
      this.applyThermostat(scene.initialTemperature);
      // Thermostat rescales velocities but not forces; KE changes, PE unchanged.
    }
  }

  private initializeVelocities(seed: number, targetTemperature: number): void {
    const rng = boxMuller(mulberry32(seed));
    const n = this.n;
    const v = this.velocities;

    for (let i = 0; i < 3 * n; i++) {
      v[i] = rng();
    }

    // Remove net momentum (mass = 1)
    let vx = 0;
    let vy = 0;
    let vz = 0;
    for (let i = 0; i < n; i++) {
      vx += v[3 * i]!;
      vy += v[3 * i + 1]!;
      vz += v[3 * i + 2]!;
    }
    vx /= n;
    vy /= n;
    vz /= n;
    for (let i = 0; i < n; i++) {
      v[3 * i] = v[3 * i]! - vx;
      v[3 * i + 1] = v[3 * i + 1]! - vy;
      v[3 * i + 2] = v[3 * i + 2]! - vz;
    }

    this.rescaleToTemperature(targetTemperature);
  }

  private kineticEnergy(): number {
    let sum = 0;
    const v = this.velocities;
    for (let i = 0; i < v.length; i++) {
      const vi = v[i]!;
      sum += vi * vi;
    }
    return 0.5 * sum;
  }

  private temperature(): number {
    const dof = 3 * this.n - 3;
    return (2 * this.kineticEnergy()) / dof;
  }

  private rescaleToTemperature(targetTemperature: number): void {
    const current = this.temperature();
    if (current === 0) {
      throw new Error("Cannot rescale temperature: current temperature is zero");
    }
    const scale = Math.sqrt(targetTemperature / current);
    for (let i = 0; i < this.velocities.length; i++) {
      this.velocities[i] = this.velocities[i]! * scale;
    }
  }

  private applyThermostat(targetTemperature: number): void {
    this.rescaleToTemperature(targetTemperature);
  }

  private wrapPosition(x: number): number {
    // Wrap into [0, L)
    let y = x % this.l;
    if (y < 0) y += this.l;
    // Guard floating-point edge where y == L
    if (y >= this.l) y = 0;
    return y;
  }

  private minimumImage(dx: number): number {
    return dx - this.l * Math.round(dx / this.l);
  }

  private computeForcesAndPotential(): void {
    const n = this.n;
    const p = this.positions;
    const f = this.forces;
    const rc = this.rc;
    const rc2 = rc * rc;
    f.fill(0);
    let pe = 0;

    for (let i = 0; i < n; i++) {
      const ix = p[3 * i]!;
      const iy = p[3 * i + 1]!;
      const iz = p[3 * i + 2]!;
      for (let j = i + 1; j < n; j++) {
        let dx = ix - p[3 * j]!;
        let dy = iy - p[3 * j + 1]!;
        let dz = iz - p[3 * j + 2]!;
        dx = this.minimumImage(dx);
        dy = this.minimumImage(dy);
        dz = this.minimumImage(dz);
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 < rc2) {
          const r = Math.sqrt(r2);
          const fr = forceOverR(r, rc);
          const fx = fr * dx;
          const fy = fr * dy;
          const fz = fr * dz;
          f[3 * i] = f[3 * i]! + fx;
          f[3 * i + 1] = f[3 * i + 1]! + fy;
          f[3 * i + 2] = f[3 * i + 2]! + fz;
          f[3 * j] = f[3 * j]! - fx;
          f[3 * j + 1] = f[3 * j + 1]! - fy;
          f[3 * j + 2] = f[3 * j + 2]! - fz;
          pe += forceShiftedPotential(r, rc);
        }
      }
    }

    this.potentialEnergy = pe;
  }

  step(nSteps: number): void {
    if (!this.scene) {
      throw new Error("Solver not initialized. Call init(scene) first.");
    }
    if (!Number.isInteger(nSteps) || nSteps < 0) {
      throw new Error("nSteps must be a non-negative integer");
    }
    for (let s = 0; s < nSteps; s++) {
      this.velocityVerletStep();
      this.stepCount++;
      if (this.scene.thermostat) {
        this.applyThermostat(this.scene.initialTemperature);
      }
    }
  }

  private velocityVerletStep(): void {
    const n = this.n;
    const dt = this.dt;
    const dt2Half = 0.5 * dt;
    const p = this.positions;
    const v = this.velocities;
    const f = this.forces;

    // v(t+dt/2) and x(t+dt)
    for (let i = 0; i < 3 * n; i++) {
      v[i] = v[i]! + dt2Half * f[i]!; // a = f/m, m=1
      p[i] = this.wrapPosition(p[i]! + dt * v[i]!);
    }

    // forces at t+dt
    this.computeForcesAndPotential();

    // v(t+dt)
    for (let i = 0; i < 3 * n; i++) {
      v[i] = v[i]! + dt2Half * f[i]!;
    }
  }

  getPositions(): Float64Array {
    return new Float64Array(this.positions);
  }

  getVelocities(): Float64Array {
    return new Float64Array(this.velocities);
  }

  getTelemetry(): Telemetry {
    const ke = this.kineticEnergy();
    const pe = this.potentialEnergy;
    const n = this.n;
    return {
      step: this.stepCount,
      time: this.stepCount * this.dt,
      kineticEnergyPerParticle: ke / n,
      potentialEnergyPerParticle: pe / n,
      totalEnergyPerParticle: (ke + pe) / n,
      temperature: this.temperature(),
    };
  }

  reset(): void {
    if (!this.scene) {
      throw new Error("Solver not initialized. Call init(scene) first.");
    }
    this.init(this.scene);
  }

  dispose(): void {
    this.scene = null;
    this.positions = new Float64Array(0);
    this.velocities = new Float64Array(0);
    this.forces = new Float64Array(0);
    this.potentialEnergy = 0;
    this.stepCount = 0;
    this.n = 0;
  }
}
