import { createAimaCore } from "@aitama/core";
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), ".aima-setup-check");
fs.rmSync(dir, { recursive: true, force: true });
const ctx = createAimaCore({ dataDir: dir });
ctx.missions.getOrCreateNodeProfile();
const remaining = ctx.policy.getEffectiveTokenRemaining();
if (remaining <= 0) {
  throw new Error("token budget invalid after setup");
}
fs.rmSync(dir, { recursive: true, force: true });
console.log("aima setup ok (SQLite + @aitama/core)");