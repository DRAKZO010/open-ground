import type { EvalScope } from "./expr";
import { evaluateExpression } from "./expr";

export type SimVar = {
  name: string;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
};

export type SimEquation = {
  name: string;
  expr: string;
};

export type ExperimentSpec = {
  name: string;
  description: string;
  variables: SimVar[];
  equations: SimEquation[];
  outputs: string[];
};

export const BERNOULLI_PRESET: ExperimentSpec = {
  name: "Bernoulli Principle (Venturi Pipe)",
  description:
    "Flow through a narrowing pipe. Continuity: A1*v1 = A2*v2. Bernoulli (horizontal): P1 + 1/2*rho*v1^2 = P2 + 1/2*rho*v2^2.",
  variables: [
    { name: "rho", label: "Density", unit: "kg/m^3", value: 1000, min: 100, max: 2000, step: 50 },
    { name: "P1", label: "Inlet pressure", unit: "Pa", value: 200000, min: 50000, max: 500000, step: 5000 },
    { name: "A1", label: "Inlet area", unit: "m^2", value: 0.08, min: 0.02, max: 0.12, step: 0.005 },
    { name: "A2", label: "Throat area", unit: "m^2", value: 0.03, min: 0.01, max: 0.12, step: 0.005 },
    { name: "v1", label: "Inlet velocity", unit: "m/s", value: 2.0, min: 0.2, max: 8, step: 0.1 },
  ],
  equations: [
    { name: "v2", expr: "(v1 * A1) / A2" },
    { name: "P2", expr: "P1 + 0.5 * rho * (v1^2 - v2^2)" },
    { name: "dyn1", expr: "0.5 * rho * v1^2" },
    { name: "dyn2", expr: "0.5 * rho * v2^2" },
    { name: "const1", expr: "P1 + dyn1" },
    { name: "const2", expr: "P2 + dyn2" },
  ],
  outputs: ["v2", "P2", "dyn1", "dyn2", "const1", "const2"],
};

export function computeSpec(spec: ExperimentSpec): { scope: EvalScope; errors: Record<string, string> } {
  const scope: EvalScope = {};
  const errors: Record<string, string> = {};
  for (const v of spec.variables) {
    scope[v.name] = v.value;
  }
  for (const eq of spec.equations) {
    try {
      const value = evaluateExpression(eq.expr, scope);
      scope[eq.name] = value;
    } catch (e) {
      errors[eq.name] = e instanceof Error ? e.message : String(e);
    }
  }
  return { scope, errors };
}
