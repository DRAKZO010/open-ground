export function downloadText(filename: string, text: string, mime = "text/plain"): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function telemetryCsv(rows: { step: number; time: number; temperature: number; ke: number; pe: number; total: number }[]): string {
  const header = "step,time,temperature,kineticEnergyPerParticle,potentialEnergyPerParticle,totalEnergyPerParticle";
  const lines = rows.map(
    (r) => `${r.step},${r.time},${r.temperature},${r.ke},${r.pe},${r.total}`,
  );
  return [header, ...lines].join("\n");
}
