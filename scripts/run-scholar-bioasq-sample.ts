import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runScholarBioAsqRetrievalSample, type BioAsqBiomedicalProvider } from "../src/server/evals/bioAsqRetrievalBenchmark";

const args = process.argv.slice(2);
const positional = args.filter((arg) => !arg.startsWith("--"));
const [datasetPath, countText, publicationDateEnd] = positional;
const summaryOnly = args.includes("--summary");
const providerArgument = args.find((arg) => arg.startsWith("--providers="))?.slice("--providers=".length);
const providers = providerArgument?.split(",").map((provider) => provider.trim()).filter(Boolean) as BioAsqBiomedicalProvider[] | undefined;
const candidateLimitArgument = args.find((arg) => arg.startsWith("--candidate-limit="))?.slice("--candidate-limit=".length);
const candidateLimitPerAttempt = candidateLimitArgument === undefined ? undefined : Number(candidateLimitArgument);
const maxQuestions = Number(countText ?? 10);
if (!datasetPath || !Number.isInteger(maxQuestions) || maxQuestions < 1 || maxQuestions > 100) {
  process.stderr.write("Usage: npm run qa:bioasq-scholar -- <official-dataset.json> [question-count:1..100] [publication-date-end:YYYY/MM/DD] [--providers=pubmed,europepmc] [--candidate-limit=10..50] [--summary]\n");
  process.exit(2);
}

const dataset = JSON.parse(readFileSync(resolve(datasetPath), "utf8"));
const result = await runScholarBioAsqRetrievalSample(dataset, { maxQuestions, publicationDateEnd, providers, candidateLimitPerAttempt });
process.stdout.write(`${JSON.stringify(summaryOnly ? {
  datasetDigest: result.datasetDigest,
  searchProtocol: result.searchProtocol,
  report: result.report,
  providerDiagnostics: result.providerDiagnostics
} : result, null, 2)}\n`);
