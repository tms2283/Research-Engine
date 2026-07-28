import { describe, expect, it } from "vitest";
import { buildDomainOutline, classifyTopicDomain } from "./hub/autoResearchTemplates";

describe("autoResearchTemplates", () => {
  it("classifies product topics", () => {
    expect(classifyTopicDomain("brown sugar flavored Oreos")).toBe("product_consumer");
  });

  it("classifies policy and science topics", () => {
    expect(classifyTopicDomain("renewable energy policy meta-analysis")).toBe("policy_science");
  });

  it("classifies technology topics", () => {
    expect(classifyTopicDomain("API security vulnerability assessment")).toBe("technology");
  });

  it("uses policy-science branches instead of product packaging labels", () => {
    const nodes = buildDomainOutline("renewable energy policy", "medium");
    const labels = nodes.map((node) => node.label).join(" ");
    expect(labels).toMatch(/stakeholders|policy frameworks|research evidence/i);
    expect(labels).not.toMatch(/packaging|pricing|ingredients/i);
  });

  it("keeps product branches for consumer product topics", () => {
    const nodes = buildDomainOutline("brown sugar oreos", "medium");
    const labels = nodes.map((node) => node.label).join(" ");
    expect(labels).toMatch(/pricing|packaging|ingredients/i);
  });
});
