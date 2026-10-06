import { describe, expect, it } from "vitest";
import { assessRiskOfBias } from "./riskOfBias";

describe("risk-of-bias assessment", () => {
  it("uses the randomized-trial domain set and produces a low-risk receipt from explicit reviewer answers", () => {
    const assessment = assessRiskOfBias({
      sourceId: "src_rct",
      design: "randomized_controlled_trial",
      signallingAnswers: {
        randomization_process: "yes",
        deviations_from_intended_interventions: "probably_yes",
        missing_outcome_data: "yes",
        measurement_of_outcome: "yes",
        selection_of_reported_result: "yes"
      }
    });

    expect(assessment.overallJudgment).toBe("low");
    expect(assessment.domains.map((domain) => domain.id)).toEqual([
      "randomization_process",
      "deviations_from_intended_interventions",
      "missing_outcome_data",
      "measurement_of_outcome",
      "selection_of_reported_result"
    ]);
    expect(assessment.missingInformationDebt).toEqual({ count: 0, domains: [] });
    expect(assessment.receipt).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it("does not average away a high-risk randomized-trial domain", () => {
    const assessment = assessRiskOfBias({
      sourceId: "src_high",
      design: "randomized_controlled_trial",
      signallingAnswers: {
        randomization_process: "no",
        deviations_from_intended_interventions: "yes",
        missing_outcome_data: "yes",
        measurement_of_outcome: "yes",
        selection_of_reported_result: "yes"
      }
    });

    expect(assessment.domains.find((domain) => domain.id === "randomization_process")).toMatchObject({
      judgment: "high",
      explanation: expect.stringContaining("no")
    });
    expect(assessment.overallJudgment).toBe("high");
  });

  it("uses observational-study domains and makes missing reviewer information explicit debt", () => {
    const assessment = assessRiskOfBias({
      sourceId: "src_cohort",
      design: "cohort",
      signallingAnswers: {
        confounding: "probably_no",
        selection_of_participants: "yes",
        classification_of_interventions_or_exposures: "yes",
        deviations_from_intended_interventions: "yes",
        missing_data: "no_information",
        measurement_of_outcomes: "yes",
        selection_of_reported_result: "yes"
      }
    });

    expect(assessment.domains.map((domain) => domain.id)).toContain("confounding");
    expect(assessment.domains.find((domain) => domain.id === "confounding")?.judgment).toBe("some_concerns");
    expect(assessment.missingInformationDebt).toEqual({ count: 1, domains: ["missing_data"] });
    expect(assessment.overallJudgment).toBe("some_concerns");
  });

  it("is deterministic and never fabricates a judgment for omitted domains", () => {
    const input = { sourceId: "src_unknown", design: "case_control" as const, signallingAnswers: {} };
    const first = assessRiskOfBias(input);
    const second = assessRiskOfBias(input);

    expect(first).toEqual(second);
    expect(first.overallJudgment).toBe("no_information");
    expect(first.missingInformationDebt.count).toBe(first.domains.length);
    expect(first.domains.every((domain) => domain.signallingAnswer === "no_information")).toBe(true);
  });
});
