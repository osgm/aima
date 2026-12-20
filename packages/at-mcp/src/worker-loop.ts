import { spawn } from "node:child_process";
import path from "node:path";
import {
  createAimaCore,
  type AimaContext,
  type WorkOrder,
} from "@aitama/core";
import { AimaNetwork, type AimaNetwork as AimaNetworkType } from "@aitama/network";
import { attachNetworkHandlers, notifyLeadOfResult } from "./network-runtime.js";
import { ensureAimaNetwork, resolveNetworkEnv } from "./network-bootstrap.js";
import { loadAndApplyRuntimeConfig } from "./runtime-config.js";
import { tryStartHubWssFromEnv } from "./hub-wss-manager.js";
import { pullIntegrationsAndStart } from "./integration-bridge.js";

export interface WorkerLoopOptions {
  dataDir?: string;
  pollMs?: number;
  missionId?: string;
  joinNetwork?: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function workerMayPlaceholderComplete(): boolean {
  return process.env.AIMA_WORKER_ALLOW_PLACEHOLDER_COMPLETE === "1";
}

function workerRequiresExec(): boolean {
  const raw = process.env.AIMA_WORKER_REQUIRE_EXEC?.trim().toLowerCase();
  if (raw === "0" || raw === "false" || raw === "no") return false;
  if (workerMayPlaceholderComplete()) return false;
  return true;
}

async function runExecHook(
  wo: WorkOrder,
  missionId: string,
): Promise<{ summary: string; succeeded: boolean } | null> {
  const cmd = process.env.AIMA_WORKER_EXEC?.trim();
  if (!cmd) {
    if (workerRequiresExec()) {
      return null;
    }
    return {
      summary:
        "worker: no AIMA_WORKER_EXEC (placeholder). Set AIMA_WORKER_EXEC or use Host Agent.",
      succeeded: true,
    };
  }
  const env = {
    ...process.env,
    AIMA_MISSION_ID: missionId,
    AIMA_WORK_ORDER_ID: wo.id,
    AIMA_WORK_ORDER_TITLE: wo.title,
    AIMA_WORK_ORDER_KIND: wo.kind,
  };
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, {
      shell: true,
      env,
      cwd: process.env.AIMA_WORKER_CWD ?? process.cwd(),
    });
    let out = "";
    child.stdout?.on("data", (c: Buffer) => {
      out += c.toString();
    });
    child.stderr?.on("data", (c: Buffer) => {
      out += c.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({
        summary: out.trim().slice(0, 8000) || `exit ${code ?? "?"}`,
        succeeded: code === 0,
      });
    });
  });
}

async function tick(
  ctx: AimaContext,
  network: AimaNetworkType | null,
  missionFilter?: string,
): Promise<void> {
  const node = ctx.missions.getOrCreateNodeProfile();
  const policy = ctx.policy.getPolicy();
  for (const offer of ctx.missions.listInboundOffers()) {
    const activeNow = ctx.missions.countActiveAssignments(node.peerId);
    if (activeNow >= policy.maxConcurrent) break;
    if (
      ctx.policy.shouldAutoAcceptOffer(
        offer,
        ctx.missions.getMission(offer.missionId)?.leadPeerId ?? "",
        activeNow,
      )
    ) {
      ctx.missions.acceptInboundOffer(offer.id);
      ctx.handshakes.releaseMemberLease(offer.id);
    }
  }

  const active = ctx.missions.countActiveAssignments(node.peerId);

  const missions = missionFilter
    ? [ctx.missions.getMission(missionFilter)].filter(Boolean)
    : ctx.missions.listOpenMissions();

  for (const mission of missions) {
    if (!mission) continue;
    if (active >= policy.maxConcurrent) break;
    const wo = ctx.missions.nextReadyWorkOrder(mission.id);
    if (!wo) continue;
    if (process.env.AIMA_WORKER_DRY_RUN === "1") {
      console.error(
        `[at-worker] dry-run would execute ${wo.id} (${wo.title}) mission=${mission.id}`,
      );
      ctx.missions.revertRunningToAccepted(wo.id);
      continue;
    }
    try {
      const result = await runExecHook(wo, mission.id);
      if (result === null) {
        ctx.missions.revertRunningToAccepted(wo.id);
        console.error(
          `[at-worker] waiting for AIMA_WORKER_EXEC (${wo.id}); reverted to accepted`,
        );
        continue;
      }
      const done = ctx.missions.completeWorkOrder(wo.id, result);
      if (network?.isRunning()) {
        await notifyLeadOfResult(network, ctx, done.resultPacket);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const done = ctx.missions.completeWorkOrder(wo.id, {
        summary: `worker error: ${msg}`,
        succeeded: false,
      });
      if (network?.isRunning()) {
        await notifyLeadOfResult(network, ctx, done.resultPacket);
      }
    }
  }
}

export async function runAimaWorkerLoop(
  options: WorkerLoopOptions = {},
): Promise<never> {
  const dataDir =
    options.dataDir ??
    (process.env.AIMA_DATA_DIR?.trim()
      ? path.resolve(process.env.AIMA_DATA_DIR.trim())
      : path.join(process.cwd(), ".aima"));
  const ctx = createAimaCore({ dataDir });
  loadAndApplyRuntimeConfig(dataDir);
  const pollMs = options.pollMs ?? Number(process.env.AIMA_WORKER_POLL_MS ?? 3000);
  const missionFilter =
    options.missionId ?? process.env.AIMA_WORKER_MISSION_ID?.trim();

  let network: AimaNetworkType | null = null;
  const netEnv = resolveNetworkEnv();
  const shouldJoin =
    options.joinNetwork ??
    (process.env.AIMA_WORKER_JOIN_NETWORK !== "0" &&
      (netEnv.autoJoin || process.env.AIMA_WORKER_JOIN_NETWORK === "1"));

  if (shouldJoin) {
    const created = await ensureAimaNetwork(
      ctx,
      network,
      () => new AimaNetwork(ctx, dataDir),
      {
        enableMdns: netEnv.enableMdns,
        hubUrl: netEnv.hubUrl,
      },
    );
    network = created.network;
    attachNetworkHandlers(ctx, network);
    tryStartHubWssFromEnv(ctx);
    console.error(
      `[at-worker] network peer=${network.getPeerId()} pollMs=${pollMs}`,
    );
  } else {
    tryStartHubWssFromEnv(ctx);
    console.error(`[at-worker] local-only loop pollMs=${pollMs}`);
  }

  for (;;) {
    try {
      if (process.env.AIMA_INTEGRATION_INBOX_POLL === "1") {
        try {
          const pulled = await pullIntegrationsAndStart(ctx, network);
          if (pulled.started.length) {
            console.error(
              `[at-worker] integration inbox started missions: ${pulled.started.join(",")}`,
            );
          }
        } catch (err) {
          console.error("[at-worker] integration inbox poll failed", err);
        }
      }
      await tick(ctx, network, missionFilter || undefined);
    } catch (err) {
      console.error("[at-worker] tick error", err);
    }
    await sleep(pollMs);
  }
}