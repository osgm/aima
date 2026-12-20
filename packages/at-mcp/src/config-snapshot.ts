import type { AimaContext } from "@aitama/core";
import type { AimaNetwork } from "@aitama/network";
import {
  loadRuntimeConfig,
  readRuntimeConfigPublic,
  readWorkerConfigPublic,
} from "./runtime-config.js";

export function buildConfigSnapshot(
  ctx: AimaContext,
  network: AimaNetwork | null,
) {
  const node = ctx.missions.getOrCreateNodeProfile();
  const policy = ctx.policy.getPolicy();
  const fileCfg = loadRuntimeConfig(ctx.dataDir);
  const active = ctx.missions.countActiveAssignments(node.peerId);
  const peers = network?.isRunning() ? network.listPeers() : [];
  const connected = peers.filter((p) => p.connected).length;

  return {
    profile: {
      peerId: node.peerId,
      displayName: node.displayName,
      roles: node.roles,
      tags: node.tags,
    },
    policy,
    runtime: readRuntimeConfigPublic(ctx.dataDir),
    paths: {
      dataDir: ctx.dataDir,
      projectRoot:
        fileCfg.projectRoot?.trim() ||
        process.env.AIMA_PROJECT_ROOT?.trim() ||
        "",
    },
    worker: readWorkerConfigPublic(ctx.dataDir),
    live: {
      phase: network?.isRunning() ? ("M2" as const) : ("M0" as const),
      networkRunning: network?.isRunning() ?? false,
      hubUrlEffective:
        network?.getHubUrl() ??
        process.env.AIMA_HUB_URL?.trim() ??
        readRuntimeConfigPublic().hubUrl,
      connectedPeers: connected,
      discoveredPeers: peers.length,
      activeAssignments: active,
      capacitySlots: Math.max(0, policy.maxConcurrent - active),
      openMissions: ctx.missions.listOpenMissions().length,
      teams: ctx.teams.listTeamIdsForPeer(node.peerId),
    },
  };
}