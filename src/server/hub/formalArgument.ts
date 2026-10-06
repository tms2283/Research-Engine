import { createHash } from "node:crypto";

/** A deliberately small, executable propositional-language AST. */
export type PropositionalFormula =
  | { type: "atom"; name: string }
  | { type: "not"; operand: PropositionalFormula }
  | { type: "and" | "or" | "implies" | "iff"; left: PropositionalFormula; right: PropositionalFormula };

export interface FormalArgumentInput {
  premises: readonly PropositionalFormula[];
  conclusion: PropositionalFormula;
}

export type TruthTableStatus = "valid" | "invalid" | "refused";
export type SatisfiabilityStatus = "satisfiable" | "inconsistent" | "refused";
export type InferenceRule =
  | "modus_ponens"
  | "modus_tollens"
  | "hypothetical_syllogism"
  | "disjunctive_syllogism"
  | "conjunction"
  | "simplification";
export type FormalFallacy = "affirming_consequent" | "denying_antecedent";

export interface Counterexample {
  valuation: Record<string, boolean>;
  premiseValues: boolean[];
  conclusionValue: boolean;
}

export interface FormalArgumentAnalysis {
  kind: "formal_argument";
  atoms: string[];
  semanticValidity: {
    status: TruthTableStatus;
    checkedValuations: number;
    counterexamples: Counterexample[];
    totalCounterexamples: number;
    counterexamplesTruncated: boolean;
    refusalReason?: string;
  };
  premises: {
    satisfiability: SatisfiabilityStatus;
    witness?: Record<string, boolean>;
    refusalReason?: string;
  };
  ruleRecognition: {
    recognized: InferenceRule[];
    fallacies: FormalFallacy[];
    note: string;
  };
  /** Retained failures; aliases semantic counterexamples so callers cannot drop negative findings by accident. */
  negativeResults: Counterexample[];
  assumptions: string[];
  debt: string[];
  limitations: string[];
  receipt: FormalReceipt;
}

export interface FormalReceipt {
  method: "bounded_propositional_truth_table";
  methodVersion: 1;
  inputDigest: string;
  outputDigest: string;
  digest: string;
}

export interface FormulaComparison {
  atoms: string[];
  equivalence: {
    status: "equivalent" | "not_equivalent" | "refused";
    counterexample?: Record<string, boolean>;
    refusalReason?: string;
  };
  contradiction: {
    status: "contradictory" | "compatible" | "refused";
    witness?: Record<string, boolean>;
    refusalReason?: string;
  };
}

export interface ArgumentMapClaim {
  id: string;
  label?: string;
}

export interface ArgumentMapEdge {
  fromId: string;
  toId: string;
  kind: "support" | "attack";
}

export interface ArgumentMapInput {
  claims: readonly ArgumentMapClaim[];
  edges: readonly ArgumentMapEdge[];
}

export interface ArgumentMapAnalysis {
  kind: "argument_map";
  claims: Array<{ id: string; label?: string }>;
  edges: Array<{ fromId: string; toId: string; kind: "support" | "attack" }>;
  diagnostics: {
    cycles: string[][];
    cyclesTruncated: boolean;
    conflicts: Array<{ claimId: string; supportFromIds: string[]; attackFromIds: string[] }>;
    orphans: string[];
  };
  assumptions: string[];
  debt: string[];
  limitations: string[];
  receipt: {
    method: "argument_map_structure";
    methodVersion: 1;
    inputDigest: string;
    outputDigest: string;
    digest: string;
  };
}

/** Bound input size separately from the smaller exhaustive truth-table bound. */
export const MAX_FORMULA_DEPTH = 24;
export const MAX_FORMULA_ATOMS = 16;
export const MAX_TRUTH_TABLE_ATOMS = 12;
export const MAX_FORMULA_NODES = 2_048;
export const MAX_RETAINED_COUNTEREXAMPLES = 64;
export const MAX_ARGUMENT_MAP_CLAIMS = 512;
export const MAX_ARGUMENT_MAP_EDGES = 4_096;

