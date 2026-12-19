import { v4 as uuidv4 } from "uuid";
import type {
  DispatchHandshakeAckPayload,
  DispatchHandshakePayload,
} from "./types.js";
import type { MemberPolicyService } from "./member-policy.js";
import type { MissionService } from "./mission-service.js";

const HANDSHAKE_TTL_MS = 5 * 60 * 1000;

export class HandshakeService {
  private readonly acks = new Map<string, DispatchHandshakeAckPayload>();
  private readonly waiters = new Map<
    string,
    (ack: DispatchHandshakeAckPayload) => void
  >();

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

  return {
    handshakeId: payload.handshakeId,
    peerId: memberPeerId,
    canAccept: true,
    reason: "policy_ok, capacity_ok",
    rejectCode: null,
  };
}