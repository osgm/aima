#!/usr/bin/env node
/** Install @aitama/mcp from local npm pack tarball; assert SDK pin + stdio handshake. */
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const mcpDir = path.join(root, "packages", "at-mcp");
const tgzName = execSync("npm pack --silent", { cwd: mcpDir, encoding: "utf8" }).trim();
const tgzPath = path.join(mcpDir, tgzName);

const tmp = path.join(os.tmpdir(), "aitama-mcp-pack-verify");
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

execSync(`npm install "${tgzPath}" --omit=dev --no-audit --no-fund`, {
  cwd: tmp,
  stdio: "inherit",
});

const requireFromTmp = createRequire(path.join(tmp, "package.json"));
const mcpPkg = requireFromTmp.resolve("@aitama/mcp/package.json");
const mcpRoot = path.dirname(mcpPkg);
const entry = path.join(mcpRoot, "bin", "run.mjs");
if (!fs.existsSync(entry)) {
  console.error("Missing MCP entry:", entry);
  process.exit(1);
}
const sdkCandidates = [
  path.join(mcpRoot, "node_modules", "@modelcontextprotocol", "sdk", "package.json"),
  path.join(tmp, "node_modules", "@modelcontextprotocol", "sdk", "package.json"),
];
const sdkJsonPath = sdkCandidates.find((p) => fs.existsSync(p));
if (!sdkJsonPath) {
  console.error("Missing @modelcontextprotocol/sdk in pack install");
  process.exit(1);
}
const sdkVer = JSON.parse(fs.readFileSync(sdkJsonPath, "utf8")).version;
if (sdkVer !== "1.12.0") {
  console.error("Expected @modelcontextprotocol/sdk@1.12.0, got", sdkVer);
  process.exit(1);
}
const verify = path.join(root, "scripts", "verify-mcp-stdio.mjs");
const child = spawn(process.execPath, [verify, entry], { stdio: "inherit" });
child.on("exit", (code) => {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.unlinkSync(tgzPath);
  process.exit(code ?? 1);
});