#!/usr/bin/env node
/** Windows: verify MCP start patterns for Hosts that spawn without shell (e.g. some IDEs). */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const localEntry = path.join(root, "packages", "at-mcp", "bin", "run.mjs");

const env = {
  ...process.env,
  AIMA_AUTO_JOIN_NETWORK: "false",
  AIMA_HUB_AUTO_PUBLISH: "false",
};

function runCase(label, spawnFn) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnFn();
    } catch (err) {
      resolve({ label, ok: false, error: String(err) });
      return;
    }
    let stdout = "";
    let stderr = "";
    let spawnError = null;
    child.on("error", (err) => {
      spawnError = err;
    });
    child.stdout?.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d) => {
      stderr += d.toString();
    });
    const init = {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "verify-spawn", version: "1" },
      },
    };
    child.stdin?.write(`${JSON.stringify(init)}\n`);
    setTimeout(() => {
      child.kill();
      if (spawnError) {
        resolve({ label, ok: false, error: spawnError.message });
        return;
      }
      const ok = stdout.includes('"result"');
      resolve({
        label,
        ok,
        error: ok ? undefined : "no initialize result",
        stderr: stderr.slice(0, 300),
        stdout: stdout.slice(0, 200),
      });
    }, 45000);
  });
}

const results = await Promise.all([
  runCase("node+localEntry", () =>
    spawn(process.execPath, [localEntry], {
      cwd: root,
      stdio: ["pipe", "pipe", "pipe"],
      env,
    }),
  ),
  runCase("npx(no shell)", () =>
    spawn("npx", ["-y", "@aitama/mcp@0.0.5"], {
      stdio: ["pipe", "pipe", "pipe"],
      env,
    }),
  ),
  runCase("cmd+/c npx", () =>
    spawn("cmd.exe", ["/d", "/s", "/c", "npx -y @aitama/mcp@0.0.5"], {
      stdio: ["pipe", "pipe", "pipe"],
      env,
    }),
  ),
]);

for (const r of results) {
  console.log(r.ok ? "OK" : "FAIL", r.label, r.error ?? "");
  if (!r.ok && r.stderr) console.log("  stderr:", r.stderr);
}

const mustPass = ["node+localEntry", "cmd+/c npx"];
if (!results.filter((r) => mustPass.includes(r.label)).every((r) => r.ok)) {
  process.exit(1);
}