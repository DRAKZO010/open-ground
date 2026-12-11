import { useEffect, useMemo, useRef, useState } from "react";
import { LjRenderer } from "../render/LjRenderer";
import { DEFAULT_SCENE, boxLength, validateScene } from "../core/scene";
import type { Scene, Telemetry } from "../core/types";
import type { WorkerCommand, WorkerMessage } from "../worker/protocol";
import { EnergyChart } from "./EnergyChart";
import { downloadText, telemetryCsv } from "./export";

type ChartPoint = { step: number; total: number };
type CsvRow = { step: number; time: number; temperature: number; ke: number; pe: number; total: number };

const EMPTY_TELEMETRY: Telemetry = {
  step: 0,
  time: 0,
  kineticEnergyPerParticle: 0,
  potentialEnergyPerParticle: 0,
  totalEnergyPerParticle: 0,
  temperature: 0,
};

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<LjRenderer | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const latestPosRef = useRef<Float64Array | Float32Array | null>(null);
  const latestVelRef = useRef<Float64Array | Float32Array | null>(null);
  const rafRef = useRef<number | null>(null);
  const csvRef = useRef<CsvRow[]>([]);
  const fpsCountRef = useRef(0);
  const fpsLastRef = useRef(performance.now());

  const [sceneDraft, setSceneDraft] = useState<Scene>({ ...DEFAULT_SCENE });
  const [activeScene, setActiveScene] = useState<Scene>({ ...DEFAULT_SCENE });
  const [stepsPerFrame, setStepsPerFrame] = useState(5);
  const [running, setRunning] = useState(false);
  const [telemetry, setTelemetry] = useState<Telemetry>(EMPTY_TELEMETRY);
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [chartPoints, setChartPoints] = useState<ChartPoint[]>([]);

  const post = (cmd: WorkerCommand) => {
    workerRef.current?.postMessage(cmd);
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const renderer = new LjRenderer(container, DEFAULT_SCENE.N);
    rendererRef.current = renderer;
    renderer.setBoxSize(boxLength(DEFAULT_SCENE.N, DEFAULT_SCENE.density));

    const worker = new Worker(new URL("../worker/sim.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    worker.onmessage = (ev: MessageEvent<WorkerMessage>) => {
      const msg = ev.data;
      if (msg.type === "error") {
        setError(msg.message);
        setRunning(false);
        return;
      }
      latestPosRef.current = msg.positions;
      latestVelRef.current = msg.velocities;
      setTelemetry(msg.telemetry);
      setRunning(msg.running);
      setError(null);

      const row: CsvRow = {
        step: msg.telemetry.step,
        time: msg.telemetry.time,
        temperature: msg.telemetry.temperature,
        ke: msg.telemetry.kineticEnergyPerParticle,
        pe: msg.telemetry.potentialEnergyPerParticle,
        total: msg.telemetry.totalEnergyPerParticle,
      };
      const csv = csvRef.current;
      if (csv.length === 0 || csv[csv.length - 1]!.step !== row.step) {
        csv.push(row);
        if (csv.length > 20000) csv.shift();
      }
      setChartPoints((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.step === row.step) return prev;
        const next = [...prev, { step: row.step, total: row.total }];
        const maxPoints = 600;
        return next.length > maxPoints ? next.slice(next.length - maxPoints) : next;
      });
    };

    post({ type: "init", scene: DEFAULT_SCENE });

    const tick = () => {
      rafRef.current = requestAnimationFrame(tick);
      const r = rendererRef.current;
      const p = latestPosRef.current;
      const v = latestVelRef.current;
      if (r && p && v) r.update(p, v);
      fpsCountRef.current += 1;
      const now = performance.now();
      const dt = now - fpsLastRef.current;
      if (dt >= 1000) {
        setFps((fpsCountRef.current * 1000) / dt);
        fpsCountRef.current = 0;
        fpsLastRef.current = now;
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      worker.postMessage({ type: "dispose" } satisfies WorkerCommand);
      worker.terminate();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyScene = (next: Scene) => {
    try {
      validateScene(next);
      // Also enforce CPU limit in UI since worker uses CPU solver
      if (next.N > 864) {
        throw new Error("CPU solver supports N <= 864; got N=" + next.N);
      }
      setError(null);
      setActiveScene(next);
      setSceneDraft(next);
      csvRef.current = [];
      setChartPoints([]);
      rendererRef.current?.setBoxSize(boxLength(next.N, next.density));
      post({ type: "init", scene: next });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const onApply = (e: React.FormEvent) => {
    e.preventDefault();
    applyScene(sceneDraft);
  };

  const onPlay = () => {
    setError(null);
    post({ type: "start", stepsPerFrame });
  };
  const onPause = () => post({ type: "pause" });
  const onStep = () => {
    setError(null);
    post({ type: "step", n: 1 });
  };
  const onReset = () => {
    setError(null);
    csvRef.current = [];
    setChartPoints([]);
    post({ type: "reset" });
  };
  const onStepsPerFrame = (v: number) => {
    const n = Math.max(1, Math.floor(v || 1));
    setStepsPerFrame(n);
    post({ type: "setStepsPerFrame", stepsPerFrame: n });
  };

  const onExportCsv = () => {
    downloadText("telemetry.csv", telemetryCsv(csvRef.current), "text/csv");
  };
  const onExportScene = () => {
    downloadText("scene.json", JSON.stringify(activeScene, null, 2), "application/json");
  };
  const onImportScene = async (file: File | null) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Scene;
      applyScene(parsed);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const boxL = useMemo(() => boxLength(activeScene.N, activeScene.density), [activeScene]);

  return (
    <div className="app">
      <header className="header">
        <div>
          <div className="title">The Open Ground</div>
          <div className="subtitle">v0.1 — Lennard-Jones MD (reduced units: σ=ε=m=kB=1)</div>
        </div>
        <div className="status-pill" data-running={running ? "yes" : "no"}>
          {running ? "Running" : "Paused"}
        </div>
      </header>

      <div className="main">
        <div className="view-panel">
          <div className="view" ref={containerRef} />
          <div className="chart-wrap">
            <div className="chart-title">Total energy per particle (reduced units)</div>
            <EnergyChart points={chartPoints} />
          </div>
        </div>

        <div className="side">
          <section className="panel">
            <h3>Run</h3>
            <div className="row buttons">
              <button onClick={onPlay} disabled={running}>Play</button>
              <button onClick={onPause} disabled={!running}>Pause</button>
              <button onClick={onStep}>Single step</button>
              <button onClick={onReset}>Reset</button>
            </div>
            <label className="field">
              <span>Steps per frame</span>
              <input type="number" min={1} max={500} value={stepsPerFrame}
                onChange={(e) => onStepsPerFrame(Number(e.target.value))} />
            </label>
          </section>

          <section className="panel">
            <h3>Scene</h3>
            <form onSubmit={onApply} className="form">
              <label className="field">
                <span>N (FCC, CPU ≤ 864)</span>
                <select value={sceneDraft.N}
                  onChange={(e) => setSceneDraft({ ...sceneDraft, N: Number(e.target.value) })}>
                  {[108, 256, 500, 864].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Density (reduced)</span>
                <input type="number" step="0.0001" value={sceneDraft.density}
                  onChange={(e) => setSceneDraft({ ...sceneDraft, density: Number(e.target.value) })} />
              </label>
              <label className="field">
                <span>Initial temperature (reduced)</span>
                <input type="number" step="0.01" value={sceneDraft.initialTemperature}
                  onChange={(e) => setSceneDraft({ ...sceneDraft, initialTemperature: Number(e.target.value) })} />
              </label>
              <label className="field">
                <span>dt (reduced time)</span>
                <input type="number" step="0.0005" value={sceneDraft.dt}
                  onChange={(e) => setSceneDraft({ ...sceneDraft, dt: Number(e.target.value) })} />
              </label>
              <label className="field">
                <span>Cutoff rc (fixed v0.1)</span>
                <input type="number" value={sceneDraft.cutoff} readOnly />
              </label>
              <label className="field">
                <span>Seed</span>
                <input type="number" step="1" value={sceneDraft.seed}
                  onChange={(e) => setSceneDraft({ ...sceneDraft, seed: Number(e.target.value) })} />
              </label>
              <label className="field checkbox">
                <input type="checkbox" checked={sceneDraft.thermostat}
                  onChange={(e) => setSceneDraft({ ...sceneDraft, thermostat: e.target.checked })} />
                <span>Thermostat (velocity rescaling, not physically rigorous)</span>
              </label>
              <div className="row buttons">
                <button type="submit">Apply / Restart</button>
              </div>
            </form>
            <div className="meta">Box length L = {boxL.toFixed(5)} (reduced)</div>
          </section>

          <section className="panel">
            <h3>Live readouts</h3>
            <div className="readouts">
              <div><span className="k">Step</span><span className="v">{telemetry.step}</span></div>
              <div><span className="k">Time</span><span className="v">{telemetry.time.toFixed(4)}</span></div>
              <div><span className="k">Temperature</span><span className="v">{telemetry.temperature.toFixed(6)}</span></div>
              <div><span className="k">KE / N</span><span className="v">{telemetry.kineticEnergyPerParticle.toFixed(6)}</span></div>
              <div><span className="k">PE / N</span><span className="v">{telemetry.potentialEnergyPerParticle.toFixed(6)}</span></div>
              <div><span className="k">Total E / N</span><span className="v">{telemetry.totalEnergyPerParticle.toFixed(6)}</span></div>
              <div><span className="k">FPS</span><span className="v">{fps.toFixed(1)}</span></div>
            </div>
          </section>

          <section className="panel">
            <h3>Data</h3>
            <div className="row buttons">
              <button onClick={onExportCsv}>Export telemetry CSV</button>
              <button onClick={onExportScene}>Export scene JSON</button>
            </div>
            <label className="field">
              <span>Import scene JSON</span>
              <input type="file" accept="application/json,.json"
                onChange={(e) => void onImportScene(e.target.files?.[0] ?? null)} />
            </label>
          </section>

          {error && <div className="error" role="alert">{error}</div>}
        </div>
      </div>
    </div>
  );
}
