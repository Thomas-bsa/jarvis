// A small exact calculator: Delta computes and draws curves with it instead of guessing.
// It reads "2x² + 3sin(x)", "3,5 × 12 %", "√2", "e^-t"… and never runs code.

type Node =
  | { t: "num"; v: number }
  | { t: "var"; name: string }
  | { t: "neg"; a: Node }
  | { t: "fact"; a: Node }
  | { t: "op"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { t: "call"; fn: string; args: Node[] };

const CONSTANTS: Record<string, number> = { pi: Math.PI, "π": Math.PI, e: Math.E, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 };

const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  arcsin: Math.asin, asin: Math.asin, arccos: Math.acos, acos: Math.acos, arctan: Math.atan, atan: Math.atan,
  sh: Math.sinh, sinh: Math.sinh, ch: Math.cosh, cosh: Math.cosh, th: Math.tanh, tanh: Math.tanh,
  argsh: Math.asinh, argch: Math.acosh, argth: Math.atanh,
  exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2,
  sqrt: Math.sqrt, racine: Math.sqrt, cbrt: Math.cbrt,
  abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: Math.min, max: Math.max,
  mod: (a, b) => a - b * Math.floor(a / b),
};

const SUPERSCRIPTS: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-",
};

type Token = { k: "num"; v: number } | { k: "id"; v: string } | { k: "sym"; v: string };

function tokenize(src: string, variable: string | null): Token[] {
  const text = src
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (s) => `^(${[...s].map((c) => SUPERSCRIPTS[c]).join("")})`)
    .replace(/\\(?:left|right|cdot|times)/g, (s) => (s === "\\cdot" || s === "\\times" ? "*" : ""))
    .replace(/\\/g, "")
    .replace(/[×·∙]/g, "*")
    .replace(/[÷:]/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/\*\*/g, "^")
    .replace(/√/g, " sqrt ")
    .replace(/(\d)\s(?=\d{3}(?!\d))/g, "$1") // 12 000
    .replace(/(\d),(\d)/g, "$1.$2"); // decimal comma; arguments are separated by ";"
  const out: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+(?![a-z]))?|\.\d+)|([a-zπ]+\d*)|(.))/giy;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) out.push({ k: "num", v: Number(m[1]) });
    else if (m[2] !== undefined) out.push(...splitName(m[2], variable));
    else if (m[3].trim()) out.push({ k: "sym", v: m[3] });
  }
  return out;
}

/** "xsin" → x · sin, "2pix" → 2 · pi · x. Longest known name first. */
function splitName(word: string, variable: string | null): Token[] {
  const names = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), ...(variable ? [variable] : [])].sort((a, b) => b.length - a.length);
  const out: Token[] = [];
  let rest = word;
  while (rest) {
    const digits = /^\d+/.exec(rest);
    if (digits) {
      out.push({ k: "num", v: Number(digits[0]) });
      rest = rest.slice(digits[0].length);
      continue;
    }
    const name = names.find((n) => rest.startsWith(n)) ?? names.find((n) => rest.toLowerCase().startsWith(n));
    if (!name) throw new Error(`Je ne connais pas « ${rest} ».`);
    out.push({ k: "id", v: name });
    rest = rest.slice(name.length);
  }
  return out;
}

class Parser {
  private i = 0;
  private tokens: Token[];
  private variable: string | null;
  constructor(tokens: Token[], variable: string | null) {
    this.tokens = tokens;
    this.variable = variable;
  }

