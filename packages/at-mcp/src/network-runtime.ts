import {
  evaluateDispatchHandshake,
  type AimaContext,
} from "@aitama/core";
import type { AimaNetwork, AimaWireMessage } from "@aitama/network";

const SEND_RETRY_ATTEMPTS = 3;
const SEND_RETRY_BASE_MS = 400;

async function sendWithRetry(
  network: AimaNetwork,
  peerId: string,
  message: AimaWireMessage,
): Promise<void> {
  let last: unknown;
  for (let i = 0; i < SEND_RETRY_ATTEMPTS; i++) {
    try {
      await network.send(peerId, message);
      return;
    } catch (err) {
      last = err;
      if (i < SEND_RETRY_ATTEMPTS - 1) {
        await new Promise((r) =>
          setTimeout(r, SEND_RETRY_BASE_MS * (i + 1)),
        );
      }
    }
  }
  console.error(
    `[aima-at] send failed to ${peerId} type=${message.type}`,
    last,
  );
  throw last instanceof Error ? last : new Error(String(last));
}
import { getHostLanIps } from "@aitama/network";
import type { WorkOrderResultPacket } from "@aitama/core";
import {
  applyTeamWireMessage,
  sendTeamSyncToPeer,
} from "./team-network.js";

export function attachNetworkHandlers(
  ctx: AimaContext,
  network: AimaNetwork,
): void {
  network.setPresenceProvider(() => {
    const node = ctx.missions.getOrCreateNodeProfile();
    const teamIds = ctx.teams.listTeamIdsForPeer(node.peerId);
    return {
      peerId: node.peerId,
      displayName: node.displayName,
      roles: node.roles,
      tags: node.tags,
      teamIds,
      hostIps: getHostLanIps(),
    };
  });

  network.setCapabilityProvider(() => {
    const node = ctx.missions.getOrCreateNodeProfile();
    const policy = ctx.policy.getPolicy();
    return {
      peerId: node.peerId,
      maxConcurrent: policy.maxConcurrent,
      activeCount: ctx.missions.countActiveAssignments(node.peerId),
      tokenRemaining: ctx.policy.getEffectiveTokenRemaining(),
      acceptWorkOrders: policy.acceptWorkOrders,
    };
  });

  network.setOnPeerConnect((peerId) =>
    sendTeamSyncToPeer(network, ctx, peerId),
  );

  network.onMessage((msg: AimaWireMessage, fromPeerId: string) => {
    void handleMessage(ctx, network, msg, fromPeerId).catch((err) => {
      console.error("[aima-at] network message error", err);
    });
  });
}

async function handleMessage(
  ctx: AimaContext,
  network: AimaNetwork,
  msg: AimaWireMessage,
  fromPeerId: string,
): Promise<void> {
  if (
    msg.type === "team_announce" ||
    msg.type === "team_sync" ||
    msg.type === "team_member_join"
  ) {
    applyTeamWireMessage(ctx, msg);
    return;
  }

  if (msg.type === "dispatch_handshake") {
    const node = ctx.missions.getOrCreateNodeProfile();
    const ack = evaluateDispatchHandshake(
      ctx.missions,
      ctx.policy,
      msg.payload,
      node.peerId,
    );
    if (ack.canAccept) {
      ctx.handshakes.reserveMemberLease(
        msg.payload.workOrderId,
        msg.payload.handshakeId,
        msg.payload.expiresAt,
      );
    }
    await network.send(fromPeerId, {
      type: "dispatch_handshake_ack",
      payload: ack,
    });
    return;
  }

  if (msg.type === "dispatch_handshake_ack") {
    ctx.handshakes.recordAck(msg.payload);
    return;
  }

  if (msg.type === "mission_summary") {
    const mission = ctx.missions.getMission(msg.payload.missionId);
    if (mission && mission.leadPeerId !== msg.payload.leadPeerId) {
      return;
    }
    if (msg.payload.leadPeerId !== fromPeerId) {
      return;
    }
    ctx.missions.syncFromHubSnapshot({
      missionId: msg.payload.missionId,
      leadPeerId: msg.payload.leadPeerId,
      title: msg.payload.title,
      intent: msg.payload.intent,
      planVersion: msg.payload.planVersion,
      state: msg.payload.state as import("@aitama/core").MissionState,
      teamId: msg.payload.teamId,
      updatedAt: msg.payload.updatedAt,
      workOrders: msg.payload.workOrders?.map((wo) => ({
        id: wo.id,
        title: wo.title,
        status: wo.status as import("@aitama/core").WorkOrderStatus,
        assigneePeerId: wo.assigneePeerId,
        kind: wo.kind as import("@aitama/core").WorkOrderKind,
      })),
    });
    return;
  }

  if (msg.type === "work_order_progress") {
    ctx.missions.recordWorkOrderProgress(
      msg.payload.workOrderId,
      msg.payload.message,
    );
    return;
  }

  if (msg.type === "work_order_offer") {
    if (msg.payload.handshakeId) {
      const ok = ctx.handshakes.verifyMemberLease(
        msg.payload.workOrder.id,
        msg.payload.handshakeId,
      );
      if (!ok) {
        throw new Error("work_order_offer: invalid handshake lease");
      }
    }
    const wo = ctx.missions.receiveRemoteOffer(msg.payload);
    const active = ctx.missions.countActiveAssignments(
      ctx.missions.getOrCreateNodeProfile().peerId,
    );
    if (
      ctx.policy.shouldAutoAcceptOffer(wo, msg.payload.mission.leadPeerId, active)
    ) {
      ctx.missions.acceptInboundOffer(wo.id);
      ctx.handshakes.releaseMemberLease(wo.id);
      await network.send(fromPeerId, {
        type: "work_order_offer_response",
        payload: { workOrderId: wo.id, accepted: true },
      });
    }
    return;
  }
  if (msg.type === "work_order_offer_response") {
    if (msg.payload.accepted) {
      ctx.missions.confirmRemoteOfferAccepted(
        msg.payload.workOrderId,
        fromPeerId,
      );
    } else {
      ctx.missions.handleRemoteOfferRejected(msg.payload.workOrderId);
    }
    return;
  }
  if (msg.type === "work_order_result") {
    ctx.missions.applyRemoteResult({
      ...msg.payload,
      fromPeerId,
    });
    return;
  }
  if (msg.type === "work_order_cancel") {
    const mission = ctx.missions.getMission(msg.payload.missionId);
    if (!mission || mission.leadPeerId !== fromPeerId) {
      console.error(
        "[aima-at] ignored work_order_cancel: sender is not Mission Lead",
      );
      return;
    }
    const wo = ctx.missions.applyRemoteCancel(msg.payload);
    if (wo) {
      ctx.handshakes.releaseMemberLease(wo.id);
    }
  }
}

export async function notifyPeerOfWorkOrderCancel(
  network: AimaNetwork,
  peerId: string,
  payload: {
    missionId: string;
    workOrderId: string;
    reason?: string;
  },
): Promise<void> {
  if (!network.isRunning()) return;
  await sendWithRetry(network, peerId, {
    type: "work_order_cancel",
    payload,
  });
}

export async function notifyLeadOfResult(
  network: AimaNetwork,
  ctx: AimaContext,
  packet: WorkOrderResultPacket,
): Promise<void> {
  const mission = ctx.missions.getMission(packet.missionId);
  if (!mission || !network.isRunning()) return;
  const node = ctx.missions.getOrCreateNodeProfile();
  if (mission.leadPeerId === node.peerId) return;
  await sendWithRetry(network, mission.leadPeerId, {
    type: "work_order_result",
    payload: packet,
  });
}