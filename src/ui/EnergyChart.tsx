import { useEffect, useRef } from "react";

type Point = { step: number; total: number };

export function EnergyChart(props: { points: Point[] }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // background
    ctx.fillStyle = "#12161d";
    ctx.fillRect(0, 0, w, h);

    const pts = props.points;
    if (pts.length < 2) {
      ctx.fillStyle = "#8a93a3";
      ctx.font = "12px ui-monospace, monospace";
      ctx.fillText("energy chart (waiting for samples)", 10, 20);
      return;
    }

    let min = Infinity;
    let max = -Infinity;
    for (const p of pts) {
      if (p.total < min) min = p.total;
      if (p.total > max) max = p.total;
    }
    if (!(max > min)) {
      max = min + 1e-6;
    }
    const pad = (max - min) * 0.15 || 1e-6;
    min -= pad;
    max += pad;

    const left = 42;
    const right = 8;
    const top = 10;
    const bottom = 20;
    const iw = w - left - right;
    const ih = h - top - bottom;

    // axes
    ctx.strokeStyle = "#334055";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, top + ih);
    ctx.lineTo(left + iw, top + ih);
    ctx.stroke();

    ctx.fillStyle = "#8a93a3";
    ctx.font = "11px ui-monospace, monospace";
    ctx.fillText(max.toExponential(2), 2, top + 8);
    ctx.fillText(min.toExponential(2), 2, top + ih);

    const x0 = pts[0]!.step;
    const x1 = pts[pts.length - 1]!.step;
    const dx = x1 - x0 || 1;
    const xFor = (s: number) => left + ((s - x0) / dx) * iw;
    const yFor = (v: number) => top + (1 - (v - min) / (max - min)) * ih;

    ctx.strokeStyle = "#6ec1ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = xFor(p.step);
      const y = yFor(p.total);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = "#8a93a3";
    ctx.fillText(`step ${x1}`, left + iw - 55, h - 4);
    ctx.fillText("E/N (reduced)", left + 6, h - 4);
  }, [props.points]);

  return <canvas ref={ref} className="energy-chart" />;
}
