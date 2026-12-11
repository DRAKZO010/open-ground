import type { Scene, Telemetry } from "../core/types";

export type WorkerCommand =
  | { type: "init"; scene: Scene }
  | { type: "start"; stepsPerFrame: number }
  | { type: "pause" }
  | { type: "step"; n: number }
  | { type: "reset" }
  | { type: "setStepsPerFrame"; stepsPerFrame: number }
  | { type: "dispose" };

export type WorkerSnapshot = {
  type: "snapshot";
  positions: Float64Array;
  velocities: Float64Array;
  telemetry: Telemetry;
  running: boolean;
  error?: string;
};

export type WorkerError = { type: "error"; message: string };

export type WorkerMessage = WorkerSnapshot | WorkerError;
