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
  /** Hub 编组 UUID（WSS / Mission teamId） */
  hubTeamId?: string;
  hubWssSync?: boolean;
  /** Hub 发布后向已连接 peer 单播 mission_summary */
  missionFanout?: boolean;
  enableGossip?: boolean;
}

export interface RuntimeConfigPublic {
  hubUrl: string;
  hubTokenSet: boolean;
  autoJoinNetwork: boolean;
  hubAutoPublish: boolean;
  publicHost: string;
  enableMdns: boolean;
  hubTeamId: string;
  hubWssSync: boolean;
  missionFanout: boolean;
  enableGossip: boolean;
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
  if (config.hubTeamId !== undefined) {
    process.env.AIMA_HUB_WSS_TEAM_ID = config.hubTeamId;
  }
  if (config.hubWssSync !== undefined) {
    process.env.AIMA_HUB_WSS_SYNC = config.hubWssSync ? "1" : "0";
  }
  if (config.missionFanout !== undefined) {
    process.env.AIMA_MISSION_FANOUT = config.missionFanout ? "1" : "0";
  }
  if (config.enableGossip !== undefined) {
    process.env.AIMA_GOSSIP = config.enableGossip ? "1" : "0";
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

export function readRuntimeConfigPublic(
  dataDir?: string,
): RuntimeConfigPublic {
  const file = dataDir ? loadRuntimeConfig(dataDir) : {};
  const hubUrl =
    file.hubUrl?.trim() ?? process.env.AIMA_HUB_URL?.trim() ?? "";
  const autoJoinRaw =
    parseBool(process.env.AIMA_AUTO_JOIN_NETWORK) ??
    (file.autoJoinNetwork !== undefined ? file.autoJoinNetwork : undefined);
  const autoPublishRaw =
    parseBool(process.env.AIMA_HUB_AUTO_PUBLISH) ??
    (file.hubAutoPublish !== undefined ? file.hubAutoPublish : undefined);
  const mdnsRaw =
    parseBool(process.env.AIMA_ENABLE_MDNS) ??
    (file.enableMdns !== undefined ? file.enableMdns : undefined);
  const hubTeamId =
    file.hubTeamId?.trim() ??
    process.env.AIMA_HUB_WSS_TEAM_ID?.trim() ??
    "";
  const hubWssSync =
    file.hubWssSync ??
  (process.env.AIMA_HUB_WSS_SYNC?.trim() !== "0");
  const missionFanout =
    file.missionFanout ??
    (process.env.AIMA_MISSION_FANOUT?.trim() !== "0");
  const enableGossip =
    file.enableGossip ??
    parseBool(process.env.AIMA_GOSSIP) ??
    false;
  return {
    hubUrl,
    hubTokenSet: Boolean(
      file.hubToken?.trim() || process.env.AIMA_HUB_TOKEN?.trim(),
    ),
    autoJoinNetwork: autoJoinRaw ?? Boolean(hubUrl),
    hubAutoPublish: autoPublishRaw ?? Boolean(hubUrl),
    publicHost:
      file.publicHost?.trim() ?? process.env.AIMA_PUBLIC_HOST?.trim() ?? "",
    enableMdns: mdnsRaw ?? true,
    hubTeamId,
    hubWssSync,
    missionFanout,
    enableGossip,
  };
}
