import type { MemberRole, WorkOrder } from "./types.js";
import { sortWorkOrdersForQueue } from "./work-order-queue.js";
import type { DispatchNetworkOptions } from "./dispatch-options.js";
import type { MemberPolicy } from "./member-policy.js";
import { kindAllowedForPeer } from "./member-policy.js";

export type PeerReach = "lan" | "internet";

export interface SchedulerPeer {
  peerId: string;
  displayName: string;
  roles: MemberRole[];
  tags: string[];
  teamIds: string[];
  online: boolean;
  /** libp2p 已连接（可单播 offer / 握手） */
  connected: boolean;
  maxConcurrent: number;
  activeCount: number;
  tokenRemaining: number;
  acceptWorkOrders: "manual" | "auto";
  reach: PeerReach;
  sameSubnet: boolean;
  linkQuality: number;
}

export interface DispatchChoice {
  workOrderId: string;
  peerId: string;
  score: number;
  reason: string;
  tier: "lan_same_subnet" | "lan" | "internet";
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

type TierId = "lan_same_subnet" | "lan" | "internet";

const TIER_ORDER: TierId[] = ["lan_same_subnet", "lan", "internet"];

function tierOf(peer: SchedulerPeer, localPeerId: string): TierId {
  if (peer.peerId === localPeerId) return "lan_same_subnet";
  if (peer.reach === "internet") return "internet";
  return peer.sameSubnet ? "lan_same_subnet" : "lan";
}

function peersInTier(
  peers: SchedulerPeer[],
  tier: TierId,
  localPeerId: string,
): SchedulerPeer[] {
  return peers.filter((p) => tierOf(p, localPeerId) === tier);
}

export function pickPeerForWorkOrder(
  wo: WorkOrder,
  peers: SchedulerPeer[],
  localPeerId: string,
  leadPolicy: MemberPolicy,
  net: DispatchNetworkOptions,
): DispatchChoice | null {
  for (const tier of TIER_ORDER) {
    if (tier === "internet" && !net.enableInternet) continue;

    let tierPeers = peersInTier(peers, tier, localPeerId);
    if (tier === "internet") {
      tierPeers = [...tierPeers].sort(
        (a, b) => b.linkQuality - a.linkQuality,
      );
    }

    let best: DispatchChoice | null = null;
    for (const peer of tierPeers) {
      const score = scorePeerForWorkOrder(peer, wo, leadPolicy, localPeerId);
      if (score === null) continue;
      const tierBoost =
        tier === "internet" ? peer.linkQuality / 100 : 0;
      const total = score + tierBoost;
      if (!best || total > best.score) {
        best = {
          workOrderId: wo.id,
          peerId: peer.peerId,
          score: total,
          tier,
          reason: buildReason(tier, score, peer.linkQuality),
        };
      }
    }
    if (best) return best;
  }
  return null;
}

function buildReason(
  tier: TierId,
  roleScore: number,
  linkQuality: number,
): string {
  const tierLabel =
    tier === "lan_same_subnet"
      ? "局域网同网段优先"
      : tier === "lan"
        ? "局域网"
        : `互联网质量=${linkQuality}`;
  return `${tierLabel}; role/load=${roleScore}`;
}

export function pickPeerForWorkOrderExcluding(
  wo: WorkOrder,
  peers: SchedulerPeer[],
  localPeerId: string,
  leadPolicy: MemberPolicy,
  net: DispatchNetworkOptions,
  excludePeerIds: ReadonlySet<string>,
): DispatchChoice | null {
  const filtered = peers.filter((p) => !excludePeerIds.has(p.peerId));
  return pickPeerForWorkOrder(wo, filtered, localPeerId, leadPolicy, net);
}

export function planAutoDispatch(
  workOrders: WorkOrder[],
  peers: SchedulerPeer[],
  localPeerId: string,
  leadPolicy: MemberPolicy,
  depsOk: (wo: WorkOrder) => boolean,
  net: DispatchNetworkOptions,
): DispatchChoice[] {
  const choices: DispatchChoice[] = [];
  for (const wo of sortWorkOrdersForQueue(workOrders)) {
    if (wo.status !== "planned" && wo.status !== "failed") continue;
    if (!depsOk(wo)) continue;
    if (wo.assigneePeerId) continue;
    const pick = pickPeerForWorkOrder(
      wo,
      peers,
      localPeerId,
      leadPolicy,
      net,
    );
    if (pick) choices.push(pick);
  }
  return choices;
}

export function assertDispatchAllowed(
  peer: Pick<SchedulerPeer, "peerId" | "reach">,
  localPeerId: string,
  net: DispatchNetworkOptions,
): void {
  if (peer.peerId === localPeerId) return;
  if (peer.reach === "internet" && !net.enableInternet) {
    throw new Error(
      "目标节点为互联网可达；请设置 enableInternet=true 后再派发",
    );
  }
}