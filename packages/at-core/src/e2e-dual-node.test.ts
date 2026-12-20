/**
 * 双节点 Mission 逻辑 E2E（无 libp2p）：Lead + Member 两库，模拟 offer → accept → complete → cancel。
 * CI：`npm run test:e2e --workspace=@aitama/core`
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { describe, it } from "node:test";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";
import type { MemberRole } from "./types.js";

const LEAD_PEER = "peer-lead-e2e";
const MEMBER_PEER = "peer-member-e2e";

function seedProfile(
  db: Database.Database,
  peerId: string,
  displayName: string,
  roles: MemberRole[] = ["implementer"],
): void {
  db.prepare(`DELETE FROM node_profile WHERE id = 1`).run();
  db.prepare(
    `INSERT INTO node_profile (id, peer_id, display_name, roles_json, tags_json)
     VALUES (1, ?, ?, ?, ?)`,
  ).run(peerId, displayName, JSON.stringify(roles), JSON.stringify([]));
}

function makePair(): { lead: MissionService; member: MissionService } {
  const leadDir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-e2e-lead-"));
  const memberDir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-e2e-member-"));
  const leadDb = openDatabase(leadDir);
  const memberDb = openDatabase(memberDir);
  seedProfile(leadDb, LEAD_PEER, "lead");
  seedProfile(memberDb, MEMBER_PEER, "member");
  return {
    lead: new MissionService(leadDb, leadDir),
    member: new MissionService(memberDb, memberDir),
  };
}

describe("e2e dual node (logical P2P)", () => {
  it("remote offer → accept → complete → result on Lead", () => {
    const { lead, member } = makePair();
    const mission = lead.startMission({
      intent: "dual e2e",
      acceptance: ["wo done"],
    });
    lead.applyPlan(mission.id, [
      {
        workOrderId: "wo-remote",
        title: "member task",
        kind: "code_edit",
        priority: 10,
      },
    ]);
    const packet = lead.prepareRemoteOffer("wo-remote", MEMBER_PEER);
    assert.equal(packet.workOrder.priority, 10);

    const inbound = member.receiveRemoteOffer(packet);
    assert.equal(inbound.status, "offered");
    member.acceptInboundOffer("wo-remote");
    const running = member.nextReadyWorkOrder(mission.id);
    assert.equal(running?.id, "wo-remote");

    const done = member.completeWorkOrder("wo-remote", {
      summary: "e2e ok",
      succeeded: true,
    });
    assert.equal(done.workOrder.status, "succeeded");

    const onLead = lead.applyRemoteResult(done.resultPacket);
    assert.equal(onLead.status, "succeeded");
    assert.equal(lead.countActiveAssignments(MEMBER_PEER), 0);
  });

  it("cancel on member DB frees slots (simulated P2P cancel)", () => {
    const { lead, member } = makePair();
    const mission = lead.startMission({ intent: "cancel e2e" });
    lead.applyPlan(mission.id, [
      { workOrderId: "a", title: "a", kind: "llm_only", priority: 1 },
      { workOrderId: "b", title: "b", kind: "llm_only", priority: 2 },
    ]);
    for (const id of ["a", "b"]) {
      const packet = lead.prepareRemoteOffer(id, MEMBER_PEER);
      member.receiveRemoteOffer(packet);
      member.acceptInboundOffer(id);
    }
    assert.equal(member.countActiveAssignments(MEMBER_PEER), 2);

    lead.cancelWorkOrder("b", { reason: "e2e" });
    member.applyRemoteCancel({
      missionId: mission.id,
      workOrderId: "b",
      reason: "e2e",
    });
    assert.equal(member.countActiveAssignments(MEMBER_PEER), 1);

    lead.cancelWorkOrder("a", { reason: "e2e" });
    member.applyRemoteCancel({
      missionId: mission.id,
      workOrderId: "a",
      reason: "e2e",
    });
    assert.equal(member.countActiveAssignments(MEMBER_PEER), 0);
    assert.equal(member.nextReadyWorkOrder(mission.id), null);
  });
});