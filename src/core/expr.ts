export type EvalScope = Record<string, number>;

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  log: (x) => Math.log(x),
  exp: (x) => Math.exp(x),
  min: (a, b) => Math.min(a, b),
  max: (a, b) => Math.max(a, b),
  pow: (a, b) => Math.pow(a, b),
};

type Token =
  | { kind: "num"; value: number }
  | { kind: "id"; value: string }
  | { kind: "op"; value: string }
  | { kind: "lparen" }
  | { kind: "rparen" }
  | { kind: "comma" };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /[0-9.]/.test(input[j]!)) j++;
      const raw = input.slice(i, j);
      if ((raw.match(/\./g) ?? []).length > 1) throw new Error(`Invalid number: ${raw}`);
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new Error(`Invalid number: ${raw}`);
      tokens.push({ kind: "num", value });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j]!)) j++;
      tokens.push({ kind: "id", value: input.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ kind: "op", value: ch }); i++; continue;
    }
    if (ch === "(") { tokens.push({ kind: "lparen" }); i++; continue; }
    if (ch === ")") { tokens.push({ kind: "rparen" }); i++; continue; }
    if (ch === ",") { tokens.push({ kind: "comma" }); i++; continue; }
    throw new Error(`Unexpected character: ${ch}`);
  }
  return tokens;
}

type Rpn =
  | { kind: "num"; value: number }
  | { kind: "id"; value: string }
  | { kind: "op"; value: string }
  | { kind: "fn"; name: string; argc: number };

function toRpn(tokens: Token[]): Rpn[] {
  const output: Rpn[] = [];
  const ops: Token[] = [];
  const argCount: number[] = [];
  const prec: Record<string, number> = { "u-": 5, "u+": 5, "^": 4, "*": 3, "/": 3, "+": 2, "-": 2 };
  const rightAssoc = new Set(["^", "u-", "u+"]);
  let prev: Token | null = null;

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx]!;
    if (tok.kind === "num") {
      output.push(tok);
      prev = tok;
      continue;
    }
    if (tok.kind === "id") {
      const next = tokens[idx + 1];
      if (next && next.kind === "lparen") {
        ops.push(tok);
        argCount.push(1);
        prev = tok;
      } else {
        output.push(tok);
        prev = tok;
      }
      continue;
    }
    if (tok.kind === "comma") {
      while (ops.length && ops[ops.length - 1]!.kind !== "lparen") {
        output.push(popOp(ops));
      }
      if (!ops.length) throw new Error("Misplaced comma");
      if (argCount.length) argCount[argCount.length - 1] = (argCount[argCount.length - 1] ?? 1) + 1;
      prev = tok;
      continue;
    }
    if (tok.kind === "op") {
      let name = tok.value;
      const unary = (name === "+" || name === "-") && (!prev || prev.kind === "op" || prev.kind === "lparen" || prev.kind === "comma");
      if (unary) name = name === "-" ? "u-" : "u+";
      while (ops.length) {
        const top = ops[ops.length - 1]!;
        if (top.kind === "op") {
          const pTop = prec[top.value] ?? 0;
          const pCur = prec[name] ?? 0;
          if ((rightAssoc.has(name) && pCur < pTop) || (!rightAssoc.has(name) && pCur <= pTop)) {
            output.push(popOp(ops));
            continue;
          }
        }
        break;
      }
      ops.push({ kind: "op", value: name });
      prev = tok;
      continue;
    }
    if (tok.kind === "lparen") {
      ops.push(tok);
      prev = tok;
      continue;
    }
    if (tok.kind === "rparen") {
      while (ops.length && ops[ops.length - 1]!.kind !== "lparen") {
        output.push(popOp(ops));
      }
      if (!ops.length) throw new Error("Mismatched parentheses");
      ops.pop();
      if (ops.length && ops[ops.length - 1]!.kind === "id") {
        const fn = ops.pop() as { kind: "id"; value: string };
        const argc = argCount.pop() ?? 1;
        const prevTok = tokens[idx - 1];
        const realArgc = prevTok && prevTok.kind === "lparen" ? 0 : argc;
        output.push({ kind: "fn", name: fn.value, argc: realArgc });
      }
      prev = tok;
      continue;
    }
  }

  while (ops.length) {
    const top = ops.pop()!;
    if (top.kind === "lparen" || top.kind === "rparen") throw new Error("Mismatched parentheses");
    output.push(top as Rpn);
  }
  return output;
}

function popOp(ops: Token[]): Rpn {
  const t = ops.pop()!;
  if (t.kind === "op") return { kind: "op", value: t.value };
  if (t.kind === "id") return { kind: "id", value: t.value };
  throw new Error("Unexpected token in operator stack");
}

export function evaluateExpression(input: string, scope: EvalScope): number {
  const expr = input.trim();
  if (!expr) throw new Error("Empty expression");
  const tokens = tokenize(expr);
  if (tokens.length === 0) throw new Error("Empty expression");
  const rpn = toRpn(tokens);
  const stack: number[] = [];

  for (const tok of rpn) {
    if (tok.kind === "num") { stack.push(tok.value); continue; }
    if (tok.kind === "id") {
      if (Object.prototype.hasOwnProperty.call(scope, tok.value)) {
        const v = scope[tok.value]!;
        if (!Number.isFinite(v)) throw new Error(`Non-finite variable: ${tok.value}`);
        stack.push(v);
      } else if (tok.value === "pi" || tok.value === "PI") {
        stack.push(Math.PI);
      } else if (tok.value === "e") {
        stack.push(Math.E);
      } else {
        throw new Error(`Unknown variable: ${tok.value}`);
      }
      continue;
    }
    if (tok.kind === "op") {
      if (tok.value === "u-") {
        if (stack.length < 1) throw new Error("Invalid expression");
        stack.push(-stack.pop()!);
        continue;
      }
      if (tok.value === "u+") {
        if (stack.length < 1) throw new Error("Invalid expression");
        stack.push(stack.pop()!);
        continue;
      }
      if (stack.length < 2) throw new Error("Invalid expression");
      const b = stack.pop()!;
      const a = stack.pop()!;
      let r: number;
      switch (tok.value) {
        case "+": r = a + b; break;
        case "-": r = a - b; break;
        case "*": r = a * b; break;
        case "/": r = a / b; break;
        case "^": r = Math.pow(a, b); break;
        default: throw new Error(`Unknown operator: ${tok.value}`);
      }
      if (!Number.isFinite(r)) throw new Error("Expression result is not finite");
      stack.push(r);
      continue;
    }
    if (tok.kind === "fn") {
      const fn = FUNCTIONS[tok.name];
      if (!fn) throw new Error(`Unknown function: ${tok.name}`);
      if (stack.length < tok.argc) throw new Error(`Invalid arguments for ${tok.name}`);
      const args = stack.splice(stack.length - tok.argc, tok.argc);
      const r = fn(...args);
      if (!Number.isFinite(r)) throw new Error("Expression result is not finite");
      stack.push(r);
      continue;
    }
  }

  if (stack.length !== 1) throw new Error("Invalid expression");
  return stack[0]!;
}
