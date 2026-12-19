import type { AimaContext } from "@aima/core";
import type { AimaNetwork, AimaWireMessage } from "@aima/network";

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
    };
  });

  network.onMessage((msg: AimaWireMessage, fromPeerId: string) => {
    try {
      if (msg.type === "work_order_offer") {
        ctx.missions.receiveRemoteOffer(msg.payload);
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
    } catch (err) {
      console.error("[aima-at] network message error", err);
    }
  });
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