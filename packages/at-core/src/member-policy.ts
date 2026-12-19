import type Database from "better-sqlite3";
import type { MemberRole, WorkOrder, WorkOrderKind } from "./types.js";

export type AcceptMode = "manual" | "auto";

export interface MemberPolicy {
  acceptWorkOrders: AcceptMode;
  maxConcurrent: number;
  tokenBudgetPerHour: number;
  trustLan: boolean;
  trustedPeerIds: string[];
  allowShellFromUntrusted: boolean;
  /** Lead 自动派发默认是否启用互联网节点（可被 MCP 参数覆盖） */
  enableInternetDispatch: boolean;
}

const DEFAULT_POLICY: MemberPolicy = {
  acceptWorkOrders: "manual",
  maxConcurrent: 2,
  tokenBudgetPerHour: 100_000,
  trustLan: true,
  trustedPeerIds: [],
  allowShellFromUntrusted: false,
  enableInternetDispatch: false,
};

export class MemberPolicyService {
  constructor(private readonly db: Database.Database) {}

  getPolicy(): MemberPolicy {
    const row = this.db
      .prepare(`SELECT policy_json FROM member_policy WHERE id = 1`)
      .get() as { policy_json: string } | undefined;
    if (!row) {
      this.setPolicy(DEFAULT_POLICY);
      return { ...DEFAULT_POLICY };
    }
    return { ...DEFAULT_POLICY, ...JSON.parse(row.policy_json) };
  }

  setPolicy(patch: Partial<MemberPolicy>): MemberPolicy {
    const next = { ...this.getPolicy(), ...patch };
    this.db
      .prepare(
        `INSERT INTO member_policy (id, policy_json) VALUES (1, ?)
         ON CONFLICT(id) DO UPDATE SET policy_json = excluded.policy_json`,
      )
      .run(JSON.stringify(next));
    return next;
  }

  updateProfile(roles?: MemberRole[], tags?: string[]): void {
    if (roles) {
      this.db
        .prepare(`UPDATE node_profile SET roles_json = ? WHERE id = 1`)
        .run(JSON.stringify(roles));
    }
    if (tags) {
      this.db
        .prepare(`UPDATE node_profile SET tags_json = ? WHERE id = 1`)
        .run(JSON.stringify(tags));
    }
  }

  shouldAutoAcceptOffer(
    workOrder: WorkOrder,
    leadPeerId: string,
    activeAssignments: number,
  ): boolean {
    const policy = this.getPolicy();
    if (policy.acceptWorkOrders !== "auto") return false;
    if (activeAssignments >= policy.maxConcurrent) return false;
    if (!this.leadIsTrusted(leadPeerId, policy)) return false;
    if (
      workOrder.kind === "shell" &&
      !policy.allowShellFromUntrusted &&
      !policy.trustedPeerIds.includes(leadPeerId)
    ) {
      return false;
    }
    return tagsMatch(workOrder.requiredTags, this.getTags());
  }

  leadIsTrusted(leadPeerId: string, policy = this.getPolicy()): boolean {
    if (policy.trustedPeerIds.includes(leadPeerId)) return true;
    return policy.trustLan;
  }

  private getTags(): string[] {
    const row = this.db
      .prepare(`SELECT tags_json FROM node_profile WHERE id = 1`)
      .get() as { tags_json: string } | undefined;
    if (!row) return [];
    return JSON.parse(row.tags_json) as string[];
  }
}

function tagsMatch(required: string[], have: string[]): boolean {
  if (required.length === 0) return true;
  return required.every((t) => have.includes(t));
}

export function kindAllowedForPeer(
  kind: WorkOrderKind,
  policy: MemberPolicy,
  leadPeerId: string,
): boolean {
  if (kind !== "shell") return true;
  if (policy.allowShellFromUntrusted) return true;
  return policy.trustedPeerIds.includes(leadPeerId);
}