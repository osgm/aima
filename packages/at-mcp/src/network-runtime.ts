import type { AimaContext } from "@aima/core";
import type { AimaNetwork, AimaWireMessage } from "@aima/network";
import { getHostLanIps } from "@aima/network";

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
      tokenRemaining: policy.tokenBudgetPerHour,
      acceptWorkOrders: policy.acceptWorkOrders,
    };
  });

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
  if (msg.type === "work_order_offer") {
    const wo = ctx.missions.receiveRemoteOffer(msg.payload);
    const policy = ctx.policy.getPolicy();
    const active = ctx.missions.countActiveAssignments(
      ctx.missions.getOrCreateNodeProfile().peerId,
    );
    if (
      ctx.policy.shouldAutoAcceptOffer(wo, msg.payload.mission.leadPeerId, active)
    ) {
      ctx.missions.acceptInboundOffer(wo.id);
      await network.send(fromPeerId, {
        type: "work_order_offer_response",
        payload: { workOrderId: wo.id, accepted: true },
      });
    }
    return;
  }
  if (msg.type === "work_order_offer_response") {
    if (!msg.payload.accepted) {
      ctx.missions.handleRemoteOfferRejected(msg.payload.workOrderId);
    }
    return;
  }
  if (msg.type === "work_order_result") {
    ctx.missions.applyRemoteResult({
      ...msg.payload,
      fromPeerId,
    });
  }
}

export async function notifyLeadOfResult(
  network: AimaNetwork,
  ctx: AimaContext,
  missionId: string,
  workOrderId: string,
  summary: string,
  succeeded: boolean,
  branch?: string | null,
): Promise<void> {
  const mission = ctx.missions.getMission(missionId);
  if (!mission || !network.isRunning()) return;
  const node = ctx.missions.getOrCreateNodeProfile();
  if (mission.leadPeerId === node.peerId) return;
  await network.send(mission.leadPeerId, {
    type: "work_order_result",
    payload: {
      missionId,
      workOrderId,
      summary,
      succeeded,
      branch: branch ?? null,
      fromPeerId: node.peerId,
    },
  });
}