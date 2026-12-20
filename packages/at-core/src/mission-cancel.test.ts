import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";

describe("cancelWorkOrder", () => {
  it("releases activeCount for offered remote assignment", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-cancel-"));
    const db = openDatabase(dir);
    const missions = new MissionService(db, dir);
    const lead = missions.getOrCreateNodeProfile("lead");
    const mission = missions.startMission({ intent: "cancel test" });
    missions.applyPlan(mission.id, [
      { workOrderId: "wo1", title: "t", kind: "code_edit" },
    ]);
    missions.prepareRemoteOffer("wo1", "peer-remote");
    assert.equal(missions.countActiveAssignments("peer-remote"), 1);

    const out = missions.cancelWorkOrder("wo1", { reason: "smoke done" });
    assert.equal(out.workOrder.status, "cancelled");
    assert.equal(missions.countActiveAssignments("peer-remote"), 0);
    assert.equal(out.notifyPeerId, "peer-remote");
  });

  it("allows assignee to cancel accepted local work", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-cancel-"));
    const db = openDatabase(dir);
    const missions = new MissionService(db, dir);
    const node = missions.getOrCreateNodeProfile("solo");
    const mission = missions.startMission({ intent: "self cancel" });
    missions.applyPlan(mission.id, [
      { workOrderId: "wo1", title: "t", kind: "code_edit" },
    ]);
    missions.dispatchLocal(mission.id);
    const next = missions.nextReadyWorkOrder(mission.id);
    assert.ok(next);

    const out = missions.cancelWorkOrder("wo1", { reason: "abort" });
    assert.equal(out.workOrder.status, "cancelled");
    assert.equal(missions.countActiveAssignments(node.peerId), 0);
  });
});