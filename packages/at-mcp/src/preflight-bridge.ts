import type {
  AimaContext,
  DispatchNetworkOptions,
  MemberPolicy,
  Mission,
  SchedulerPeer,
  WorkOrder,
} from "@aitama/core";
import { pickPeerForWorkOrderExcluding } from "@aitama/core";
import type { AimaNetwork } from "@aitama/network";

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

/** 握手失败则尝试下一个候选人（已连接节点） */
export async function pickRemotePeerWithHandshake(
  ctx: AimaContext,
  network: AimaNetwork,
  mission: Mission,
  workOrder: WorkOrder,
  peers: SchedulerPeer[],
  leadPolicy: MemberPolicy,
  net: DispatchNetworkOptions,
  localPeerId: string,
  maxAttempts = 8,
): Promise<{
  peerId: string | null;
  handshakeId: string | null;
  log: PreflightRow[];
}> {
  const excluded = new Set<string>();
  const log: PreflightRow[] = [];
  const online = peers.filter((p) => p.connected);
  let attempts = 0;
  while (attempts < maxAttempts && excluded.size < online.length) {
    attempts++;
    const pick = pickPeerForWorkOrderExcluding(
      workOrder,
      online,
      localPeerId,
      leadPolicy,
      net,
      excluded,
    );
    if (!pick || pick.peerId === localPeerId) {
      return { peerId: null, handshakeId: null, log };
    }
    const row = await handshakeRemoteOffer(
      ctx,
      network,
      mission,
      workOrder,
      pick.peerId,
      localPeerId,
    );
    log.push(row);
    if (row.canAccept) {
      ctx.handshakes.storeLeadLease(
        workOrder.id,
        pick.peerId,
        row.handshakeId,
        new Date(Date.now() + 5 * 60_000).toISOString(),
      );
      return {
        peerId: pick.peerId,
        handshakeId: row.handshakeId,
        log,
      };
    }
    excluded.add(pick.peerId);
  }
  return { peerId: null, handshakeId: null, log };
}

export async function runMissionPreflightDry(
  ctx: AimaContext,
  network: AimaNetwork,
  missionId: string,
  peers: SchedulerPeer[],
  leadPolicy: MemberPolicy,
  net: DispatchNetworkOptions,
): Promise<{
  choices: ReturnType<AimaContext["missions"]["previewDispatchChoices"]>;
  preflight: PreflightRow[];
}> {
  const mission = ctx.missions.getMission(missionId);
  if (!mission) throw new Error(`Mission not found: ${missionId}`);
  const localPeerId = ctx.missions.getOrCreateNodeProfile().peerId;
  const choices = ctx.missions.previewDispatchChoices(
    missionId,
    peers,
    leadPolicy,
    net,
  );
  const preflight: PreflightRow[] = [];
  for (const choice of choices) {
    if (choice.peerId === localPeerId) continue;
    const wo = ctx.missions.getWorkOrder(choice.workOrderId);
    if (!wo) continue;
    preflight.push(
      await handshakeRemoteOffer(
        ctx,
        network,
        mission,
        wo,
        choice.peerId,
        localPeerId,
      ),
    );
  }
  return { choices, preflight };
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