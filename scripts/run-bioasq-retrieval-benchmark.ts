import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluateBioAsqRetrieval } from "../src/server/evals/bioAsqRetrievalBenchmark";

const [datasetPath, runsPath] = process.argv.slice(2);
if (!datasetPath || !runsPath) {
  process.stderr.write("Usage: npm run qa:bioasq -- <official-dataset.json> <captured-runs.json>\n");
  process.exit(2);
}

const dataset = JSON.parse(readFileSync(resolve(datasetPath), "utf8"));
const runsFile = JSON.parse(readFileSync(resolve(runsPath), "utf8"));
const runs = Array.isArray(runsFile) ? runsFile : runsFile.runs;
const report = evaluateBioAsqRetrieval(dataset, runs);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
