/**
 * 发布 @aitama/core → @aitama/network → @aitama/mcp 前校验版本一致。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const PUBLISH_PACKAGES = [
  "packages/at-core/package.json",
  "packages/at-network/package.json",
  "packages/at-mcp/package.json",
];

function readPackageJson(relativePath) {
  const full = path.join(root, relativePath);
  let raw = fs.readFileSync(full, "utf8");
  if (raw.charCodeAt(0) === 0xfeff) {
    console.error(`[aima-publish] UTF-8 BOM in ${relativePath}`);
    process.exit(1);
  }
  return JSON.parse(raw);
}

const versions = new Set();
for (const rel of PUBLISH_PACKAGES) {
  const pkg = readPackageJson(rel);
  if (pkg.private) {
    console.error(`[aima-publish] ${rel} must not be private`);
    process.exit(1);
  }
  if (!pkg.publishConfig?.access) {
    console.error(`[aima-publish] ${rel} missing publishConfig.access`);
    process.exit(1);
  }
  if (!pkg.files?.includes("dist")) {
    console.error(`[aima-publish] ${rel} files must include dist`);
    process.exit(1);
  }
  versions.add(pkg.version);
}

if (versions.size !== 1) {
  console.error(
    "[aima-publish] version mismatch across publish packages:",
    [...versions],
  );
  process.exit(1);
}

const network = readPackageJson("packages/at-network/package.json");
const mcp = readPackageJson("packages/at-mcp/package.json");
const v = [...versions][0];
if (network.dependencies["@aitama/core"] !== v) {
  console.error(`[aima-publish] network depends on @aitama/core@${v}`);
  process.exit(1);
}
if (mcp.dependencies["@aitama/core"] !== v || mcp.dependencies["@aitama/network"] !== v) {
  console.error(`[aima-publish] mcp workspace deps must match ${v}`);
  process.exit(1);
}

console.log(`[aima-publish] ok — publish version ${v}`);