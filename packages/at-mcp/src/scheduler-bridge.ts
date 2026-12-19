import type { AimaContext, SchedulerPeer } from "@aima/core";
import type { AimaNetwork, RemotePeerView } from "@aima/network";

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
    maxConcurrent: policy.maxConcurrent,
    activeCount: localActive,
    tokenRemaining: policy.tokenBudgetPerHour,
    acceptWorkOrders: policy.acceptWorkOrders,
  };

  const remote = network
    .listPeers()
    .filter((p) => (teamId ? p.teamIds.includes(teamId) : true))
    .map((p) => peerViewToScheduler(p));

  return [local, ...remote.filter((p) => p.peerId !== node.peerId)];
}

function peerViewToScheduler(p: RemotePeerView): SchedulerPeer {
  return {
    peerId: p.peerId,
    displayName: p.displayName,
    roles: p.roles,
    tags: p.tags,
    teamIds: p.teamIds,
    online: p.online,
    maxConcurrent: p.maxConcurrent ?? 1,
    activeCount: p.activeCount ?? 0,
    tokenRemaining: p.tokenRemaining ?? 0,
    acceptWorkOrders: p.acceptWorkOrders ?? "manual",
  };
}