#!/usr/bin/env node
import { runAimaWorkerLoop } from "./worker-loop.js";

runAimaWorkerLoop().catch((err) => {
  console.error("[at-worker] fatal", err);
  process.exit(1);
});