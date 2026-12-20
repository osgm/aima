/**
 * 双节点 libp2p：offer → auto-accept → complete → result @ Lead
 * CI: npm run test:e2e:p2p --workspace=@aitama/mcp
 * 跳过: AIMA_SKIP_P2P_E2E=1
 * 超时: AIMA_P2P_E2E_TIMEOUT_MS=45000
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { createAimaCore } from "@aitama/core";
import { AimaNetwork } from "@aitama/network";
import { attachNetworkHandlers, notifyLeadOfResult } from "./network-runtime.js";
import {
  ensureLeadConnectedToMember,
  p2pE2eSkipped,
  waitFor,
} from "./p2p-test-helpers.js";

describe("e2e libp2p two nodes", { timeout: 120_000 }, () => {
  it("work order offer over libp2p", async (t) => {
    if (p2pE2eSkipped()) {
      t.skip("AIMA_SKIP_P2P_E2E set");
      return;
    }

    const leadDir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-p2p-lead-"));
    const memberDir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-p2p-mem-"));

    const leadCtx = createAimaCore({ dataDir: leadDir });
    const memberCtx = createAimaCore({ dataDir: memberDir });
    leadCtx.missions.getOrCreateNodeProfile("lead");
    memberCtx.missions.getOrCreateNodeProfile("member");

    memberCtx.policy.setPolicy({
      acceptWorkOrders: "auto",
      trustLan: true,
      trustedPeerIds: [],
    });

    const leadNet = new AimaNetwork(leadCtx, leadDir);
    const memberNet = new AimaNetwork(memberCtx, memberDir);
    attachNetworkHandlers(leadCtx, leadNet);
    attachNetworkHandlers(memberCtx, memberNet);

    const memberStart = await memberNet.start({ enableMdns: true });
    const memberPeerId = memberStart.peerId;
    await leadNet.start({ enableMdns: true });

    const how = await ensureLeadConnectedToMember(
      leadNet,
      memberNet,
      memberPeerId,
    );
    if (how === "dial") {
      console.error("[e2e-p2p] connected via direct dial fallback");
    }

    const mission = leadCtx.missions.startMission({ intent: "p2p e2e" });
    leadCtx.missions.applyPlan(mission.id, [
      { workOrderId: "wo-p2p", title: "remote", kind: "code_edit" },
    ]);
    const packet = leadCtx.missions.prepareRemoteOffer("wo-p2p", memberPeerId);
    await leadNet.send(memberPeerId, {
      type: "work_order_offer",
      payload: packet,
    });

    await waitFor(
      "member accepted offer",
      () =>
        memberCtx.missions.getWorkOrder("wo-p2p")?.status === "accepted",
      20_000,
    );

    const running = memberCtx.missions.nextReadyWorkOrder(mission.id);
    assert.equal(running?.id, "wo-p2p");
    const done = memberCtx.missions.completeWorkOrder("wo-p2p", {
      summary: "p2p ok",
      succeeded: true,
    });
    await notifyLeadOfResult(memberNet, memberCtx, done.resultPacket);

    await waitFor(
      "lead recorded result",
      () =>
        leadCtx.missions.getWorkOrder("wo-p2p")?.status === "succeeded",
      20_000,
    );

    await leadNet.stop();
    await memberNet.stop();
  });
});