export type FormalAnalysisInput =
  | { mode: "argument"; argument: FormalArgumentInput }
  | { mode: "argument_map"; map: ArgumentMapInput };

export const atom = (name: string): PropositionalFormula => ({ type: "atom", name });
export const not = (operand: PropositionalFormula): PropositionalFormula => ({ type: "not", operand });
export const and = (left: PropositionalFormula, right: PropositionalFormula): PropositionalFormula => ({ type: "and", left, right });
export const or = (left: PropositionalFormula, right: PropositionalFormula): PropositionalFormula => ({ type: "or", left, right });
export const implies = (left: PropositionalFormula, right: PropositionalFormula): PropositionalFormula => ({ type: "implies", left, right });
export const iff = (left: PropositionalFormula, right: PropositionalFormula): PropositionalFormula => ({ type: "iff", left, right });

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key)) && keys.every((key) => key in value);
}

function assertFormula(formula: unknown, depth = 1, state = { nodes: 0, atoms: new Set<string>() }): asserts formula is PropositionalFormula {
  if (!isRecord(formula)) throw new Error("Formula nodes must be objects.");
  if (depth > MAX_FORMULA_DEPTH) throw new Error(`Formula depth exceeds the maximum of ${MAX_FORMULA_DEPTH}.`);
  state.nodes += 1;
  if (state.nodes > MAX_FORMULA_NODES) throw new Error(`Formula node count exceeds the maximum of ${MAX_FORMULA_NODES}.`);

  if (formula.type === "atom") {
    if (!hasOnlyKeys(formula, ["type", "name"]) || typeof formula.name !== "string" || !/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(formula.name)) {
      throw new Error("Atom nodes require a nonempty identifier (letters followed by letters, digits, '.', '_', ':', or '-').");
    }
    state.atoms.add(formula.name);
    if (state.atoms.size > MAX_FORMULA_ATOMS) throw new Error(`Formula atom count exceeds the maximum of ${MAX_FORMULA_ATOMS}.`);
    return;
  }
  if (formula.type === "not") {
    if (!hasOnlyKeys(formula, ["type", "operand"])) throw new Error("Not nodes require exactly a type and operand.");
    assertFormula(formula.operand, depth + 1, state);
    return;
  }
  if (formula.type === "and" || formula.type === "or" || formula.type === "implies" || formula.type === "iff") {
    if (!hasOnlyKeys(formula, ["type", "left", "right"])) throw new Error(`${formula.type} nodes require exactly a type, left, and right.`);
    assertFormula(formula.left, depth + 1, state);
    assertFormula(formula.right, depth + 1, state);
    return;
  }
  throw new Error("Formula node type must be atom, not, and, or, implies, or iff.");
}

function collectAtoms(formula: PropositionalFormula, found = new Set<string>()): Set<string> {
  if (formula.type === "atom") found.add(formula.name);
  else if (formula.type === "not") collectAtoms(formula.operand, found);
  else {
    collectAtoms(formula.left, found);
    collectAtoms(formula.right, found);
  }
  return found;
}

function validateArgument(input: FormalArgumentInput): string[] {
  if (!isRecord(input) || !Array.isArray(input.premises) || !("conclusion" in input)) {
    throw new Error("Formal argument requires a premises array and conclusion formula.");
  }
  if (input.premises.length === 0) throw new Error("Formal argument requires at least one premise.");
  const state = { nodes: 0, atoms: new Set<string>() };
  for (const premise of input.premises) assertFormula(premise, 1, state);
  assertFormula(input.conclusion, 1, state);
  return [...state.atoms].sort();
}

function evaluate(formula: PropositionalFormula, valuation: Record<string, boolean>): boolean {
  switch (formula.type) {
    case "atom": return valuation[formula.name] === true;
    case "not": return !evaluate(formula.operand, valuation);
    case "and": return evaluate(formula.left, valuation) && evaluate(formula.right, valuation);
    case "or": return evaluate(formula.left, valuation) || evaluate(formula.right, valuation);
    case "implies": return !evaluate(formula.left, valuation) || evaluate(formula.right, valuation);
    case "iff": return evaluate(formula.left, valuation) === evaluate(formula.right, valuation);
  }
}

