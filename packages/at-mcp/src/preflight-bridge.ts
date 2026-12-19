import type { AimaContext, Mission, WorkOrder } from "@aima/core";
import type { AimaNetwork } from "@aima/network";

export interface PreflightRow {
  workOrderId: string;
  peerId: string;
  canAccept: boolean;
  reason: string;
  handshakeId: string;
}

export async function handshakeRemoteOffer(
  ctx: AimaContext,
  network: AimaNetwork,
  mission: Mission,
  workOrder: WorkOrder,
  peerId: string,
  leadPeerId: string,
): Promise<PreflightRow> {
  const payload = ctx.handshakes.createHandshakePayload(
    mission.id,
    workOrder.id,
    {
      kind: workOrder.kind,
      assignedRole: workOrder.assignedRole,
      requiredTags: workOrder.requiredTags,
      estTokens: workOrder.estTokens,
      repoRef: mission.repoRef,
      leadPeerId,
    },
  );
  await network.send(peerId, {
    type: "dispatch_handshake",
    payload,
  });
  const ack = await ctx.handshakes.waitForAck(payload.handshakeId);
  return {
    workOrderId: workOrder.id,
    peerId,
    canAccept: ack?.canAccept ?? false,
    reason: ack?.reason ?? "timeout_or_no_ack",
    handshakeId: payload.handshakeId,
  };
}

export async function runMissionPreflight(
  ctx: AimaContext,
  network: AimaNetwork,
  missionId: string,
  pending: { peerId: string; workOrderId: string }[],
): Promise<PreflightRow[]> {
  const mission = ctx.missions.getMission(missionId);
  if (!mission) throw new Error(`Mission not found: ${missionId}`);
  const lead = ctx.missions.getOrCreateNodeProfile().peerId;
  const rows: PreflightRow[] = [];
  for (const item of pending) {
    const wo = ctx.missions.getWorkOrder(item.workOrderId);
    if (!wo) continue;
    rows.push(
      await handshakeRemoteOffer(
        ctx,
        network,
        mission,
        wo,
        item.peerId,
        lead,
      ),
    );
  }
  return rows;
}