import { v4 as uuidv4 } from "uuid";
import type {
  DispatchHandshakeAckPayload,
  DispatchHandshakePayload,
} from "./types.js";
import { kindAllowedForPeer, type MemberPolicyService } from "./member-policy.js";
import type { MissionService } from "./mission-service.js";

const HANDSHAKE_TTL_MS = 5 * 60 * 1000;

type LeadOfferLease = {
  workOrderId: string;
  peerId: string;
  handshakeId: string;
  expiresAt: number;
};

type MemberOfferLease = {
  handshakeId: string;
  expiresAt: number;
};

export class HandshakeService {
  private readonly acks = new Map<string, DispatchHandshakeAckPayload>();
  private readonly waiters = new Map<
    string,
    (ack: DispatchHandshakeAckPayload) => void
  >();
  private readonly leadLeases = new Map<string, LeadOfferLease>();
  private readonly memberLeases = new Map<string, MemberOfferLease>();

  recordAck(ack: DispatchHandshakeAckPayload): void {
    this.acks.set(ack.handshakeId, ack);
    const resolve = this.waiters.get(ack.handshakeId);
    if (resolve) {
      this.waiters.delete(ack.handshakeId);
      resolve(ack);
    }
  }

  async waitForAck(
    handshakeId: string,
    timeoutMs = 12_000,
  ): Promise<DispatchHandshakeAckPayload | null> {
    const cached = this.acks.get(handshakeId);
    if (cached) return cached;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.delete(handshakeId);
        resolve(this.acks.get(handshakeId) ?? null);
      }, timeoutMs);
      this.waiters.set(handshakeId, (ack) => {
        clearTimeout(timer);
        resolve(ack);
      });
    });
  }

  /** Lead：握手成功后占用 offer 槽位直至过期或正式 offer */
  storeLeadLease(
    workOrderId: string,
    peerId: string,
    handshakeId: string,
    expiresAtIso: string,
  ): void {
    const key = `${workOrderId}:${peerId}`;
    this.leadLeases.set(key, {
      workOrderId,
      peerId,
      handshakeId,
      expiresAt: new Date(expiresAtIso).getTime(),
    });
  }

  consumeLeadLease(
    workOrderId: string,
    peerId: string,
    handshakeId: string,
  ): boolean {
    const key = `${workOrderId}:${peerId}`;
    const lease = this.leadLeases.get(key);
    if (!lease) return false;
    if (Date.now() > lease.expiresAt) {
      this.leadLeases.delete(key);
      return false;
    }
    if (lease.handshakeId !== handshakeId) return false;
    this.leadLeases.delete(key);
    return true;
  }

  /** 成员：同一工单同时仅保留一条有效握手租约 */
  reserveMemberLease(
    workOrderId: string,
    handshakeId: string,
    expiresAtIso: string,
  ): boolean {
    const exp = new Date(expiresAtIso).getTime();
    const cur = this.memberLeases.get(workOrderId);
    if (cur && Date.now() < cur.expiresAt && cur.handshakeId !== handshakeId) {
      return false;
    }
    this.memberLeases.set(workOrderId, { handshakeId, expiresAt: exp });
    return true;
  }

  verifyMemberLease(workOrderId: string, handshakeId: string): boolean {
    const cur = this.memberLeases.get(workOrderId);
    if (!cur) return false;
    if (Date.now() > cur.expiresAt) {
      this.memberLeases.delete(workOrderId);
      return false;
    }
    return cur.handshakeId === handshakeId;
  }

  releaseMemberLease(workOrderId: string): void {
    this.memberLeases.delete(workOrderId);
  }

  createHandshakePayload(
    missionId: string,
    workOrderId: string,
    fields: Omit<
      DispatchHandshakePayload,
      "handshakeId" | "expiresAt" | "missionId" | "workOrderId"
    >,
  ): DispatchHandshakePayload {
    return {
      handshakeId: uuidv4(),
      missionId,
      workOrderId,
      ...fields,
      expiresAt: new Date(Date.now() + HANDSHAKE_TTL_MS).toISOString(),
    };
  }
}

export function evaluateDispatchHandshake(
  missions: MissionService,
  policy: MemberPolicyService,
  payload: DispatchHandshakePayload,
  memberPeerId: string,
): DispatchHandshakeAckPayload {
  const expired = Date.now() > new Date(payload.expiresAt).getTime();
  const active = missions.countActiveAssignments(memberPeerId);
  const pol = policy.getPolicy();
  const profile = missions.getOrCreateNodeProfile();

  const reject = (
    rejectCode: string,
    reason: string,
  ): DispatchHandshakeAckPayload => ({
    handshakeId: payload.handshakeId,
    peerId: memberPeerId,
    canAccept: false,
    reason,
    rejectCode,
  });

  if (expired) {
    return reject("handshake_expired", "握手已过期");
  }
  if (pol.acceptWorkOrders === "manual") {
    return reject("policy_manual", "成员为手动接单模式");
  }
  if (!policy.leadIsTrusted(payload.leadPeerId, pol)) {
    return reject("lead_untrusted", "Lead 不在信任范围");
  }
  if (active >= pol.maxConcurrent) {
    return reject("capacity_full", "并发已满");
  }
  if (
    payload.estTokens != null &&
    policy.getEffectiveTokenRemaining() < payload.estTokens
  ) {
    return reject("tokens_low", "本机 Token 预算不足");
  }
  if (
    payload.assignedRole &&
    !profile.roles.includes(payload.assignedRole)
  ) {
    return reject("role_mismatch", `缺少角色 ${payload.assignedRole}`);
  }
  for (const tag of payload.requiredTags) {
    if (!profile.tags.includes(tag)) {
      return reject("tags_mismatch", `缺少标签 ${tag}`);
    }
  }
  if (payload.kind === "shell" && !policy.peerMayRunShell(payload.leadPeerId)) {
    return reject("shell_denied", "不允许来自该 Lead 的 shell 工单");
  }
  if (!kindAllowedForPeer(payload.kind, pol, payload.leadPeerId)) {
    return reject("kind_denied", `不允许工单类型 ${payload.kind}`);
  }

  return {
    handshakeId: payload.handshakeId,
    peerId: memberPeerId,
    canAccept: true,
    reason: "policy_ok, capacity_ok",
    rejectCode: null,
  };
}