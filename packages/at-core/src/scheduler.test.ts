import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkOrder } from "./types.js";
import {
  pickPeerForWorkOrder,
  planAutoDispatch,
  scorePeerForWorkOrder,
  type SchedulerPeer,
} from "./scheduler.js";
import { DEFAULT_DISPATCH_NETWORK } from "./dispatch-options.js";
import type { MemberPolicy } from "./member-policy.js";

const basePolicy: MemberPolicy = {
  acceptWorkOrders: "auto",
  maxConcurrent: 2,
  tokenBudgetPerHour: 50_000,
  trustLan: true,
  trustedPeerIds: [],
  allowShellFromUntrusted: false,
  enableInternetDispatch: false,
};

function wo(partial: Partial<WorkOrder> & Pick<WorkOrder, "id">): WorkOrder {
  return {
    id: partial.id,
    missionId: "m1",
    title: partial.title ?? partial.id,
    kind: partial.kind ?? "code_edit",
    assignedRole: partial.assignedRole ?? "implementer",
    assigneePeerId: partial.assigneePeerId ?? null,
    deps: partial.deps ?? [],
    requiredTags: partial.requiredTags ?? [],
    estTokens: partial.estTokens ?? null,
    priority: partial.priority ?? 0,
    status: partial.status ?? "planned",
    resultSummary: null,
    branch: null,
    lastProgressAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function peer(partial: Partial<SchedulerPeer> & Pick<SchedulerPeer, "peerId">): SchedulerPeer {
  return {
    peerId: partial.peerId,
    displayName: partial.displayName ?? partial.peerId,
    roles: partial.roles ?? ["implementer"],
    tags: partial.tags ?? ["typescript"],
    teamIds: partial.teamIds ?? [],
    online: partial.online ?? true,
    connected: partial.connected ?? true,
    maxConcurrent: partial.maxConcurrent ?? 2,
    activeCount: partial.activeCount ?? 0,
    tokenRemaining: partial.tokenRemaining ?? 50_000,
    acceptWorkOrders: partial.acceptWorkOrders ?? "auto",
    reach: partial.reach ?? "lan",
    sameSubnet: partial.sameSubnet ?? true,
    linkQuality: partial.linkQuality ?? 90,
  };
}

describe("scorePeerForWorkOrder", () => {
  it("returns null when peer is at capacity", () => {
    const score = scorePeerForWorkOrder(
      peer({ peerId: "p1", activeCount: 2, maxConcurrent: 2 }),
      wo({ id: "wo1" }),
      basePolicy,
      "local",
    );
    assert.equal(score, null);
  });

  it("returns null for remote shell without trust", () => {
    const score = scorePeerForWorkOrder(
      peer({ peerId: "remote", reach: "lan" }),
      wo({ id: "wo1", kind: "shell" }),
      basePolicy,
      "local",
    );
    assert.equal(score, null);
  });
});

describe("pickPeerForWorkOrder", () => {
  it("prefers same-subnet LAN over internet when enableInternet is false", () => {
    const local = "local";
    const pick = pickPeerForWorkOrder(
      wo({ id: "wo1" }),
      [
        peer({ peerId: local }),
        peer({
          peerId: "wan",
          reach: "internet",
          sameSubnet: false,
          linkQuality: 99,
        }),
      ],
      local,
      basePolicy,
      { enableInternet: false },
    );
    assert.ok(pick);
    assert.equal(pick.peerId, local);
    assert.equal(pick.tier, "lan_same_subnet");
  });

  it("can pick internet peer when enableInternet is true and local is saturated", () => {
    const local = "local";
    const pick = pickPeerForWorkOrder(
      wo({ id: "wo1", requiredTags: ["rust"] }),
      [
        peer({ peerId: local, tags: ["typescript"], activeCount: 2, maxConcurrent: 2 }),
        peer({
          peerId: "wan",
          tags: ["rust"],
          reach: "internet",
          sameSubnet: false,
          linkQuality: 80,
        }),
      ],
      local,
      basePolicy,
      { enableInternet: true },
    );
    assert.ok(pick);
    assert.equal(pick.peerId, "wan");
    assert.equal(pick.tier, "internet");
  });
});

describe("planAutoDispatch", () => {
  it("skips work orders with unsatisfied deps", () => {
    const local = "local";
    const orders = [
      wo({ id: "wo2", deps: ["wo1"] }),
      wo({ id: "wo1" }),
    ];
    const choices = planAutoDispatch(
      orders,
      [peer({ peerId: local })],
      local,
      basePolicy,
      (w) => (w.id === "wo1" ? true : false),
      DEFAULT_DISPATCH_NETWORK,
    );
    assert.equal(choices.length, 1);
    assert.equal(choices[0]?.workOrderId, "wo1");
  });
});