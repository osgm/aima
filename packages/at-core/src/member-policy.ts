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
  /** P3：本小时已消耗（持久化在 policy_json） */
  tokenUsedInPeriod?: number;
  tokenPeriodStart?: string;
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
      this.db
        .prepare(
          `INSERT INTO member_policy (id, policy_json) VALUES (1, ?)`,
        )
        .run(JSON.stringify(DEFAULT_POLICY));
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
    if (!this.peerMayRunShell(leadPeerId) && workOrder.kind === "shell") {
      return false;
    }
    if (
      workOrder.assignedRole &&
      !this.getRoles().includes(workOrder.assignedRole)
    ) {
      return false;
    }
    if (
      workOrder.estTokens != null &&
      this.getEffectiveTokenRemaining() < workOrder.estTokens
    ) {
      return false;
    }
    return tagsMatch(workOrder.requiredTags, this.getTags());
  }

  peerMayRunShell(leadPeerId: string): boolean {
    const policy = this.getPolicy();
    return kindAllowedForPeer("shell", policy, leadPeerId);
  }

  getEffectiveTokenRemaining(): number {
    const policy = this.resetTokenPeriodIfNeeded();
    const used = policy.tokenUsedInPeriod ?? 0;
    return Math.max(0, policy.tokenBudgetPerHour - used);
  }

  consumeTokens(amount: number): void {
    if (amount <= 0) return;
    const policy = this.resetTokenPeriodIfNeeded();
    const used = (policy.tokenUsedInPeriod ?? 0) + amount;
    this.persistTokenState(used, policy.tokenPeriodStart!);
  }

  private resetTokenPeriodIfNeeded(): MemberPolicy {
    const policy = this.getPolicy();
    const now = Date.now();
    const start = policy.tokenPeriodStart
      ? new Date(policy.tokenPeriodStart).getTime()
      : 0;
    if (!start || now - start > 3_600_000) {
      const iso = new Date().toISOString();
      this.persistTokenState(0, iso);
      return { ...this.getPolicy(), tokenUsedInPeriod: 0, tokenPeriodStart: iso };
    }
    return policy;
  }

  private persistTokenState(used: number, periodStart: string): void {
    const base = this.getPolicy();
    this.db
      .prepare(
        `INSERT INTO member_policy (id, policy_json) VALUES (1, ?)
         ON CONFLICT(id) DO UPDATE SET policy_json = excluded.policy_json`,
      )
      .run(
        JSON.stringify({
          ...base,
          tokenUsedInPeriod: used,
          tokenPeriodStart: periodStart,
        }),
      );
  }

  private getRoles(): MemberRole[] {
    const row = this.db
      .prepare(`SELECT roles_json FROM node_profile WHERE id = 1`)
      .get() as { roles_json: string } | undefined;
    if (!row) return [];
    return JSON.parse(row.roles_json) as MemberRole[];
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