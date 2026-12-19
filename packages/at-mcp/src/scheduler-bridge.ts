import {
  type AimaContext,
  type SchedulerPeer,
  resolveDispatchNetwork,
  type DispatchNetworkOptions,
  assertDispatchAllowed,
  schedulerPeerFromSnapshot,
} from "@aitama/core";
import type { AimaNetwork, RemotePeerView } from "@aitama/network";

export { resolveDispatchNetwork, assertDispatchAllowed };
export type { DispatchNetworkOptions };

export function buildSchedulerPeers(
  ctx: AimaContext,
  network: AimaNetwork,
  teamId?: string,
): SchedulerPeer[] {
  const node = ctx.missions.getOrCreateNodeProfile();
  const policy = ctx.policy.getPolicy();
  const localActive = ctx.missions.countActiveAssignments(node.peerId);

  const local: SchedulerPeer = {
    peerId: node.peerId,
    displayName: node.displayName,
    roles: node.roles,
    tags: node.tags,
    teamIds: ctx.teams.listTeamIdsForPeer(node.peerId),
    online: true,
    connected: true,
    maxConcurrent: policy.maxConcurrent,
    activeCount: localActive,
    tokenRemaining: policy.tokenBudgetPerHour,
    acceptWorkOrders: policy.acceptWorkOrders,
    reach: "lan",
    sameSubnet: true,
    linkQuality: 100,
  };

  const remote = network
    .listPeers()
    .filter((p) => p.connected)
    .filter((p) => (teamId ? p.teamIds.includes(teamId) : true))
    .map((p) => peerViewToScheduler(p));

  return [local, ...remote.filter((p) => p.peerId !== node.peerId)];
}

export function schedulerPeerForRemote(
  network: AimaNetwork,
  peerId: string,
): SchedulerPeer | null {
  const p = network.getPeer(peerId);
  if (!p) return null;
  return peerViewToScheduler(p);
}

function peerViewToScheduler(p: RemotePeerView): SchedulerPeer {
  return schedulerPeerFromSnapshot(p);
}

export function resolveLeadDispatchNet(
  ctx: AimaContext,
  enableInternet?: boolean,
): DispatchNetworkOptions {
  return resolveDispatchNetwork(
    { enableInternet },
    ctx.policy.getPolicy().enableInternetDispatch,
  );
}