import type { MemberRole, WorkOrder } from "./types.js";
import type { MemberPolicy } from "./member-policy.js";
import { kindAllowedForPeer } from "./member-policy.js";

export interface SchedulerPeer {
  peerId: string;
  displayName: string;
  roles: MemberRole[];
  tags: string[];
  teamIds: string[];
  online: boolean;
  maxConcurrent: number;
  activeCount: number;
  tokenRemaining: number;
  acceptWorkOrders: "manual" | "auto";
}

export interface DispatchChoice {
  workOrderId: string;
  peerId: string;
  score: number;
  reason: string;
}

export function scorePeerForWorkOrder(
  peer: SchedulerPeer,
  wo: WorkOrder,
  leadPolicy: MemberPolicy,
  localPeerId: string,
): number | null {
  if (!peer.online) return null;
  if (peer.activeCount >= peer.maxConcurrent) return null;
  if (wo.estTokens != null && peer.tokenRemaining < wo.estTokens) return null;
  if (
    wo.kind === "shell" &&
    peer.peerId !== localPeerId &&
    !leadPolicy.trustedPeerIds.includes(peer.peerId)
  ) {
    return null;
  }
  if (peer.peerId === localPeerId && !kindAllowedForPeer(wo.kind, leadPolicy, localPeerId)) {
    return null;
  }

  let score = 0;
  if (wo.assignedRole && peer.roles.includes(wo.assignedRole)) {
    score += 12;
  }
  for (const tag of wo.requiredTags) {
    if (peer.tags.includes(tag)) score += 4;
  }
  if (peer.acceptWorkOrders === "auto") score += 2;
  score += Math.max(0, peer.maxConcurrent - peer.activeCount);
  if (peer.peerId === localPeerId) score += 1;
  return score;
}

export function pickPeerForWorkOrder(
  wo: WorkOrder,
  peers: SchedulerPeer[],
  localPeerId: string,
  leadPolicy: MemberPolicy,
): DispatchChoice | null {
  let best: DispatchChoice | null = null;
  for (const peer of peers) {
    const score = scorePeerForWorkOrder(peer, wo, leadPolicy, localPeerId);
    if (score === null) continue;
    if (!best || score > best.score) {
      best = {
        workOrderId: wo.id,
        peerId: peer.peerId,
        score,
        reason: `roles/tags/load score=${score}`,
      };
    }
  }
  return best;
}

export function planAutoDispatch(
  workOrders: WorkOrder[],
  peers: SchedulerPeer[],
  localPeerId: string,
  leadPolicy: MemberPolicy,
  depsOk: (wo: WorkOrder) => boolean,
): DispatchChoice[] {
  const choices: DispatchChoice[] = [];
  for (const wo of workOrders) {
    if (wo.status !== "planned" && wo.status !== "failed") continue;
    if (!depsOk(wo)) continue;
    if (wo.assigneePeerId) continue;
    const pick = pickPeerForWorkOrder(wo, peers, localPeerId, leadPolicy);
    if (pick) choices.push(pick);
  }
  return choices;
}