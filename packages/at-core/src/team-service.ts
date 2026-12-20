import type Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import { AimaError } from "./errors.js";

export interface Team {
  id: string;
  name: string;
  inviteCode: string;
  createdAt: string;
  /** 开启后仅 leadPeerIds 可发起编组 Mission / 派发 */
  designatedLeadMode: boolean;
  createdByPeerId: string | null;
  /** 仅 designate 模式有效；查询时填充 */
  leadPeerIds?: string[];
}

export interface TeamMember {
  teamId: string;
  peerId: string;
  displayName: string;
  joinedAt: string;
}

export interface TeamDispatchPolicyInput {
  designatedLeadMode: boolean;
  leadPeerIds: string[];
}

function mapTeamRow(
  row: Record<string, string>,
  leadPeerIds?: string[],
): Team {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    createdAt: row.created_at,
    designatedLeadMode: Number(row.designated_lead_mode ?? 0) === 1,
    createdByPeerId: row.created_by_peer_id ?? null,
    leadPeerIds,
  };
}

export class TeamService {
  constructor(private readonly db: Database.Database) {}

  createTeam(
    name: string,
    options?: { designatedLeadMode?: boolean; creatorPeerId?: string },
  ): Team {
    const team: Team = {
      id: uuidv4(),
      name,
      inviteCode: randomBytes(4).toString("hex").toUpperCase(),
      createdAt: new Date().toISOString(),
      designatedLeadMode: options?.designatedLeadMode ?? false,
      createdByPeerId: options?.creatorPeerId ?? null,
      leadPeerIds: [],
    };
    this.db
      .prepare(
        `INSERT INTO teams (id, name, invite_code, created_at, designated_lead_mode, created_by_peer_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        team.id,
        team.name,
        team.inviteCode,
        team.createdAt,
        team.designatedLeadMode ? 1 : 0,
        team.createdByPeerId,
      );
    if (team.designatedLeadMode && options?.creatorPeerId) {
      this.replaceDispatchLeads(team.id, [options.creatorPeerId]);
      team.leadPeerIds = [options.creatorPeerId];
    }
    return team;
  }

  getTeam(teamId: string): Team | null {
    const row = this.db
      .prepare(
        `SELECT id, name, invite_code, created_at, designated_lead_mode, created_by_peer_id
         FROM teams WHERE id = ?`,
      )
      .get(teamId) as Record<string, string> | undefined;
    if (!row) return null;
    return mapTeamRow(row, this.listDispatchLeads(teamId));
  }

  findTeamByInvite(inviteCode: string): Team | null {
    const row = this.db
      .prepare(
        `SELECT id, name, invite_code, created_at, designated_lead_mode, created_by_peer_id
         FROM teams WHERE invite_code = ? COLLATE NOCASE`,
      )
      .get(inviteCode.trim()) as Record<string, string> | undefined;
    if (!row) return null;
    return mapTeamRow(row, this.listDispatchLeads(row.id));
  }

  listDispatchLeads(teamId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT peer_id FROM team_dispatch_leads WHERE team_id = ? ORDER BY added_at`,
      )
      .all(teamId) as { peer_id: string }[];
    return rows.map((r) => r.peer_id);
  }

  isTeamMember(teamId: string, peerId: string): boolean {
    const row = this.db
      .prepare(
        `SELECT 1 FROM team_members WHERE team_id = ? AND peer_id = ? LIMIT 1`,
      )
      .get(teamId, peerId);
    return row != null;
  }

  /** 是否允许 peer 在该 Team 下发起 Mission / 派发（teamId 为空则不限制） */
  canPeerDispatch(teamId: string | null | undefined, peerId: string): boolean {
    if (!teamId) return true;
    const team = this.getTeam(teamId);
    if (!team) return false;
    if (!this.isTeamMember(teamId, peerId)) return false;
    if (!team.designatedLeadMode) return true;
    return this.listDispatchLeads(teamId).includes(peerId);
  }

  assertCanDispatch(teamId: string | null | undefined, peerId: string): void {
    if (this.canPeerDispatch(teamId, peerId)) return;
    const team = teamId ? this.getTeam(teamId) : null;
    if (team?.designatedLeadMode) {
      throw new AimaError(
        "dispatch_forbidden",
        `Peer ${peerId} is not a designated Lead for team ${teamId}`,
      );
    }
    throw new AimaError(
      "dispatch_forbidden",
      `Peer ${peerId} is not a member of team ${teamId}`,
    );
  }

  canManageDispatchLeads(teamId: string, actorPeerId: string): boolean {
    const team = this.getTeam(teamId);
    if (!team) return false;
    if (team.createdByPeerId === actorPeerId) return true;
    if (!team.designatedLeadMode) {
      return this.isTeamMember(teamId, actorPeerId);
    }
    return this.listDispatchLeads(teamId).includes(actorPeerId);
  }

