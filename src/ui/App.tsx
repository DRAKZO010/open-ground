import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { BERNOULLI_PRESET, computeSpec, type ExperimentSpec } from "../core/experiment";

function cloneSpec(spec: ExperimentSpec): ExperimentSpec {
  return JSON.parse(JSON.stringify(spec)) as ExperimentSpec;
}
function clamp(v: number, min: number, max: number): number { return Math.max(min, Math.min(max, v)); }
function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function smooth(t: number): number { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); }
function drawArrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string) {
  const head = 8; const dx = x2 - x1; const dy = y2 - y1; const a = Math.atan2(dy, dx);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(a - Math.PI / 6), y2 - head * Math.sin(a - Math.PI / 6));
  ctx.lineTo(x2 - head * Math.cos(a + Math.PI / 6), y2 - head * Math.sin(a + Math.PI / 6));
  ctx.closePath(); ctx.fill();
}
function mixColor(a: string, b: string, t: number): string {
  const pa = parseHex(a); const pb = parseHex(b);
  const r = Math.round(lerp(pa[0], pb[0], t)); const g = Math.round(lerp(pa[1], pb[1], t)); const bl = Math.round(lerp(pa[2], pb[2], t));
  return `rgb(${r},${g},${bl})`;
}
function parseHex(hex: string): [number, number, number] {
  const h = hex.replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

const STORAGE_KEY = "open-ground-experiment-spec-v1";
const AI_KEY_STORAGE = "open-ground-ai-key";
const AI_MODEL_STORAGE = "open-ground-ai-model";

function loadSpec(): ExperimentSpec {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneSpec(BERNOULLI_PRESET);
    const parsed = JSON.parse(raw) as ExperimentSpec;
    if (!parsed || !Array.isArray(parsed.variables) || !Array.isArray(parsed.equations)) return cloneSpec(BERNOULLI_PRESET);
    return parsed;
  } catch {
    return cloneSpec(BERNOULLI_PRESET);
  }
}