  parse(): Node {
    const node = this.sum();
    if (this.i < this.tokens.length) throw new Error("L'expression est mal formée.");
    return node;
  }
  private peek(...symbols: string[]) {
    const t = this.tokens[this.i];
    return t?.k === "sym" && symbols.includes(t.v);
  }
  private take(symbol: string) {
    if (!this.peek(symbol)) return false;
    this.i++;
    return true;
  }
  private sum(): Node {
    let a = this.product();
    while (this.peek("+", "-")) {
      const op = (this.tokens[this.i++] as { v: string }).v as "+" | "-";
      a = { t: "op", op, a, b: this.product() };
    }
    return a;
  }
  private product(): Node {
    let a = this.signed();
    for (;;) {
      if (this.peek("*", "/")) {
        const op = (this.tokens[this.i++] as { v: string }).v as "*" | "/";
        a = { t: "op", op, a, b: this.signed() };
      } else if (this.startsValue()) {
        a = { t: "op", op: "*", a, b: this.power() }; // 2x, 3(x+1)
      } else return a;
    }
  }
  private startsValue() {
    const t = this.tokens[this.i];
    return Boolean(t) && (t.k !== "sym" || t.v === "(" || t.v === "|") && !(t.k === "sym" && t.v === "|" && this.bars > 0);
  }
  private bars = 0;
  private signed(): Node {
    if (this.take("-")) return { t: "neg", a: this.signed() };
    if (this.take("+")) return this.signed();
    return this.power();
  }
  private power(): Node {
    const a = this.postfix();
    // Right-associative, and -x² means -(x²).
    if (this.take("^")) return { t: "op", op: "^", a, b: this.signed() };
    return a;
  }
  private postfix(): Node {
    let a = this.value();
    for (;;) {
      if (this.take("!")) a = { t: "fact", a };
      else if (this.take("%")) a = { t: "op", op: "/", a, b: { t: "num", v: 100 } };
      else return a;
    }
  }
  private value(): Node {
    const t = this.tokens[this.i++];
    if (!t) throw new Error("Il manque quelque chose à la fin de l'expression.");
    if (t.k === "num") return { t: "num", v: t.v };
    if (t.k === "id") {
      if (t.v === this.variable) return { t: "var", name: t.v };
      if (t.v in FUNCTIONS) return this.call(t.v);
      return { t: "num", v: CONSTANTS[t.v] };
    }
    if (t.v === "(") {
      const bars = this.bars;
      this.bars = 0;
      const a = this.sum();
      this.bars = bars;
      if (!this.take(")")) throw new Error("Il manque une parenthèse.");
      return a;
    }
    if (t.v === "|") {
      this.bars++;
      const a = this.sum();
      this.bars--;
      if (!this.take("|")) throw new Error("Il manque une barre de valeur absolue.");
      return { t: "call", fn: "abs", args: [a] };
    }
    throw new Error(`Symbole inattendu : ${t.v}`);
  }
  private call(fn: string): Node {
    // sin²(x) is written sin^2(x)
    let exponent: Node | null = null;
    if (this.take("^")) exponent = this.value();
    let args: Node[];
    if (this.take("(")) {
      const bars = this.bars;
      this.bars = 0;
      args = [this.sum()];
      while (this.take(";") || this.take(",")) args.push(this.sum());
      this.bars = bars;
      if (!this.take(")")) throw new Error("Il manque une parenthèse.");
    } else args = [this.power()]; // sin x, √2
    const node: Node = { t: "call", fn, args };
    return exponent ? { t: "op", op: "^", a: node, b: exponent } : node;
  }
}

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) return NaN;
  if (n > 170) return Infinity;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function run(n: Node, x: number): number {
  switch (n.t) {
    case "num":
      return n.v;
    case "var":
      return x;
    case "neg":
      return -run(n.a, x);
    case "fact":
      return factorial(run(n.a, x));
    case "call":
      return FUNCTIONS[n.fn](...n.args.map((a) => run(a, x)));
    case "op": {
      const a = run(n.a, x);
      const b = run(n.b, x);
      if (n.op === "+") return a + b;
      if (n.op === "-") return a - b;
      if (n.op === "*") return a * b;
      if (n.op === "/") return a / b;
      return a ** b;
    }
  }
}

/** Turns "f(x) = x² - 1" into a function. Throws a French message when it cannot. */
export function compile(source: string): (x: number) => number {
  let body = source.trim();
  let variable = "x";
  const named = /^\s*(?:[a-z]\s*\(\s*([a-z])\s*\)|y)\s*=\s*(.+)$/i.exec(body);
  if (named) {
    if (named[1]) variable = named[1];
    body = named[2];
  } else if (!/x/.test(body.replace(/exp|max/g, "")) && /(^|[^a-z])t([^a-z]|$)/.test(body)) variable = "t";
  const tree = new Parser(tokenize(body, variable), variable).parse();
  return (x) => run(tree, x);
}

export function calculate(source: string): number {
  const body = source.replace(/=\s*\??\s*$/, "").trim();
  if (!body) throw new Error("Il n'y a rien à calculer.");
  return run(new Parser(tokenize(body, null), null).parse(), 0);
}

/** Readable in French, without the noise of binary fractions (0.1 + 0.2). */
export function showNumber(v: number): string {
  if (Number.isNaN(v)) return "non défini";
  if (!Number.isFinite(v)) return v > 0 ? "+∞" : "-∞";
  const r = Number(v.toPrecision(12));
  const abs = Math.abs(r);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) {
    const [m, p] = r.toExponential(6).split("e");
    return `${String(Number(m)).replace(".", ",")} × 10^${Number(p)}`;
  }
  return r.toLocaleString("fr-FR", { maximumFractionDigits: 10 });
}

const HIGH = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const raised = (n: string) => [...n].map((c) => (c === "-" ? "⁻" : HIGH[Number(c)])).join("");

/** A formula as one writes it by hand: "x^2 - 3x" becomes "x² − 3x". */
export const pretty = (formula: string) =>
  formula
    .trim()
    .replace(/\*\*/g, "^")
    .replace(/\^(?:\((-?\d+)\)|(\d+)(?![\d.,]))/g, (_, a?: string, b?: string) => raised(a ?? b ?? ""))
    .replace(/\bsqrt\b/g, "√")
    .replace(/\bpi\b/g, "π")
    .replace(/(\d)\.(\d)/g, "$1,$2")
    .replace(/\s*\*\s*/g, " · ")
    .replace(/-/g, "−");
