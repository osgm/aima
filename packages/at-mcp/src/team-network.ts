import type { AimaContext, Team, TeamMember } from "@aitama/core";
import type { AimaNetwork } from "@aitama/network";
import type {
  TeamMemberJoinPayload,
  TeamSnapshotPayload,
} from "@aitama/network";

function teamToSnapshot(team: Team): TeamSnapshotPayload {
  return {
    id: team.id,
    name: team.name,
    inviteCode: team.inviteCode,
    createdAt: team.createdAt,
    designatedLeadMode: team.designatedLeadMode,
    leadPeerIds: team.leadPeerIds ?? [],
    createdByPeerId: team.createdByPeerId ?? undefined,
  };
}

function snapshotToTeam(s: TeamSnapshotPayload): Team {
  return {
    id: s.id,
    name: s.name,
    inviteCode: s.inviteCode,
    createdAt: s.createdAt,
    designatedLeadMode: s.designatedLeadMode ?? false,
    createdByPeerId: s.createdByPeerId ?? null,
    leadPeerIds: s.leadPeerIds ?? [],
  };
}

function memberToPayload(member: TeamMember): TeamMemberJoinPayload {
  return {
    teamId: member.teamId,
    peerId: member.peerId,
    displayName: member.displayName,
    joinedAt: member.joinedAt,
  };
}

export async function broadcastTeamAnnounce(
  network: AimaNetwork,
  team: Team,
): Promise<void> {
  const msg = {
    type: "team_announce" as const,
    payload: { team: teamToSnapshot(team) },
  };
  for (const p of network.listPeers()) {
    if (!p.connected) continue;
    await network.send(p.peerId, msg);
  }
}

export async function broadcastTeamMemberJoin(
  network: AimaNetwork,
  member: TeamMember,
): Promise<void> {
  const msg = {
    type: "team_member_join" as const,
    payload: memberToPayload(member),
  };
  for (const p of network.listPeers()) {
    if (!p.connected) continue;
    await network.send(p.peerId, msg);
  }
}

export async function sendTeamSyncToPeer(
  network: AimaNetwork,
  ctx: AimaContext,
  peerId: string,
): Promise<void> {
  const bundle = ctx.teams.exportSyncBundle();
  await network.send(peerId, {
    type: "team_sync",
    payload: {
      teams: bundle.teams.map(teamToSnapshot),
      members: bundle.members.map(memberToPayload),
    },
  });
}

export function applyTeamWireMessage(
  ctx: AimaContext,
  msg:
    | { type: "team_announce"; payload: { team: TeamSnapshotPayload } }
    | {
        type: "team_sync";
        payload: {
          teams: TeamSnapshotPayload[];
          members: TeamMemberJoinPayload[];
        };
      }
    | { type: "team_member_join"; payload: TeamMemberJoinPayload },
): void {
  if (msg.type === "team_announce") {
    ctx.teams.upsertTeam(snapshotToTeam(msg.payload.team));
    return;
  }
  if (msg.type === "team_sync") {
    for (const t of msg.payload.teams) {
      ctx.teams.upsertTeam(snapshotToTeam(t));
    }
    for (const m of msg.payload.members) {
      try {
        ctx.teams.applyRemoteMemberJoin(m);
      } catch {
        /* team 未在同一批到达时忽略，等待后续 announce */
      }
    }
    return;
  }
  if (msg.type === "team_member_join") {
    if (!ctx.teams.getTeam(msg.payload.teamId)) return;
    ctx.teams.applyRemoteMemberJoin(msg.payload);
  }
}