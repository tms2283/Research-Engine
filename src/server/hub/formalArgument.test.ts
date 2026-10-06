import { describe, expect, it } from "vitest";
import {
  analyzeArgumentMap,
  analyzeFormalArgument,
  and,
  atom,
  comparePropositionalFormulas,
  implies,
  not,
  or
} from "./formalArgument";

describe("bounded formal argument analysis", () => {
  it("proves modus ponens with exhaustive truth-table semantics and a deterministic receipt", () => {
    const argument = { premises: [implies(atom("P"), atom("Q")), atom("P")], conclusion: atom("Q") };
    const first = analyzeFormalArgument(argument);
    const second = analyzeFormalArgument({ premises: [...argument.premises], conclusion: argument.conclusion });

    expect(first.semanticValidity).toMatchObject({ status: "valid", checkedValuations: 4, counterexamples: [] });
    expect(first.premises.satisfiability).toBe("satisfiable");
    expect(first.ruleRecognition.recognized).toEqual(["modus_ponens"]);
    expect(first.receipt.digest).toBe(second.receipt.digest);
    expect(first.receipt.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(first.limitations.join(" ")).toMatch(/LLM|natural-language/i);
  });

  it("retains a concrete counterexample for invalid arguments and exact fallacy structure", () => {
    const result = analyzeFormalArgument({
      premises: [implies(atom("P"), atom("Q")), atom("Q")],
      conclusion: atom("P")
    });

    expect(result.semanticValidity.status).toBe("invalid");
    expect(result.semanticValidity.counterexamples).toContainEqual({
      valuation: { P: false, Q: true }, premiseValues: [true, true], conclusionValue: false
    });
    expect(result.negativeResults).toEqual(result.semanticValidity.counterexamples);
    expect(result.ruleRecognition.fallacies).toEqual(["affirming_consequent"]);
  });

  it("does not label a merely similar formula sequence as a named rule", () => {
    const result = analyzeFormalArgument({
      premises: [implies(atom("P"), atom("Q")), atom("P")],
      conclusion: atom("R")
    });
    expect(result.ruleRecognition.recognized).toEqual([]);
    expect(result.semanticValidity.status).toBe("invalid");
  });

  it("recognizes the requested exact rules and fallacies", () => {
    expect(analyzeFormalArgument({ premises: [implies(atom("P"), atom("Q")), not(atom("Q"))], conclusion: not(atom("P")) }).ruleRecognition.recognized).toEqual(["modus_tollens"]);
    expect(analyzeFormalArgument({ premises: [implies(atom("P"), atom("Q")), implies(atom("Q"), atom("R"))], conclusion: implies(atom("P"), atom("R")) }).ruleRecognition.recognized).toEqual(["hypothetical_syllogism"]);
    expect(analyzeFormalArgument({ premises: [or(atom("P"), atom("Q")), not(atom("P"))], conclusion: atom("Q") }).ruleRecognition.recognized).toEqual(["disjunctive_syllogism"]);
    expect(analyzeFormalArgument({ premises: [atom("P"), atom("Q")], conclusion: and(atom("P"), atom("Q")) }).ruleRecognition.recognized).toEqual(["conjunction"]);
    expect(analyzeFormalArgument({ premises: [and(atom("P"), atom("Q"))], conclusion: atom("P") }).ruleRecognition.recognized).toEqual(["simplification"]);
    expect(analyzeFormalArgument({ premises: [implies(atom("P"), atom("Q")), not(atom("P"))], conclusion: not(atom("Q")) }).ruleRecognition.fallacies).toEqual(["denying_antecedent"]);
  });

  it("reports inconsistent premises without pretending that they make an argument sound", () => {
    const result = analyzeFormalArgument({ premises: [atom("P"), not(atom("P"))], conclusion: atom("Q") });
    expect(result.semanticValidity.status).toBe("valid");
    expect(result.premises.satisfiability).toBe("inconsistent");
  });

  it("refuses, rather than samples, a truth table over the safe cap", () => {
    const atoms = Array.from({ length: 13 }, (_, index) => atom(`P${index}`));
    const result = analyzeFormalArgument({ premises: atoms, conclusion: atoms[0] });
    expect(result.semanticValidity.status).toBe("refused");
    expect(result.debt).toContain("truth_table_atom_cap_exceeded");
    expect(result.semanticValidity.refusalReason).toMatch(/safe cap/i);
  });

  it("checks formula equivalence and contradiction with a valuation witness", () => {
    expect(comparePropositionalFormulas(implies(atom("P"), atom("Q")), or(not(atom("P")), atom("Q"))).equivalence.status).toBe("equivalent");
    const comparison = comparePropositionalFormulas(atom("P"), not(atom("P")));
    expect(comparison.contradiction.status).toBe("contradictory");
    expect(comparison.equivalence.status).toBe("not_equivalent");
  });

  it("validates bounded formula ASTs strictly", () => {
    expect(() => analyzeFormalArgument({
      premises: [{ type: "atom", name: "P", prose: "ignored" } as unknown as ReturnType<typeof atom>], conclusion: atom("P")
    })).toThrow(/Atom nodes require/i);
    expect(() => analyzeFormalArgument({ premises: [atom("not valid")], conclusion: atom("P") })).toThrow(/identifier/i);
  });
});

describe("argument-map analysis", () => {
  it("reports cycles, support/attack conflicts, and orphans without claim truth inference", () => {
    const input = {
      claims: [{ id: "A", label: "Claim A" }, { id: "B" }, { id: "C" }, { id: "D" }],
      edges: [
        { fromId: "A", toId: "B", kind: "support" as const },
        { fromId: "C", toId: "B", kind: "attack" as const },
        { fromId: "B", toId: "C", kind: "support" as const },
        { fromId: "C", toId: "A", kind: "attack" as const }
      ]
    };
    const result = analyzeArgumentMap(input);
    expect(result.diagnostics.conflicts).toEqual([{ claimId: "B", supportFromIds: ["A"], attackFromIds: ["C"] }]);
    expect(result.diagnostics.cycles).toContainEqual(["A", "B", "C"]);
    expect(result.diagnostics.cyclesTruncated).toBe(false);
    expect(result.diagnostics.orphans).toEqual(["D"]);
    expect(result.limitations.join(" ")).toMatch(/does not infer the truth/i);
    expect(result.receipt.digest).toMatch(/^sha256:/);
  });

  it("rejects unknown and duplicate map structure instead of inventing claims", () => {
    expect(() => analyzeArgumentMap({ claims: [{ id: "A" }], edges: [{ fromId: "A", toId: "missing", kind: "support" }] })).toThrow(/known claim ids/i);
    expect(() => analyzeArgumentMap({ claims: [{ id: "A" }], edges: [
      { fromId: "A", toId: "A", kind: "support" }, { fromId: "A", toId: "A", kind: "support" }
    ] })).toThrow(/Duplicate argument-map edge/i);
  });
});
