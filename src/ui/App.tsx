import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";

type Sim = {
  rho: number;
  p1: number;
  a1: number;
  a2: number;
  v1: number;
};

const DEFAULT: Sim = { rho: 1000, p1: 200000, a1: 0.08, a2: 0.03, v1: 2.0 };

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function drawArrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string) {
  const head = 8;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const a = Math.atan2(dy, dx);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(a - Math.PI / 6), y2 - head * Math.sin(a - Math.PI / 6));
  ctx.lineTo(x2 - head * Math.cos(a + Math.PI / 6), y2 - head * Math.sin(a + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

function mixColor(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  const r = Math.round(lerp(pa[0], pb[0], t));
  const g = Math.round(lerp(pa[1], pb[1], t));
  const bl = Math.round(lerp(pa[2], pb[2], t));
  return `rgb(${r},${g},${bl})`;
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function App() {
  const [sim, setSim] = useState<Sim>(DEFAULT);
  const [running, setRunning] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<{ x: number; y: number }[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef<number>(0);

  const calc = useMemo(() => {
    const a1 = Math.max(0.005, sim.a1);
    const a2 = Math.max(0.005, sim.a2);
    const v1 = Math.max(0, sim.v1);
    const rho = Math.max(1, sim.rho);
    const p1 = Math.max(0, sim.p1);
    const v2 = (v1 * a1) / a2;
    const p2 = p1 + 0.5 * rho * (v1 * v1 - v2 * v2);
    const c1 = p1 + 0.5 * rho * v1 * v1;
    const c2 = p2 + 0.5 * rho * v2 * v2;
    return { a1, a2, v1, v2, p1, p2, rho, c1, c2 };
  }, [sim]);

  useEffect(() => {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < 140; i++) {
      pts.push({ x: Math.random(), y: 0.15 + Math.random() * 0.7 });
    }
    particlesRef.current = pts;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = (t: number) => {
      rafRef.current = requestAnimationFrame(draw);
      const dt = lastRef.current ? Math.min(0.05, (t - lastRef.current) / 1000) : 0.016;
      lastRef.current = t;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const pad = 28;
      const pipeLeft = pad;
      const pipeRight = w - pad;
      const pipeW = pipeRight - pipeLeft;
      const midY = h * 0.42;
      const maxR = h * 0.24;
      const r1 = clamp(Math.sqrt(calc.a1) * 140, 35, maxR);
      const r2 = clamp(Math.sqrt(calc.a2) * 140, 18, maxR);
      const xA = pipeLeft + pipeW * 0.18;
      const xB = pipeLeft + pipeW * 0.42;
      const xC = pipeLeft + pipeW * 0.58;
      const xD = pipeLeft + pipeW * 0.82;

      const topAt = (x: number) => {
        if (x <= xA) return midY - r1;
        if (x <= xB) return midY - lerp(r1, r2, smooth((x - xA) / (xB - xA)));
        if (x <= xC) return midY - r2;
        if (x <= xD) return midY - lerp(r2, r1, smooth((x - xC) / (xD - xC)));
        return midY - r1;
      };
      const botAt = (x: number) => {
        if (x <= xA) return midY + r1;
        if (x <= xB) return midY + lerp(r1, r2, smooth((x - xA) / (xB - xA)));
        if (x <= xC) return midY + r2;
        if (x <= xD) return midY + lerp(r2, r1, smooth((x - xC) / (xD - xC)));
        return midY + r1;
      };
      const radiusAt = (x: number) => (botAt(x) - topAt(x)) / 2;
      const areaAt = (x: number) => {
        const r = radiusAt(x);
        return Math.max(0.001, r * r);
      };

      ctx.fillStyle = "#0b0f15";
      ctx.fillRect(0, 0, w, h);

      ctx.beginPath();
      const steps = 220;
      for (let i = 0; i <= steps; i++) {
        const x = pipeLeft + (pipeW * i) / steps;
        const y = topAt(x);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = steps; i >= 0; i--) {
        const x = pipeLeft + (pipeW * i) / steps;
        const y = botAt(x);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const grad = ctx.createLinearGradient(pipeLeft, 0, pipeRight, 0);
      grad.addColorStop(0, "#15314d");
      grad.addColorStop(0.5, "#0f4a63");
      grad.addColorStop(1, "#15314d");
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = "#9bb3cc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const x = pipeLeft + (pipeW * i) / steps;
        const y = topAt(x);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const x = pipeLeft + (pipeW * i) / steps;
        const y = botAt(x);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = "#d7e3f1";
      ctx.font = "12px ui-monospace, Consolas, monospace";
      ctx.fillText("Section 1 (wide)", pipeLeft + 10, topAt(pipeLeft + 10) - 10);
      ctx.fillText("Section 2 (narrow)", (xB + xC) / 2 - 45, topAt((xB + xC) / 2) - 10);

      drawArrow(ctx, xA - 40, midY, xA - 5, midY, "#7fd7ff");
      ctx.fillStyle = "#7fd7ff";
      ctx.fillText(`v1 = ${calc.v1.toFixed(2)} m/s`, pipeLeft + 8, midY + r1 + 24);
      ctx.fillText(`P1 = ${calc.p1.toFixed(0)} Pa`, pipeLeft + 8, midY + r1 + 40);

      ctx.fillStyle = "#ffd37a";
      ctx.fillText(`v2 = ${calc.v2.toFixed(2)} m/s`, (xB + xC) / 2 - 40, midY + r1 + 24);
      ctx.fillText(`P2 = ${calc.p2.toFixed(0)} Pa`, (xB + xC) / 2 - 40, midY + r1 + 40);

      const speedScale = 55;
      const pts = particlesRef.current;
      for (const p of pts) {
        if (running) {
          const x = pipeLeft + p.x * pipeW;
          const aLocal = areaAt(x);
          const a1v = areaAt(pipeLeft + pipeW * 0.1);
          const vLocal = calc.v1 * (a1v / aLocal);
          p.x += (vLocal * speedScale * dt) / pipeW;
          if (p.x > 1.02) {
            p.x = -0.02;
            p.y = 0.15 + Math.random() * 0.7;
          }
        }
        const x = pipeLeft + p.x * pipeW;
        const top = topAt(x);
        const bot = botAt(x);
        const y = top + p.y * (bot - top);
        const aLocal = areaAt(x);
        const a1v = areaAt(pipeLeft + pipeW * 0.1);
        const vLocal = calc.v1 * (a1v / aLocal);
        const tColor = clamp((vLocal - calc.v1) / Math.max(0.1, calc.v2 - calc.v1 || 1), 0, 1);
        ctx.fillStyle = mixColor("#5fb3ff", "#ff9a5f", tColor);
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(pipeLeft, midY);
      ctx.lineTo(pipeRight, midY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#b8c7d9";
      ctx.font = "14px 'IBM Plex Sans', sans-serif";
      ctx.fillText("Bernoulli (horizontal):  P + 1/2 * rho * v^2 = constant", pad, h - 18);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [calc, running]);

  const set = (key: keyof Sim) => (e: ChangeEvent<HTMLInputElement>) => {
    const value = Number(e.target.value);
    setSim((s) => ({ ...s, [key]: value }));
  };

  const reset = () => {
    setSim(DEFAULT);
    setRunning(true);
  };

  return (
    <div className="app">
      <header className="header">
        <div>
          <div className="title">The Open Ground</div>
          <div className="subtitle">Bernoulli Principle — flow in a venturi pipe</div>
        </div>
        <div className="status-pill" data-running={running ? "yes" : "no"}>
          {running ? "Flowing" : "Paused"}
        </div>
      </header>

      <div className="main">
        <div className="view-panel">
          <div className="view" style={{ minHeight: "52vh" }}>
            <canvas ref={canvasRef} className="sim-canvas" />
          </div>
          <div className="chart-wrap">
            <div className="chart-title">What to notice</div>
            <div className="note">
              The pipe narrows in the middle. The same amount of fluid must pass each section per second
              (continuity: A1*v1 = A2*v2), so fluid speeds up in the narrow section. Bernoulli&apos;s principle says
              the total energy per volume stays constant along the streamline: P + 1/2*rho*v^2 = constant
              (horizontal pipe, no height change). Faster flow means a larger kinetic term, so pressure drops in the throat.
            </div>
          </div>
        </div>

        <div className="side">
          <section className="panel">
            <h3>Controls</h3>
            <div className="row buttons">
              <button onClick={() => setRunning((r) => !r)}>{running ? "Pause" : "Play"}</button>
              <button onClick={reset}>Reset</button>
            </div>
            <label className="field"><span>Inlet velocity v1 (m/s)</span>
              <input type="range" min={0.2} max={8} step={0.1} value={sim.v1} onChange={set("v1")} />
              <div className="meta">{sim.v1.toFixed(2)}</div>
            </label>
            <label className="field"><span>Inlet area A1 (m^2)</span>
              <input type="range" min={0.02} max={0.12} step={0.005} value={sim.a1} onChange={set("a1")} />
              <div className="meta">{sim.a1.toFixed(3)}</div>
            </label>
            <label className="field"><span>Throat area A2 (m^2)</span>
              <input type="range" min={0.01} max={0.12} step={0.005} value={sim.a2} onChange={set("a2")} />
              <div className="meta">{sim.a2.toFixed(3)}</div>
            </label>
            <label className="field"><span>Density rho (kg/m^3)</span>
              <input type="range" min={100} max={2000} step={50} value={sim.rho} onChange={set("rho")} />
              <div className="meta">{sim.rho.toFixed(0)}</div>
            </label>
            <label className="field"><span>Inlet pressure P1 (Pa)</span>
              <input type="range" min={50000} max={500000} step={5000} value={sim.p1} onChange={set("p1")} />
              <div className="meta">{sim.p1.toFixed(0)}</div>
            </label>
          </section>

          <section className="panel">
            <h3>Calculated values</h3>
            <div className="readouts">
              <div><span className="k">A1 (wide)</span><span className="v">{calc.a1.toFixed(4)} m^2</span></div>
              <div><span className="k">A2 (narrow)</span><span className="v">{calc.a2.toFixed(4)} m^2</span></div>
              <div><span className="k">v1</span><span className="v">{calc.v1.toFixed(3)} m/s</span></div>
              <div><span className="k">v2</span><span className="v">{calc.v2.toFixed(3)} m/s</span></div>
              <div><span className="k">P1</span><span className="v">{calc.p1.toFixed(1)} Pa</span></div>
              <div><span className="k">P2</span><span className="v">{calc.p2.toFixed(1)} Pa</span></div>
              <div><span className="k">1/2*rho*v1^2</span><span className="v">{(0.5 * calc.rho * calc.v1 * calc.v1).toFixed(1)} Pa</span></div>
              <div><span className="k">1/2*rho*v2^2</span><span className="v">{(0.5 * calc.rho * calc.v2 * calc.v2).toFixed(1)} Pa</span></div>
              <div><span className="k">P1 + 1/2*rho*v1^2</span><span className="v">{calc.c1.toFixed(1)}</span></div>
              <div><span className="k">P2 + 1/2*rho*v2^2</span><span className="v">{calc.c2.toFixed(1)}</span></div>
            </div>
            <div className="meta" style={{ marginTop: 10, color: Math.abs(calc.c1 - calc.c2) < 1e-6 ? "#9be3a1" : "#ffcf8e" }}>
              Constant check: {Math.abs(calc.c1 - calc.c2) < 1e-6 ? "equal (Bernoulli holds)" : `diff ${Math.abs(calc.c1 - calc.c2).toExponential(2)}`}
            </div>
            {calc.p2 < 0 && <div className="error" style={{ marginTop: 8 }}>P2 is negative with these values — physically this would mean cavitation / invalid regime. Try lower v1 or a larger throat.</div>}
          </section>
        </div>
      </div>
    </div>
  );
}
