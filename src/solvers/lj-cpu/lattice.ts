// FCC lattice for cubic box of side L.
// Returns flat xyz Float64Array of length 3*N.
// N must be 4*n^3 for integer n (FCC: 4 atoms per unit cell).
// For "supported FCC counts" that are not perfect 4*n^3 in the usual sense,
// we generate the standard FCC cell and truncate? No - all listed counts are 4*n^3:
// 108=4*27 (n=3), 256=4*64 (n=4), 500=4*125 (n=5), 864=4*216 (n=6),
// 1372=4*343 (n=7), 2048=4*512 (n=8), 4000=4*1000 (n=10) -- wait 4000/4=1000 yes.
// So all are 4*n^3.

export function fccCountForN(nCells: number): number {
  return 4 * nCells * nCells * nCells;
}

export function nCellsForCount(N: number): number {
  const n = Math.round(Math.cbrt(N / 4));
  if (4 * n * n * n !== N) {
    throw new Error("N is not a valid FCC count (4*n^3): " + N);
  }
  return n;
}

export function createFccPositions(N: number, L: number): Float64Array {
  const nCells = nCellsForCount(N);
  const a = L / nCells; // lattice constant
  const positions = new Float64Array(3 * N);
  const basis = [
    [0, 0, 0],
    [0.5, 0.5, 0],
    [0.5, 0, 0.5],
    [0, 0.5, 0.5],
  ] as const;

  let idx = 0;
  for (let ix = 0; ix < nCells; ix++) {
    for (let iy = 0; iy < nCells; iy++) {
      for (let iz = 0; iz < nCells; iz++) {
        for (let b = 0; b < 4; b++) {
          const base = basis[b]!;
          positions[idx++] = (ix + base[0]) * a;
          positions[idx++] = (iy + base[1]) * a;
          positions[idx++] = (iz + base[2]) * a;
        }
      }
    }
  }
  if (idx !== 3 * N) {
    throw new Error("FCC generation produced wrong count: " + idx + " != " + 3 * N);
  }
  return positions;
}
