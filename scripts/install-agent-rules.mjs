#!/usr/bin/env node
/**
 * 安装 AT Agent 规则到目标项目的 .cursor/rules
 * Usage: node scripts/install-agent-rules.mjs [projectDir]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const projectDir = path.resolve(process.argv[2] ?? process.cwd());
const srcDir = path.join(root, "config", "agent-rules");
const destDir = path.join(projectDir, ".cursor", "rules");

for (const name of ["aima-member.mdc", "aima-lead.mdc"]) {
  const src = path.join(srcDir, name);
  if (!fs.existsSync(src)) {
    console.error("missing", src);
    process.exit(1);
  }
}

fs.mkdirSync(destDir, { recursive: true });
for (const name of ["aima-member.mdc", "aima-lead.mdc"]) {
  fs.copyFileSync(path.join(srcDir, name), path.join(destDir, name));
  console.log("installed", path.join(destDir, name));
}