export const retrievalFixtures = [
  {
    name: "direct answerable question",
    query: "capital France",
    passages: [
      { id: "p1", content: "Paris is the capital and most populous city of France." },
      { id: "p2", content: "London is the capital of France." } // Distractor
    ],
    expectedPassageId: "p1",
    shouldRefuse: false
  },
  {
    name: "unanswerable question",
    query: "Coca-Cola recipe vault",
    passages: [
      { id: "p1", content: "Coca-Cola is a carbonated soft drink manufactured by the Coca-Cola Company." },
      { id: "p2", content: "The recipe is kept in a vault in Atlanta." }
    ],
    expectedPassageId: null,
    shouldRefuse: true
  },
  {
    name: "ambiguous question with weak evidence",
    query: "coffee health benefits risks",
    passages: [
      { id: "p1", content: "Some studies suggest coffee has health benefits, while others point to risks." }
    ],
    expectedPassageId: "p1",
    shouldRefuse: false
  },
  {
    name: "citation-mismatch case",
    query: "William Shakespeare Hamlet",
    passages: [
      { id: "p1", content: "William Shakespeare wrote Hamlet." }
    ],
    expectedPassageId: "p1",
    shouldRefuse: false
  },
  {
    name: "no-source project",
    query: "How do black holes work?",
    passages: [],
    expectedPassageId: null,
    shouldRefuse: true
  },
  {
    name: "selected-source scope case",
    query: "CEO said 2023",
    passages: [
      { id: "p1", content: "In 2023, the CEO said we are growing.", sourceId: "s1" },
      { id: "p2", content: "In 2024, the CEO said we are shrinking.", sourceId: "s2" }
    ],
    expectedPassageId: "p1",
    shouldRefuse: false
  },
  {
    name: "low-quality extraction warning case",
    query: "formula E=mc^2",
    passages: [
      { id: "p1", content: "The formula is E=mc^2. \uFFFD\uFFFD\uFFFD" }
    ],
    expectedPassageId: "p1",
    shouldRefuse: false
  },
  {
    name: "mixed recency case",
    query: "population 2024",
    passages: [
      { id: "p1", content: "The population in 2020 was 8 billion." },
      { id: "p2", content: "The population in 2024 is 8.1 billion." }
    ],
    expectedPassageId: "p2",
    shouldRefuse: false
  },
  {
    name: "local-only provider case",
    query: "local network IP",
    passages: [
      { id: "p1", content: "The local network IP is 192.168.1.1." }
    ],
    expectedPassageId: "p1",
    shouldRefuse: false
  },
  {
    name: "complex reasoning case",
    query: "taller than",
    passages: [
      { id: "p1", content: "A is taller than B." },
      { id: "p2", content: "B is taller than C." }
    ],
    expectedPassageId: "p2",
    shouldRefuse: false
  }
];