export function App() {
  const [spec, setSpec] = useState<ExperimentSpec>(loadSpec);
  const [running, setRunning] = useState(true);
  const [prompt, setPrompt] = useState("Bernoulli venturi pipe flow");
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(AI_KEY_STORAGE) ?? "");
  const [model, setModel] = useState(() => {
    const saved = localStorage.getItem(AI_MODEL_STORAGE);
    const unavailable = new Set(["gpt-4o-mini", "gemini-2.0-flash", "gemini-2.5-flash-lite"]);
    if (saved && !unavailable.has(saved)) return saved;
    return "gemini-3.5-flash-lite";
  });
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<{ x: number; y: number }[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef<number>(0);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(spec)); }, [spec]);
  useEffect(() => { localStorage.setItem(AI_KEY_STORAGE, apiKey); }, [apiKey]);
  useEffect(() => { localStorage.setItem(AI_MODEL_STORAGE, model); }, [model]);

  const computed = useMemo(() => computeSpec(spec), [spec]);
  const scope = computed.scope;
  const errors = computed.errors;
  const num = (name: string, fallback: number): number => {
    const v = scope[name];
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  };

  useEffect(() => {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < 140; i++) pts.push({ x: Math.random(), y: 0.15 + Math.random() * 0.7 });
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
      const w = canvas.clientWidth; const h = canvas.clientHeight;
      canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);

      const A1 = Math.max(0.005, num("A1", 0.08));
      const A2 = Math.max(0.005, num("A2", 0.03));
      const v1 = Math.max(0, num("v1", 2));
      const v2 = Math.max(0, num("v2", (v1 * A1) / A2));
      const P1 = num("P1", 200000);
      const P2 = num("P2", P1);

      const pad = 28; const pipeLeft = pad; const pipeRight = w - pad; const pipeW = pipeRight - pipeLeft;
      const midY = h * 0.42; const maxR = h * 0.24;
      const r1 = clamp(Math.sqrt(A1) * 140, 35, maxR);
      const r2 = clamp(Math.sqrt(A2) * 140, 18, maxR);
      const xA = pipeLeft + pipeW * 0.18; const xB = pipeLeft + pipeW * 0.42; const xC = pipeLeft + pipeW * 0.58; const xD = pipeLeft + pipeW * 0.82;
      const topAt = (x: number) => {
        if (x <= xA) return midY - r1;
        if (x <= xB) return midY - lerp(r1, r2, smooth((x - xA) / (xB - xA)));
        if (x <= xC) return midY - r2;
        if (x <= xD) return midY - lerp(r2, r1, smooth((x - xC) / (xD - xC)));
        return midY - r1;
      };
      const botAt = (x: number) => 2 * midY - topAt(x);
      const areaAt = (x: number) => { const r = (botAt(x) - topAt(x)) / 2; return Math.max(0.001, r * r); };

      ctx.fillStyle = "#0b0f15"; ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      const steps = 220;
      for (let i = 0; i <= steps; i++) { const x = pipeLeft + (pipeW * i) / steps; const y = topAt(x); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      for (let i = steps; i >= 0; i--) { const x = pipeLeft + (pipeW * i) / steps; ctx.lineTo(x, botAt(x)); }
      ctx.closePath();
      const grad = ctx.createLinearGradient(pipeLeft, 0, pipeRight, 0);
      grad.addColorStop(0, "#15314d"); grad.addColorStop(0.5, "#0f4a63"); grad.addColorStop(1, "#15314d");
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = "#9bb3cc"; ctx.lineWidth = 2;
      ctx.beginPath(); for (let i = 0; i <= steps; i++) { const x = pipeLeft + (pipeW * i) / steps; const y = topAt(x); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke();
      ctx.beginPath(); for (let i = 0; i <= steps; i++) { const x = pipeLeft + (pipeW * i) / steps; const y = botAt(x); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke();

      ctx.fillStyle = "#d7e3f1"; ctx.font = "12px ui-monospace, Consolas, monospace";
      ctx.fillText("Section 1 (wide)", pipeLeft + 10, topAt(pipeLeft + 10) - 10);
      ctx.fillText("Section 2 (narrow)", (xB + xC) / 2 - 45, topAt((xB + xC) / 2) - 10);
      drawArrow(ctx, xA - 40, midY, xA - 5, midY, "#7fd7ff");
      ctx.fillStyle = "#7fd7ff";
      ctx.fillText(`v1 = ${v1.toFixed(2)} m/s`, pipeLeft + 8, midY + r1 + 24);
      ctx.fillText(`P1 = ${P1.toFixed(0)} Pa`, pipeLeft + 8, midY + r1 + 40);
      ctx.fillStyle = "#ffd37a";
      ctx.fillText(`v2 = ${v2.toFixed(2)} m/s`, (xB + xC) / 2 - 40, midY + r1 + 24);
      ctx.fillText(`P2 = ${P2.toFixed(0)} Pa`, (xB + xC) / 2 - 40, midY + r1 + 40);

      const speedScale = 55;
      for (const p of particlesRef.current) {
        if (running) {
          const x = pipeLeft + p.x * pipeW;
          const aLocal = areaAt(x); const a1v = areaAt(pipeLeft + pipeW * 0.1);
          const vLocal = Math.max(0, v1) * (a1v / aLocal);
          p.x += (vLocal * speedScale * dt) / pipeW;
          if (p.x > 1.02) { p.x = -0.02; p.y = 0.15 + Math.random() * 0.7; }
        }
        const x = pipeLeft + p.x * pipeW; const top = topAt(x); const bot = botAt(x);
        const y = top + p.y * (bot - top);
        const aLocal = areaAt(x); const a1v = areaAt(pipeLeft + pipeW * 0.1);
        const vLocal = Math.max(0, v1) * (a1v / aLocal);
        const tColor = clamp((vLocal - v1) / Math.max(0.1, Math.abs(v2 - v1) || 1), 0, 1);
        ctx.fillStyle = mixColor("#5fb3ff", "#ff9a5f", tColor);
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(pipeLeft, midY); ctx.lineTo(pipeRight, midY); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "#b8c7d9"; ctx.font = "14px 'IBM Plex Sans', sans-serif";
      ctx.fillText(spec.name, pad, h - 18);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => { if (rafRef.current !== null) cancelAnimationFrame(rafRef.current); };
  }, [scope, running, spec.name]);

  const setVar = (index: number, patch: Partial<ExperimentSpec["variables"][number]>) => {
    setSpec((prev) => { const next = cloneSpec(prev); next.variables[index] = { ...next.variables[index]!, ...patch }; return next; });
  };
  const setEq = (index: number, patch: Partial<ExperimentSpec["equations"][number]>) => {
    setSpec((prev) => { const next = cloneSpec(prev); next.equations[index] = { ...next.equations[index]!, ...patch }; return next; });
  };
  const addVar = () => setSpec((prev) => ({ ...prev, variables: [...prev.variables, { name: `v${prev.variables.length + 1}`, label: "New variable", unit: "", value: 1, min: 0, max: 10, step: 0.1 }] }));
  const addEq = () => setSpec((prev) => ({ ...prev, equations: [...prev.equations, { name: `out${prev.equations.length + 1}`, expr: "0" }] }));
  const removeVar = (i: number) => setSpec((prev) => ({ ...prev, variables: prev.variables.filter((_, idx) => idx !== i) }));
  const removeEq = (i: number) => setSpec((prev) => ({ ...prev, equations: prev.equations.filter((_, idx) => idx !== i) }));
  const reset = () => { setSpec(cloneSpec(BERNOULLI_PRESET)); setRunning(true); setAiStatus(null); };

  const generateWithAI = async () => {
    setAiStatus(null);
    if (!apiKey.trim()) { setAiStatus("Enter a Gemini API key first (stored locally in your browser)."); return; }
    setAiBusy(true);
    try {
      const system = `You generate physics experiment specs as strict JSON only. No markdown.
Schema:
{"name":string,"description":string,"variables":[{"name":string,"label":string,"unit":string,"value":number,"min":number,"max":number,"step":number}],"equations":[{"name":string,"expr":string}],"outputs":[string]}
Rules: variables are inputs. equations compute outputs in order and may reference variables and previous equation names. expr supports + - * / ^ parentheses and sqrt/sin/cos/tan/abs/log/exp/min/max/pow and pi,e. Keep it physically meaningful and simple.
If the experiment is fluid/venturi flow, use names A1,A2,v1,P1,rho and outputs v2,P2,const1,const2 for best visualization.
For other experiments (e.g. Carnot engine), use clear names like T_hot,T_cold,Q_h,Q_c,W,efficiency and include meaningful equations/outputs.
Return JSON only.`;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: `${system}\n\nCreate an experiment spec for: ${prompt}` }] }],
          generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
        }),
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`Gemini API error ${res.status}: ${txt.slice(0, 300)}`);
      }
      const data = await res.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const content = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text ?? "").join("");
      if (!content || !content.trim()) throw new Error("No content in Gemini response");
      const jsonText = content.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(jsonText) as ExperimentSpec;
      if (!parsed || !Array.isArray(parsed.variables) || !Array.isArray(parsed.equations)) throw new Error("Invalid spec shape");
      parsed.outputs = Array.isArray(parsed.outputs) ? parsed.outputs : parsed.equations.map((e) => e.name);
      setSpec(parsed);
      setAiStatus(`Loaded: ${parsed.name || "experiment"} (${parsed.variables.length} variables, ${parsed.equations.length} equations). You can edit any variable/equation below.`);
    } catch (e) {
      setAiStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="app">
      <header className="header">
        <div>
          <div className="title">The Open Ground</div>
          <div className="subtitle">Editable experiment sandbox (equations, values, AI-generated specs)</div>
        </div>
        <div className="status-pill" data-running={running ? "yes" : "no"}>{running ? "Running" : "Paused"}</div>
      </header>

      <div className="main">
        <div className="view-panel">
          <div className="view" style={{ minHeight: "48vh" }}>
            <canvas ref={canvasRef} className="sim-canvas" />
          </div>
          <div className="chart-wrap">
            <div className="chart-title">Description (editable)</div>
            <textarea className="text-area" value={spec.description} onChange={(e) => setSpec({ ...spec, description: e.target.value })} />
          </div>
        </div>

        <div className="side">
          <section className="panel">
            <h3>Run / Preset</h3>
            <div className="row buttons">
              <button onClick={() => setRunning((r) => !r)}>{running ? "Pause" : "Play"}</button>
              <button onClick={reset}>Reset to Bernoulli</button>
            </div>
          </section>

          <section className="panel">
            <h3>AI Experiment Builder</h3>
            <label className="field"><span>Name/describe an experiment</span>
              <input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. Bernoulli venturi / projectile motion" />
            </label>
            <label className="field"><span>Gemini model (free tier)</span>
              <input list="gemini-models" value={model} onChange={(e) => setModel(e.target.value)} placeholder="gemini-3.5-flash-lite" />
              <datalist id="gemini-models">
                <option value="gemini-3.5-flash-lite" />
                <option value="gemini-2.5-flash" />
                <option value="gemini-3.8-flash" />
                <option value="gemini-2.5-flash-lite" />
                <option value="gemini-1.5-flash" />
              </datalist>
            </label>
            <label className="field"><span>Gemini API key (stored locally in browser)</span>
              <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="AIza..." />
            </label>
            <div className="row buttons">
              <button onClick={() => void generateWithAI()} disabled={aiBusy}>{aiBusy ? "Generating..." : "Generate experiment"}</button>
            </div>
            {aiStatus && <div className="meta" style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>{aiStatus}</div>}
            <div className="meta" style={{ marginTop: 8 }}>AI returns editable JSON spec (no code execution). Visual is venturi-style (best when spec uses A1/A2/v1/P1/v2/P2); all variables/equations still compute and are editable for any experiment.</div>
          </section>

          <section className="panel">
            <h3>Variables (edit any value)</h3>
            {spec.variables.map((v, i) => (
              <div className="editor-row" key={`${v.name}-${i}`}>
                <div className="editor-grid">
                  <input value={v.name} onChange={(e) => setVar(i, { name: e.target.value })} placeholder="name" />
                  <input value={v.label} onChange={(e) => setVar(i, { label: e.target.value })} placeholder="label" />
                  <input value={v.unit} onChange={(e) => setVar(i, { unit: e.target.value })} placeholder="unit" />
                  <input type="number" value={v.value} step={v.step || 1} onChange={(e) => setVar(i, { value: Number(e.target.value) })} />
                </div>
                <label className="field"><span>{v.label || v.name} = {v.value} {v.unit}</span>
                  <input type="range" min={v.min} max={v.max} step={v.step || 0.1} value={v.value}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setVar(i, { value: Number(e.target.value) })} />
                </label>
                <div className="row buttons"><button onClick={() => removeVar(i)}>Remove</button></div>
              </div>
            ))}
            <div className="row buttons"><button onClick={addVar}>Add variable</button></div>
          </section>

          <section className="panel">
            <h3>Equations (edit any formula)</h3>
            {spec.equations.map((eq, i) => (
              <div className="editor-row" key={`${eq.name}-${i}`}>
                <div className="editor-grid eq">
                  <input value={eq.name} onChange={(e) => setEq(i, { name: e.target.value })} placeholder="output name" />
                  <input value={eq.expr} onChange={(e) => setEq(i, { expr: e.target.value })} placeholder="expression" />
                </div>
                <div className="meta">{eq.name} = {Number.isFinite(scope[eq.name]) ? (scope[eq.name] as number).toFixed(6) : "?"}{errors[eq.name] ? ` | error: ${errors[eq.name]}` : ""}</div>
                <div className="row buttons"><button onClick={() => removeEq(i)}>Remove</button></div>
              </div>
            ))}
            <div className="row buttons"><button onClick={addEq}>Add equation</button></div>
          </section>

          <section className="panel">
            <h3>Computed outputs</h3>
            <div className="readouts">
              {spec.equations.map((eq) => (
                <div key={eq.name}><span className="k">{eq.name}</span><span className="v">{Number.isFinite(scope[eq.name]) ? (scope[eq.name] as number).toFixed(6) : "error"}</span></div>
              ))}
            </div>
            {Object.keys(errors).length > 0 && <div className="error" style={{ marginTop: 8 }}>{Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join("\n")}</div>}
          </section>
        </div>
      </div>
    </div>
  );
}