  setDispatchPolicy(
    teamId: string,
    actorPeerId: string,
    input: TeamDispatchPolicyInput,
  ): Team {
    const team = this.getTeam(teamId);
    if (!team) {
      throw new Error(`Team not found: ${teamId}`);
    }
    if (!this.canManageDispatchLeads(teamId, actorPeerId)) {
      throw new AimaError(
        "dispatch_forbidden",
        "Only team creator or designated Leads can change dispatch policy",
      );
    }
    for (const pid of input.leadPeerIds) {
      if (!this.isTeamMember(teamId, pid)) {
        throw new AimaError(
          "plan_invalid",
          `Lead peer ${pid} is not a team member`,
        );
      }
    }
    if (input.designatedLeadMode && input.leadPeerIds.length === 0) {
      throw new AimaError(
        "plan_invalid",
        "designatedLeadMode requires at least one leadPeerId",
      );
    }
    this.db
      .prepare(`UPDATE teams SET designated_lead_mode = ? WHERE id = ?`)
      .run(input.designatedLeadMode ? 1 : 0, teamId);
    if (input.designatedLeadMode) {
      this.replaceDispatchLeads(teamId, input.leadPeerIds);
    } else {
      this.db
        .prepare(`DELETE FROM team_dispatch_leads WHERE team_id = ?`)
        .run(teamId);
    }
    const updated = this.getTeam(teamId);
    if (!updated) throw new Error("team update failed");
    return updated;
  }

  private replaceDispatchLeads(teamId: string, peerIds: string[]): void {
    const now = new Date().toISOString();
    const del = this.db.prepare(
      `DELETE FROM team_dispatch_leads WHERE team_id = ?`,
    );
    const ins = this.db.prepare(
      `INSERT INTO team_dispatch_leads (team_id, peer_id, added_at) VALUES (?, ?, ?)`,
    );
    const tx = this.db.transaction(() => {
      del.run(teamId);
      for (const pid of [...new Set(peerIds)]) {
        ins.run(teamId, pid, now);
      }
    });
    tx();
  }

  joinTeam(teamId: string, peerId: string, displayName: string): TeamMember {
    const team = this.getTeam(teamId);
    if (!team) {
      throw new Error(`Team not found: ${teamId}`);
    }
    const member: TeamMember = {
      teamId,
      peerId,
      displayName,
      joinedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO team_members (team_id, peer_id, display_name, joined_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(team_id, peer_id) DO UPDATE SET display_name = excluded.display_name`,
      )
      .run(member.teamId, member.peerId, member.displayName, member.joinedAt);
    return member;
  }

  joinByInviteCode(
    inviteCode: string,
    peerId: string,
    displayName: string,
  ): { team: Team; member: TeamMember } {
    const team = this.findTeamByInvite(inviteCode);
    if (!team) {
      throw new Error(`Invalid invite code: ${inviteCode}`);
    }
    const member = this.joinTeam(team.id, peerId, displayName);
    return { team, member };
  }

  listTeamIdsForPeer(peerId: string): string[] {
    const rows = this.db
      .prepare(`SELECT team_id FROM team_members WHERE peer_id = ?`)
      .all(peerId) as { team_id: string }[];
    return rows.map((r) => r.team_id);
  }

  listMembers(teamId: string): TeamMember[] {
    const rows = this.db
      .prepare(
        `SELECT team_id, peer_id, display_name, joined_at FROM team_members WHERE team_id = ?`,
      )
      .all(teamId) as Record<string, string>[];
    return rows.map((row) => ({
      teamId: row.team_id,
      peerId: row.peer_id,
      displayName: row.display_name,
      joinedAt: row.joined_at,
    }));
  }

  listTeams(): Team[] {
    const rows = this.db
      .prepare(
        `SELECT id, name, invite_code, created_at, designated_lead_mode, created_by_peer_id FROM teams`,
      )
      .all() as Record<string, string>[];
    return rows.map((row) => mapTeamRow(row, this.listDispatchLeads(row.id)));
  }

  /** P2P 同步：插入或更新团队元数据（含 Leads） */
  upsertTeam(team: Team): Team {
    this.db
      .prepare(
        `INSERT INTO teams (id, name, invite_code, created_at, designated_lead_mode, created_by_peer_id)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           invite_code = excluded.invite_code,
           created_at = excluded.created_at,
           designated_lead_mode = excluded.designated_lead_mode,
           created_by_peer_id = COALESCE(excluded.created_by_peer_id, teams.created_by_peer_id)`,
      )
      .run(
        team.id,
        team.name,
        team.inviteCode,
        team.createdAt,
        team.designatedLeadMode ? 1 : 0,
        team.createdByPeerId,
      );
    if (team.designatedLeadMode && team.leadPeerIds?.length) {
      this.replaceDispatchLeads(team.id, team.leadPeerIds);
    }
    return team;
  }

  applyRemoteMemberJoin(member: TeamMember): TeamMember {
    if (!this.getTeam(member.teamId)) {
      throw new Error(`Unknown team ${member.teamId}; sync team first`);
    }
    return this.joinTeam(member.teamId, member.peerId, member.displayName);
  }

  exportSyncBundle(): { teams: Team[]; members: TeamMember[] } {
    const teams = this.listTeams();
    const members: TeamMember[] = [];
    for (const t of teams) {
      members.push(...this.listMembers(t.id));
    }
    return { teams, members };
  }
}