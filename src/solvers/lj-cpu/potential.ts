// Reduced LJ units: sigma = epsilon = 1.
// U(r) = 4 (r^-12 - r^-6)
// U'(r) = 24 (-2*r^-13 + r^-7) = 4*(-12*r^-13 + 6*r^-7)
// Force-shifted potential (Stoddard-Ford):
//   Usf(r) = U(r) - U(rc) - (r-rc) * U'(rc)  for r < rc, else 0
//   dUsf/dr(r) = U'(r) - U'(rc)
//   F(r) = -dUsf/dr * (r_vec/r) = -(U'(r) - U'(rc)) * (r_vec/r)

export function ljPotential(r: number): number {
  const invR = 1 / r;
  const invR2 = invR * invR;
  const invR6 = invR2 * invR2 * invR2;
  const invR12 = invR6 * invR6;
  return 4 * (invR12 - invR6);
}

export function ljPotentialDerivative(r: number): number {
  const invR = 1 / r;
  const invR2 = invR * invR;
  const invR6 = invR2 * invR2 * invR2;
  const invR7 = invR6 * invR;
  const invR13 = invR6 * invR6 * invR;
  // d/dr 4(r^-12 - r^-6) = 4(-12*r^-13 + 6*r^-7)
  return 4 * (-12 * invR13 + 6 * invR7);
}

export function forceShiftedPotential(r: number, rc: number): number {
  if (r >= rc) return 0;
  return ljPotential(r) - ljPotential(rc) - (r - rc) * ljPotentialDerivative(rc);
}

export function forceShiftedPotentialDerivative(r: number, rc: number): number {
  if (r >= rc) return 0;
  return ljPotentialDerivative(r) - ljPotentialDerivative(rc);
}

// Returns scalar F/r such that force vector is (F/r) * r_vec = -dUsf/dr * r_vec / r
export function forceOverR(r: number, rc: number): number {
  if (r >= rc) return 0;
  // -dUsf/dr / r
  return -forceShiftedPotentialDerivative(r, rc) / r;
}
