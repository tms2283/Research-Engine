import { createExternalComparativeCapturePack } from "../src/server/evals/externalComparativeCapture";

process.stdout.write(`${JSON.stringify(createExternalComparativeCapturePack(), null, 2)}\n`);
