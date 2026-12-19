import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";

describe("confirmRemoteOfferAccepted", () => {
  it("moves Lead work order from offered to accepted", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-test-"));
    const db = openDatabase(dir);
    const missions = new MissionService(db, dir);
    const lead = missions.getOrCreateNodeProfile("lead");
    const mission = missions.startMission({ intent: "test" });
    missions.applyPlan(mission.id, [
      { workOrderId: "wo1", title: "t", kind: "code_edit" },
    ]);
    const packet = missions.prepareRemoteOffer("wo1", "peer-remote");
    assert.equal(packet.workOrder.status, "offered");

    const updated = missions.confirmRemoteOfferAccepted("wo1", "peer-remote");
    assert.equal(updated.status, "accepted");
    assert.equal(updated.assigneePeerId, "peer-remote");
  });
});