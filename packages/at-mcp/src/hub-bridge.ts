import type { AimaContext } from "@aitama/core";
import type { HubMissionSnapshot } from "@aitama/network";
import type { AimaNetwork } from "@aitama/network";
import { putHubMission } from "@aitama/network";
import { fanoutMissionSummaryFromSnapshot } from "./mission-fanout.js";

export function resolveHubUrl(network: AimaNetwork | null): string | undefined {
  return (
    network?.getHubUrl()?.trim() ||
    process.env.AIMA_HUB_URL?.trim() ||
    undefined
  );
}

export function hubAutoPublishEnabled(): boolean {
  const raw = process.env.AIMA_HUB_AUTO_PUBLISH?.trim().toLowerCase();
  if (raw === "0" || raw === "false" || raw === "no") return false;
  if (raw === "1" || raw === "true" || raw === "yes") return true;
  return Boolean(process.env.AIMA_HUB_URL?.trim());
}

export function buildHubMissionSnapshot(
  ctx: AimaContext,
  missionId: string,
): HubMissionSnapshot | null {
  const mission = ctx.missions.getMission(missionId);
  if (!mission) return null;
  const node = ctx.missions.getOrCreateNodeProfile();
  if (mission.leadPeerId !== node.peerId) {
    return null;
  }
  const workOrders = ctx.missions.listWorkOrdersForMission(missionId).map((wo) => ({
    id: wo.id,
    title: wo.title,
    status: wo.status,
    assigneePeerId: wo.assigneePeerId,
    kind: wo.kind,
  }));
  return {
    missionId: mission.id,
    leadPeerId: mission.leadPeerId,
    title: mission.title,
    intent: mission.intent,
    planVersion: mission.planVersion,
    state: mission.state,
    recordSpaceRef: mission.recordSpaceRef,
    repoRef: mission.repoRef,
    acceptance: mission.acceptance,
    teamId: mission.teamId,
    updatedAt: mission.updatedAt,
    workOrders,
  };
}

export async function publishMissionToHub(
  ctx: AimaContext,
  missionId: string,
  network: AimaNetwork | null,
  hubUrl?: string,
): Promise<{ published: boolean; hubUrl?: string; reason?: string }> {
  const url = hubUrl?.trim() || resolveHubUrl(network);
  if (!url) {
    return { published: false, reason: "no_hub_url" };
  }
  const snapshot = buildHubMissionSnapshot(ctx, missionId);
  if (!snapshot) {
    return { published: false, reason: "not_lead_or_missing_mission" };
  }
  await putHubMission(url, snapshot);
  if (network) {
    await fanoutMissionSummaryFromSnapshot(network, snapshot);
  }
  return { published: true, hubUrl: url };
}

export async function maybeAutoPublishMission(
  ctx: AimaContext,
  missionId: string,
  network: AimaNetwork | null,
): Promise<void> {
  if (!hubAutoPublishEnabled()) return;
  try {
    await publishMissionToHub(ctx, missionId, network);
  } catch (err) {
    console.error("[aima-at] hub auto-publish failed", err);
  }
}