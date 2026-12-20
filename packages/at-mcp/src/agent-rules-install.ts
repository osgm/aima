import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RULE_FILES = ["aima-member.mdc", "aima-lead.mdc"] as const;

export function resolveAimaRepoRoot(startDir: string): string | null {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 12; i++) {
    const rules = path.join(dir, "config", "agent-rules", "aima-member.mdc");
    if (fs.existsSync(rules)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const pkgDir = path.dirname(fileURLToPath(import.meta.url));
  const fromPkg = path.join(pkgDir, "..", "..", "..", "config", "agent-rules");
  if (fs.existsSync(path.join(fromPkg, "aima-member.mdc"))) {
    return path.join(pkgDir, "..", "..", "..");
  }
  return null;
}

export function installCursorAgentRules(options: {
  projectDir: string;
  repoRoot?: string | null;
}): { installed: string[]; destDir: string; sourceDir: string } {
  const repo =
    options.repoRoot ?? resolveAimaRepoRoot(options.projectDir) ?? null;
  if (!repo) {
    throw new Error(
      "Cannot find config/agent-rules (set AIMA_REPO_ROOT or run from aima checkout)",
    );
  }
  const sourceDir = path.join(repo, "config", "agent-rules");
  const destDir = path.join(path.resolve(options.projectDir), ".cursor", "rules");
  fs.mkdirSync(destDir, { recursive: true });
  const installed: string[] = [];
  for (const name of RULE_FILES) {
    const src = path.join(sourceDir, name);
    const dest = path.join(destDir, name);
    fs.copyFileSync(src, dest);
    installed.push(dest);
  }
  return { installed, destDir, sourceDir };
}

export function agentRulesSourceHint(repoRoot: string | null): {
  member: string;
  lead: string;
} {
  const base = repoRoot
    ? path.join(repoRoot, "config", "agent-rules")
    : "config/agent-rules";
  return {
    member: path.join(base, "aima-member.mdc"),
    lead: path.join(base, "aima-lead.mdc"),
  };
}