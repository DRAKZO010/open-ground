import { LjCpuSolver } from "../solvers/lj-cpu/solver";
import type { WorkerCommand, WorkerMessage } from "./protocol";

const solver = new LjCpuSolver();
let running = false;
let stepsPerFrame = 1;
let interval: ReturnType<typeof setInterval> | null = null;

function post(msg: WorkerMessage, transfer?: Transferable[]): void {
  (self as unknown as Worker).postMessage(msg, transfer ?? []);
}

function snapshot(): void {
  const positions = solver.getPositions();
  const velocities = solver.getVelocities();
  const telemetry = solver.getTelemetry();
  post(
    { type: "snapshot", positions, velocities, telemetry, running },
    [positions.buffer, velocities.buffer],
  );
}

function stopLoop(): void {
  if (interval !== null) {
    clearInterval(interval);
    interval = null;
  }
}

function startLoop(): void {
  stopLoop();
  interval = setInterval(() => {
    if (!running) return;
    try {
      solver.step(stepsPerFrame);
      snapshot();
    } catch (err) {
      running = false;
      stopLoop();
      post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }, 0);
}

self.onmessage = (ev: MessageEvent<WorkerCommand>) => {
  const cmd = ev.data;
  try {
    switch (cmd.type) {
      case "init": {
        running = false;
        stopLoop();
        solver.init(cmd.scene);
        snapshot();
        break;
      }
      case "start": {
        stepsPerFrame = Math.max(1, Math.floor(cmd.stepsPerFrame));
        running = true;
        startLoop();
        snapshot();
        break;
      }
      case "pause": {
        running = false;
        stopLoop();
        snapshot();
        break;
      }
      case "step": {
        running = false;
        stopLoop();
        solver.step(Math.max(1, Math.floor(cmd.n)));
        snapshot();
        break;
      }
      case "reset": {
        running = false;
        stopLoop();
        solver.reset();
        snapshot();
        break;
      }
      case "setStepsPerFrame": {
        stepsPerFrame = Math.max(1, Math.floor(cmd.stepsPerFrame));
        break;
      }
      case "dispose": {
        running = false;
        stopLoop();
        solver.dispose();
        break;
      }
    }
  } catch (err) {
    running = false;
    stopLoop();
    post({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
