import fs from "node:fs";
import path from "node:path";

export interface RuntimeConfig {
  hubUrl?: string;
  hubToken?: string;
  autoJoinNetwork?: boolean;
  hubAutoPublish?: boolean;
  publicHost?: string;
  enableMdns?: boolean;
  /** 业务仓库根（Agent 规则安装、Worker cwd 提示） */
  projectRoot?: string;
  workerPollMs?: number;
  workerRequireExec?: boolean;
  workerExec?: string;
  workerJoinNetwork?: boolean;
  workerDryRun?: boolean;
}

export interface RuntimeConfigPublic {
  hubUrl: string;
  hubTokenSet: boolean;
  autoJoinNetwork: boolean;
  hubAutoPublish: boolean;
  publicHost: string;
  enableMdns: boolean;
}

export interface WorkerConfigPublic {
  pollMs: number;
  requireExec: boolean;
  exec: string;
  joinNetwork: boolean;
  dryRun: boolean;
}

const CONFIG_FILE = "runtime-config.json";

function configPath(dataDir: string): string {
  return path.join(dataDir, CONFIG_FILE);
}

function parseBool(raw: string | undefined): boolean | undefined {
  if (raw == null) return undefined;
  const v = raw.trim().toLowerCase();
  if (v === "1" || v === "true" || v === "yes") return true;
  if (v === "0" || v === "false" || v === "no") return false;
  return undefined;
}

export function loadRuntimeConfig(dataDir: string): RuntimeConfig {
  const file = configPath(dataDir);
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as RuntimeConfig;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveRuntimeConfig(
  dataDir: string,
  patch: RuntimeConfig,
): RuntimeConfig {
  const next: RuntimeConfig = { ...loadRuntimeConfig(dataDir), ...patch };
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(configPath(dataDir), `${JSON.stringify(next, null, 2)}\n`, {
    encoding: "utf8",
  });
  return next;
}

/** 将 `.aima/runtime-config.json` 覆盖到进程环境变量，供现有 AIMA_* 读取路径复用。 */
export function applyRuntimeConfigToEnv(config: RuntimeConfig): void {
  if (config.hubUrl !== undefined) {
    process.env.AIMA_HUB_URL = config.hubUrl;
  }
  if (config.hubToken !== undefined) {
    process.env.AIMA_HUB_TOKEN = config.hubToken;
  }
  if (config.autoJoinNetwork !== undefined) {
    process.env.AIMA_AUTO_JOIN_NETWORK = config.autoJoinNetwork ? "true" : "false";
  }
  if (config.hubAutoPublish !== undefined) {
    process.env.AIMA_HUB_AUTO_PUBLISH = config.hubAutoPublish ? "true" : "false";
  }
  if (config.publicHost !== undefined) {
    process.env.AIMA_PUBLIC_HOST = config.publicHost;
  }
  if (config.enableMdns !== undefined) {
    process.env.AIMA_ENABLE_MDNS = config.enableMdns ? "true" : "false";
  }
  if (config.projectRoot !== undefined) {
    process.env.AIMA_PROJECT_ROOT = config.projectRoot;
  }
  if (config.workerPollMs !== undefined) {
    process.env.AIMA_WORKER_POLL_MS = String(config.workerPollMs);
  }
  if (config.workerRequireExec !== undefined) {
    process.env.AIMA_WORKER_REQUIRE_EXEC = config.workerRequireExec ? "true" : "false";
  }
  if (config.workerExec !== undefined) {
    process.env.AIMA_WORKER_EXEC = config.workerExec;
  }
  if (config.workerJoinNetwork !== undefined) {
    process.env.AIMA_WORKER_JOIN_NETWORK = config.workerJoinNetwork ? "1" : "0";
  }
  if (config.workerDryRun !== undefined) {
    process.env.AIMA_WORKER_DRY_RUN = config.workerDryRun ? "1" : "0";
  }
}

export function readWorkerConfigPublic(
  dataDir: string,
): WorkerConfigPublic {
  const file = loadRuntimeConfig(dataDir);
  const pollMs =
    file.workerPollMs ??
    Number(process.env.AIMA_WORKER_POLL_MS?.trim() || 3000);
  const requireExecRaw = parseBool(process.env.AIMA_WORKER_REQUIRE_EXEC);
  const requireExec =
    file.workerRequireExec ??
    (requireExecRaw !== undefined ? requireExecRaw : true);
  const joinRaw = parseBool(process.env.AIMA_WORKER_JOIN_NETWORK);
  const joinNetwork =
    file.workerJoinNetwork ?? (joinRaw !== undefined ? joinRaw : true);
  const dryRaw = parseBool(process.env.AIMA_WORKER_DRY_RUN);
  const dryRun = file.workerDryRun ?? (dryRaw !== undefined ? dryRaw : false);
  return {
    pollMs: Number.isFinite(pollMs) ? pollMs : 3000,
    requireExec,
    exec: file.workerExec ?? process.env.AIMA_WORKER_EXEC?.trim() ?? "",
    joinNetwork,
    dryRun,
  };
}

export function loadAndApplyRuntimeConfig(dataDir: string): RuntimeConfig {
  const config = loadRuntimeConfig(dataDir);
  applyRuntimeConfigToEnv(config);
  return config;
}

export function readRuntimeConfigPublic(): RuntimeConfigPublic {
  const hubUrl = process.env.AIMA_HUB_URL?.trim() ?? "";
  const autoJoinRaw = parseBool(process.env.AIMA_AUTO_JOIN_NETWORK);
  const autoPublishRaw = parseBool(process.env.AIMA_HUB_AUTO_PUBLISH);
  const mdnsRaw = parseBool(process.env.AIMA_ENABLE_MDNS);
  return {
    hubUrl,
    hubTokenSet: Boolean(process.env.AIMA_HUB_TOKEN?.trim()),
    autoJoinNetwork: autoJoinRaw ?? Boolean(hubUrl),
    hubAutoPublish: autoPublishRaw ?? Boolean(hubUrl),
    publicHost: process.env.AIMA_PUBLIC_HOST?.trim() ?? "",
    enableMdns: mdnsRaw ?? true,
  };
}
