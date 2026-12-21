import type {
  AimaNetwork,
  HubMissionSnapshot,
  MissionSummaryPayload,
} from "@aitama/network";

export function hubSnapshotToSummary(
  snapshot: HubMissionSnapshot,
): MissionSummaryPayload {
  return {
    missionId: snapshot.missionId,
    leadPeerId: snapshot.leadPeerId,
    title: snapshot.title,
    intent: snapshot.intent,
    planVersion: snapshot.planVersion,
    state: snapshot.state,
    teamId: snapshot.teamId,
    updatedAt: snapshot.updatedAt,
    workOrders: snapshot.workOrders,
  };
}

export function missionFanoutEnabled(): boolean {
  const raw = process.env.AIMA_MISSION_FANOUT?.trim().toLowerCase();
  if (raw === "0" || raw === "false" || raw === "no") return false;
  return true;
}

export async function fanoutMissionSummaryFromSnapshot(
  network: AimaNetwork,
  snapshot: HubMissionSnapshot,
): Promise<{ sent: number; failed: number } | null> {
  if (!network.isRunning() || !missionFanoutEnabled()) return null;
  const summary = hubSnapshotToSummary(snapshot);
  if (network.isGossipSubActive()) {
    await network.publishGossipMissionSummary(summary);
    return { sent: 1, failed: 0 };
  }
  return network.fanoutMissionSummary(summary);
}