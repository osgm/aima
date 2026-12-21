/**
 * 发布 @aitama/core → @aitama/network → @aitama/mcp 前校验 workspace 依赖与 publish 元数据。
 * 各包 semver 可独立；须保证 network→core、mcp→core/network 的依赖版本与对应包 version 一致。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const PUBLISH_PACKAGES = [
  "packages/at-core/package.json",
  "packages/at-network/package.json",
  "packages/at-seed/package.json",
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

function assertPublishable(rel, pkg) {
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
}

const core = readPackageJson("packages/at-core/package.json");
const network = readPackageJson("packages/at-network/package.json");
const seed = readPackageJson("packages/at-seed/package.json");
const mcp = readPackageJson("packages/at-mcp/package.json");

for (const rel of PUBLISH_PACKAGES) {
  assertPublishable(rel, readPackageJson(rel));
}

if (network.dependencies["@aitama/core"] !== core.version) {
  console.error(
    `[aima-publish] network expects @aitama/core@${network.dependencies["@aitama/core"]}, core is ${core.version}`,
  );
  process.exit(1);
}
if (mcp.dependencies["@aitama/core"] !== core.version) {
  console.error(
    `[aima-publish] mcp expects @aitama/core@${mcp.dependencies["@aitama/core"]}, core is ${core.version}`,
  );
  process.exit(1);
}
if (seed.dependencies["@aitama/network"] !== network.version) {
  console.error(
    `[aima-publish] seed expects @aitama/network@${seed.dependencies["@aitama/network"]}, network is ${network.version}`,
  );
  process.exit(1);
}
if (mcp.dependencies["@aitama/network"] !== network.version) {
  console.error(
    `[aima-publish] mcp expects @aitama/network@${mcp.dependencies["@aitama/network"]}, network is ${network.version}`,
  );
  process.exit(1);
}
if (mcp.dependencies["@aitama/seed"] !== seed.version) {
  console.error(
    `[aima-publish] mcp expects @aitama/seed@${mcp.dependencies["@aitama/seed"]}, seed is ${seed.version}`,
  );
  process.exit(1);
}

console.log(
  `[aima-publish] ok — core@${core.version} network@${network.version} seed@${seed.version} mcp@${mcp.version}`,
);