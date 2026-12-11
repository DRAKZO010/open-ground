import { describe, expect, it } from "vitest";
import { evaluateExpression } from "../src/core/expr";
import { computeSpec, BERNOULLI_PRESET } from "../src/core/experiment";

describe("experiment engine", () => {
  it("evaluates expressions safely", () => {
    expect(evaluateExpression("1+2*3", {})).toBe(7);
    expect(evaluateExpression("(v1 * A1) / A2", { v1: 2, A1: 0.08, A2: 0.03 })).toBeCloseTo(5.3333333333, 8);
    expect(
      evaluateExpression("P1 + 0.5 * rho * (v1^2 - v2^2)", { P1: 200000, rho: 1000, v1: 2, v2: 16 / 3 }),
    ).toBeCloseTo(187777.77777777778, 6);
  });

  it("computes bernoulli preset and preserves constant", () => {
    const { scope, errors } = computeSpec(BERNOULLI_PRESET);
    expect(Object.keys(errors).length).toBe(0);
    expect(scope.v2).toBeCloseTo(5.3333333333, 8);
    expect(scope.const1).toBeCloseTo(scope.const2!, 6);
  });
});
