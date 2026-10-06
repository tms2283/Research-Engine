import { runScholarGoldCorpusBenchmark } from "../src/server/evals/scholarGoldCorpusBenchmark";

const result = runScholarGoldCorpusBenchmark();
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

if (!result.report.passedSystemIds.includes(result.systemId)) {
  process.exitCode = 1;
}