/** Evaluates only a validated formula; this does not parse or infer a formula from prose. */
export function evaluatePropositionalFormula(formula: PropositionalFormula, valuation: Record<string, boolean>): boolean {
  assertFormula(formula);
  const atoms = collectAtoms(formula);
  for (const name of atoms) if (typeof valuation[name] !== "boolean") throw new Error(`Valuation is missing a boolean value for atom ${name}.`);
  return evaluate(formula, valuation);
}

function enumerateValuations(atoms: readonly string[]): Record<string, boolean>[] {
  const values: Record<string, boolean>[] = [];
  const total = 2 ** atoms.length;
  for (let bits = 0; bits < total; bits += 1) {
    const valuation: Record<string, boolean> = {};
    for (let index = 0; index < atoms.length; index += 1) valuation[atoms[index]] = Boolean(bits & (1 << index));
    values.push(valuation);
  }
  return values;
}

function equalFormula(left: PropositionalFormula, right: PropositionalFormula): boolean {
  if (left.type !== right.type) return false;
  if (left.type === "atom" && right.type === "atom") return left.name === right.name;
  if (left.type === "not" && right.type === "not") return equalFormula(left.operand, right.operand);
  if (left.type !== "atom" && left.type !== "not" && right.type !== "atom" && right.type !== "not") {
    return equalFormula(left.left, right.left) && equalFormula(left.right, right.right);
  }
  return false;
}

