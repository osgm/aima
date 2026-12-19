#!/usr/bin/env node
/**
 * Spawns aima MCP entry, sends MCP initialize, expects JSON-RPC result on stdout.
 * Usage: node scripts/verify-mcp-stdio.mjs [path-to-index.js]
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry =
  process.argv[2] ?? path.join(root, "packages", "at-mcp", "dist", "index.js");

const child = spawn(process.execPath, [entry], {
  cwd: root,
  stdio: ["pipe", "pipe", "pipe"],
  env: {
    ...process.env,
    AIMA_AUTO_JOIN_NETWORK: "false",
    AIMA_HUB_AUTO_PUBLISH: "false",
  },
});

let stdout = "";
let stderr = "";
child.stdout.on("data", (d) => {
  stdout += d.toString();
});
child.stderr.on("data", (d) => {
  stderr += d.toString();
});

const init = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "verify-mcp-stdio", version: "1.0.0" },
  },
};

child.stdin.write(`${JSON.stringify(init)}\n`);

const deadline = setTimeout(() => {
  child.kill();
  const ok = stdout.includes('"result"') && stdout.includes("serverInfo");
  if (!ok) {
    console.error("MCP verify FAILED");
    console.error("entry:", entry);
    if (stderr) console.error("stderr:", stderr.slice(0, 2000));
    if (stdout) console.error("stdout:", stdout.slice(0, 2000));
    process.exit(1);
  }
  console.log("MCP verify OK:", entry);
  process.exit(0);
}, 8000);

child.on("error", (err) => {
  clearTimeout(deadline);
  console.error("spawn error:", err);
  process.exit(1);
});

child.on("exit", (code) => {
  clearTimeout(deadline);
  if (code !== null && code !== 0 && !stdout.includes('"result"')) {
    console.error("exit", code, stderr.slice(0, 2000));
    process.exit(1);
  }
});