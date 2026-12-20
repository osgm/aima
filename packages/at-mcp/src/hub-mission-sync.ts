import type {
  HubMissionSyncSnapshot,
  WorkOrderKind,
  WorkOrderStatus,
} from "@aitama/core";
import type { HubMissionSnapshot } from "@aitama/network";

export function hubSnapshotToSync(
  snapshot: HubMissionSnapshot,
): HubMissionSyncSnapshot {
  return {
    missionId: snapshot.missionId,
    leadPeerId: snapshot.leadPeerId,
    title: snapshot.title,
    intent: snapshot.intent,
    planVersion: snapshot.planVersion,
    state: snapshot.state as HubMissionSyncSnapshot["state"],
    teamId: snapshot.teamId,
    recordSpaceRef: snapshot.recordSpaceRef,
    repoRef: snapshot.repoRef,
    acceptance: snapshot.acceptance,
    updatedAt: snapshot.updatedAt,
    workOrders: snapshot.workOrders?.map((wo) => ({
      id: wo.id,
      title: wo.title,
      status: wo.status as WorkOrderStatus,
      assigneePeerId: wo.assigneePeerId,
      kind: wo.kind as WorkOrderKind,
    })),
  };
}