function exactRules(premises: readonly PropositionalFormula[], conclusion: PropositionalFormula) {
  const recognized = new Set<InferenceRule>();
  const fallacies = new Set<FormalFallacy>();
  if (premises.length === 1 && premises[0].type === "and") {
    if (equalFormula(conclusion, premises[0].left) || equalFormula(conclusion, premises[0].right)) recognized.add("simplification");
  }
  if (premises.length !== 2) return { recognized: [...recognized], fallacies: [...fallacies] };
  const [first, second] = premises;
  const pairs: Array<[PropositionalFormula, PropositionalFormula]> = [[first, second], [second, first]];
  for (const [a, b] of pairs) {
    if (a.type === "implies" && equalFormula(b, a.left) && equalFormula(conclusion, a.right)) recognized.add("modus_ponens");
    if (a.type === "implies" && b.type === "not" && equalFormula(b.operand, a.right)
      && conclusion.type === "not" && equalFormula(conclusion.operand, a.left)) recognized.add("modus_tollens");
    if (a.type === "implies" && b.type === "implies" && equalFormula(a.right, b.left)
      && conclusion.type === "implies" && equalFormula(conclusion.left, a.left) && equalFormula(conclusion.right, b.right)) recognized.add("hypothetical_syllogism");
    if (a.type === "or" && b.type === "not") {
      if (equalFormula(b.operand, a.left) && equalFormula(conclusion, a.right)) recognized.add("disjunctive_syllogism");
      if (equalFormula(b.operand, a.right) && equalFormula(conclusion, a.left)) recognized.add("disjunctive_syllogism");
    }
    if (a.type === "implies" && equalFormula(b, a.right) && equalFormula(conclusion, a.left)) fallacies.add("affirming_consequent");
    if (a.type === "implies" && b.type === "not" && equalFormula(b.operand, a.left)
      && conclusion.type === "not" && equalFormula(conclusion.operand, a.right)) fallacies.add("denying_antecedent");
  }
  if (conclusion.type === "and" && ((equalFormula(first, conclusion.left) && equalFormula(second, conclusion.right))
    || (equalFormula(first, conclusion.right) && equalFormula(second, conclusion.left)))) recognized.add("conjunction");
  return { recognized: [...recognized].sort(), fallacies: [...fallacies].sort() };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function digest(value: unknown): string {
  return `sha256:${createHash("sha256").update(stableJson(value)).digest("hex")}`;
}

/**
 * Exhaustively tests a declared propositional argument. It deliberately refuses
 * rather than sampling when the combined atom set exceeds the safe table cap.
 */
export function analyzeFormalArgument(input: FormalArgumentInput): FormalArgumentAnalysis {
  const atoms = validateArgument(input);
  const inputDigest = digest(input);
  const debt: string[] = [];
  let semanticValidity: FormalArgumentAnalysis["semanticValidity"];
  let premises: FormalArgumentAnalysis["premises"];
  if (atoms.length > MAX_TRUTH_TABLE_ATOMS) {
    const refusalReason = `Truth-table analysis refused: ${atoms.length} atoms exceeds the safe cap of ${MAX_TRUTH_TABLE_ATOMS}.`;
    debt.push("truth_table_atom_cap_exceeded");
    semanticValidity = { status: "refused", checkedValuations: 0, counterexamples: [], totalCounterexamples: 0, counterexamplesTruncated: false, refusalReason };
    premises = { satisfiability: "refused", refusalReason };
  } else {
    const counterexamples: Counterexample[] = [];
    let totalCounterexamples = 0;
    let witness: Record<string, boolean> | undefined;
    const valuations = enumerateValuations(atoms);
    for (const valuation of valuations) {
      const premiseValues = input.premises.map((premise) => evaluate(premise, valuation));
      const allPremisesTrue = premiseValues.every(Boolean);
      const conclusionValue = evaluate(input.conclusion, valuation);
      if (allPremisesTrue && !witness) witness = { ...valuation };
      if (allPremisesTrue && !conclusionValue) {
        totalCounterexamples += 1;
        if (counterexamples.length < MAX_RETAINED_COUNTEREXAMPLES) counterexamples.push({ valuation: { ...valuation }, premiseValues, conclusionValue });
      }
    }
    semanticValidity = {
      status: totalCounterexamples === 0 ? "valid" : "invalid",
      checkedValuations: valuations.length,
      counterexamples,
      totalCounterexamples,
      counterexamplesTruncated: totalCounterexamples > counterexamples.length
    };
    premises = witness
      ? { satisfiability: "satisfiable", witness }
      : { satisfiability: "inconsistent" };
    if (semanticValidity.counterexamplesTruncated) debt.push("counterexamples_retained_at_bounded_limit");
  }
  const recognition = exactRules(input.premises, input.conclusion);
  const outputWithoutReceipt = {
    kind: "formal_argument" as const,
    atoms,
    semanticValidity,
    premises,
    ruleRecognition: {
      ...recognition,
      note: "Rules and fallacies are recognized only by exact AST structure; no prose similarity or semantic equivalence is used."
    },
    negativeResults: semanticValidity.counterexamples,
    assumptions: [
      "Each supplied atom is an atomic proposition with a bivalent truth value.",
      "Premises and conclusion are caller-supplied formal ASTs; this module does not translate natural-language claims into logic."
    ],
    debt,
    limitations: [
      `Exhaustive semantics are intentionally limited to ${MAX_TRUTH_TABLE_ATOMS} atoms; larger inputs are refused rather than approximated.`,
      "Propositional validity does not establish that a premise is true, a claim is well-defined, or a real-world argument is sound.",
      "No LLM, natural-language similarity, or probabilistic inference participates in this result."
    ]
  };
  const outputDigest = digest(outputWithoutReceipt);
  const receiptBase = { method: "bounded_propositional_truth_table" as const, methodVersion: 1 as const, inputDigest, outputDigest };
  return { ...outputWithoutReceipt, receipt: { ...receiptBase, digest: digest(receiptBase) } };
}

/** Checks equivalence and joint satisfiability using the same bounded exhaustive semantics. */
export function comparePropositionalFormulas(left: PropositionalFormula, right: PropositionalFormula): FormulaComparison {
  const state = { nodes: 0, atoms: new Set<string>() };
  assertFormula(left, 1, state);
  assertFormula(right, 1, state);
  const atoms = [...state.atoms].sort();
  if (atoms.length > MAX_TRUTH_TABLE_ATOMS) {
    const refusalReason = `Truth-table comparison refused: ${atoms.length} atoms exceeds the safe cap of ${MAX_TRUTH_TABLE_ATOMS}.`;
    return {
      atoms,
      equivalence: { status: "refused", refusalReason },
      contradiction: { status: "refused", refusalReason }
    };
  }
  let equivalenceCounterexample: Record<string, boolean> | undefined;
  let compatibleWitness: Record<string, boolean> | undefined;
  for (const valuation of enumerateValuations(atoms)) {
    const leftValue = evaluate(left, valuation);
    const rightValue = evaluate(right, valuation);
    if (leftValue !== rightValue && !equivalenceCounterexample) equivalenceCounterexample = { ...valuation };
    if (leftValue && rightValue && !compatibleWitness) compatibleWitness = { ...valuation };
  }
  return {
    atoms,
    equivalence: equivalenceCounterexample
      ? { status: "not_equivalent", counterexample: equivalenceCounterexample }
      : { status: "equivalent" },
    contradiction: compatibleWitness
      ? { status: "compatible", witness: compatibleWitness }
      : { status: "contradictory" }
  };
}

function validateArgumentMap(input: ArgumentMapInput): void {
  if (!isRecord(input) || !Array.isArray(input.claims) || !Array.isArray(input.edges)) throw new Error("Argument map requires claims and edges arrays.");
  if (input.claims.length === 0) throw new Error("Argument map requires at least one claim.");
  if (input.claims.length > MAX_ARGUMENT_MAP_CLAIMS) throw new Error(`Argument map claim count exceeds the maximum of ${MAX_ARGUMENT_MAP_CLAIMS}.`);
  if (input.edges.length > MAX_ARGUMENT_MAP_EDGES) throw new Error(`Argument map edge count exceeds the maximum of ${MAX_ARGUMENT_MAP_EDGES}.`);
  const claimIds = new Set<string>();
  for (const claim of input.claims) {
    if (!isRecord(claim) || !hasOnlyKeys(claim, claim.label === undefined ? ["id"] : ["id", "label"])
      || typeof claim.id !== "string" || !/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(claim.id)
      || (claim.label !== undefined && (typeof claim.label !== "string" || !claim.label.trim()))) {
      throw new Error("Each argument-map claim requires a unique identifier and an optional nonblank label.");
    }
    if (claimIds.has(claim.id)) throw new Error(`Duplicate argument-map claim id: ${claim.id}`);
    claimIds.add(claim.id);
  }
  const edges = new Set<string>();
  for (const edge of input.edges) {
    if (!isRecord(edge) || !hasOnlyKeys(edge, ["fromId", "toId", "kind"])
      || typeof edge.fromId !== "string" || typeof edge.toId !== "string" || (edge.kind !== "support" && edge.kind !== "attack")) {
      throw new Error("Each argument-map edge requires fromId, toId, and support or attack kind.");
    }
    if (!claimIds.has(edge.fromId) || !claimIds.has(edge.toId)) throw new Error("Argument-map edges must reference known claim ids.");
    const key = `${edge.fromId}\u0000${edge.toId}\u0000${edge.kind}`;
    if (edges.has(key)) throw new Error("Duplicate argument-map edge.");
    edges.add(key);
  }
}

function mapCycles(claimIds: readonly string[], edges: readonly ArgumentMapEdge[]): { cycles: string[][]; truncated: boolean } {
  const outgoing = new Map(claimIds.map((id) => [id, [] as string[]]));
  for (const edge of edges) outgoing.get(edge.fromId)!.push(edge.toId);
  for (const targets of outgoing.values()) targets.sort();
  // Tarjan's SCC algorithm is linear in the bounded graph size. Each reported
  // group contains a directed cycle; reporting SCCs avoids exponential simple-cycle enumeration.
  const indexByNode = new Map<string, number>();
  const lowlinkByNode = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cycles: string[][] = [];
  let nextIndex = 0;
  const visit = (node: string) => {
    indexByNode.set(node, nextIndex);
    lowlinkByNode.set(node, nextIndex);
    nextIndex += 1;
    stack.push(node);
    onStack.add(node);
    for (const target of outgoing.get(node) ?? []) {
      if (!indexByNode.has(target)) {
        visit(target);
        lowlinkByNode.set(node, Math.min(lowlinkByNode.get(node)!, lowlinkByNode.get(target)!));
      } else if (onStack.has(target)) {
        lowlinkByNode.set(node, Math.min(lowlinkByNode.get(node)!, indexByNode.get(target)!));
      }
    }
    if (lowlinkByNode.get(node) !== indexByNode.get(node)) return;
    const component: string[] = [];
    while (stack.length > 0) {
      const member = stack.pop()!;
      onStack.delete(member);
      component.push(member);
      if (member === node) break;
    }
    component.sort();
    if (component.length > 1 || (outgoing.get(node) ?? []).includes(node)) cycles.push(component);
  };
  for (const claimId of [...claimIds].sort()) if (!indexByNode.has(claimId)) visit(claimId);
  return { cycles: cycles.sort((left, right) => left.join("\u0000").localeCompare(right.join("\u0000"))), truncated: false };
}

/** Maps declared support/attack structure only. It never treats an edge or label as evidence that a claim is true. */
export function analyzeArgumentMap(input: ArgumentMapInput): ArgumentMapAnalysis {
  validateArgumentMap(input);
  const claims = [...input.claims].map((claim) => claim.label === undefined ? { id: claim.id } : { id: claim.id, label: claim.label }).sort((a, b) => a.id.localeCompare(b.id));
  const edges = [...input.edges].map((edge) => ({ ...edge })).sort((a, b) => `${a.fromId}\u0000${a.toId}\u0000${a.kind}`.localeCompare(`${b.fromId}\u0000${b.toId}\u0000${b.kind}`));
  const inputDigest = digest({ claims, edges });
  const support = new Map<string, string[]>();
  const attack = new Map<string, string[]>();
  const connected = new Set<string>();
  for (const edge of edges) {
    const target = edge.kind === "support" ? support : attack;
    target.set(edge.toId, [...(target.get(edge.toId) ?? []), edge.fromId]);
    connected.add(edge.fromId);
    connected.add(edge.toId);
  }
  const cycleAnalysis = mapCycles(claims.map((claim) => claim.id), edges);
  const diagnostics = {
    cycles: cycleAnalysis.cycles,
    cyclesTruncated: cycleAnalysis.truncated,
    conflicts: claims.flatMap((claim) => {
      const supportFromIds = [...(support.get(claim.id) ?? [])].sort();
      const attackFromIds = [...(attack.get(claim.id) ?? [])].sort();
      return supportFromIds.length > 0 && attackFromIds.length > 0 ? [{ claimId: claim.id, supportFromIds, attackFromIds }] : [];
    }),
    orphans: claims.filter((claim) => !connected.has(claim.id)).map((claim) => claim.id)
  };
  const outputWithoutReceipt = {
    kind: "argument_map" as const,
    claims,
    edges,
    diagnostics,
    assumptions: ["Support and attack edges are caller-declared argumentative relations."],
    debt: cycleAnalysis.truncated ? ["argument_map_cycles_retained_at_bounded_limit"] : [],
    limitations: [
      "This structural analysis does not infer the truth, evidential quality, validity, or importance of any claim.",
      "Claim labels are identifiers/descriptions only; no natural-language or LLM inference is performed.",
      "Cycle diagnostics report strongly connected claim groups rather than enumerating every possible walk through a cycle."
    ]
  };
  const outputDigest = digest(outputWithoutReceipt);
  const receiptBase = { method: "argument_map_structure" as const, methodVersion: 1 as const, inputDigest, outputDigest };
  return { ...outputWithoutReceipt, receipt: { ...receiptBase, digest: digest(receiptBase) } };
}

/** A mode-dispatching entry point for callers that store both formal-analysis modes together. */
export function analyzeFormal(input: FormalAnalysisInput): FormalArgumentAnalysis | ArgumentMapAnalysis {
  if (!isRecord(input) || (input.mode !== "argument" && input.mode !== "argument_map")) {
    throw new Error("Formal analysis mode must be argument or argument_map.");
  }
  if (input.mode === "argument") return analyzeFormalArgument(input.argument);
  return analyzeArgumentMap(input.map);
}
