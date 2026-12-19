import type Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { v4 as uuidv4 } from "uuid";

export interface Team {
  id: string;
  name: string;
  inviteCode: string;
  createdAt: string;
}

export interface TeamMember {
  teamId: string;
  peerId: string;
  displayName: string;
  joinedAt: string;
}

export class TeamService {
  constructor(private readonly db: Database.Database) {}

  createTeam(name: string): Team {
    const team: Team = {
      id: uuidv4(),
      name,
      inviteCode: randomBytes(4).toString("hex").toUpperCase(),
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO teams (id, name, invite_code, created_at) VALUES (?, ?, ?, ?)`,
      )
      .run(team.id, team.name, team.inviteCode, team.createdAt);
    return team;
  }

  getTeam(teamId: string): Team | null {
    const row = this.db
      .prepare(`SELECT id, name, invite_code, created_at FROM teams WHERE id = ?`)
      .get(teamId) as Record<string, string> | undefined;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      inviteCode: row.invite_code,
      createdAt: row.created_at,
    };
  }

  findTeamByInvite(inviteCode: string): Team | null {
    const row = this.db
      .prepare(
        `SELECT id, name, invite_code, created_at FROM teams WHERE invite_code = ? COLLATE NOCASE`,
      )
      .get(inviteCode.trim()) as Record<string, string> | undefined;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      inviteCode: row.invite_code,
      createdAt: row.created_at,
    };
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
      .prepare(`SELECT id, name, invite_code, created_at FROM teams`)
      .all() as Record<string, string>[];
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      inviteCode: row.invite_code,
      createdAt: row.created_at,
    }));
  }

  /** P2P 同步：插入或更新团队元数据（不修改成员） */
  upsertTeam(team: Team): Team {
    this.db
      .prepare(
        `INSERT INTO teams (id, name, invite_code, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           invite_code = excluded.invite_code,
           created_at = excluded.created_at`,
      )
      .run(team.id, team.name, team.inviteCode, team.createdAt);
    return team;
  }

  /** 远端成员加入名册（要求 team 已 upsert） */
  applyRemoteMemberJoin(member: TeamMember): TeamMember {
    if (!this.getTeam(member.teamId)) {
      throw new Error(`Unknown team ${member.teamId}; sync team first`);
    }
    return this.joinTeam(member.teamId, member.peerId, member.displayName);
  }

  /** 本机所知全部团队 + 成员，用于新连接全量同步 */
  exportSyncBundle(): { teams: Team[]; members: TeamMember[] } {
    const teams = this.listTeams();
    const members: TeamMember[] = [];
    for (const t of teams) {
      members.push(...this.listMembers(t.id));
    }
    return { teams, members };
  }
}