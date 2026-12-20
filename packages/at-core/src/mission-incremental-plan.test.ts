import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { AimaError } from "./errors.js";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";

describe("incremental apply_plan", () => {
  it("adds new work orders after initial plan", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-inc-"));
    const missions = new MissionService(openDatabase(dir), dir);
    const m = missions.startMission({ intent: "inc" });
    missions.applyPlan(m.id, [
      { workOrderId: "a", title: "a", kind: "code_edit", priority: 1 },
    ]);
    const out = missions.applyPlan(m.id, [
      { workOrderId: "b", title: "b", kind: "code_edit", priority: 9 },
    ]);
    assert.equal(out.workOrders.length, 2);
    assert.equal(missions.getWorkOrder("b")?.priority, 9);
  });

  it("patches planned work order priority", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-inc-"));
    const missions = new MissionService(openDatabase(dir), dir);
    const m = missions.startMission({ intent: "patch" });
    missions.applyPlan(m.id, [
      { workOrderId: "a", title: "a", kind: "code_edit", priority: 1 },
    ]);
    missions.applyPlan(m.id, [
      {
        workOrderId: "a",
        title: "a renamed",
        kind: "code_edit",
        priority: 50,
      },
    ]);
    const wo = missions.getWorkOrder("a")!;
    assert.equal(wo.priority, 50);
    assert.equal(wo.title, "a renamed");
  });

  it("rejects patch when work order is accepted", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-inc-"));
    const missions = new MissionService(openDatabase(dir), dir);
    const m = missions.startMission({ intent: "x" });
    missions.applyPlan(m.id, [
      { workOrderId: "a", title: "a", kind: "code_edit" },
    ]);
    missions.dispatchLocal(m.id);
    assert.throws(
      () =>
        missions.applyPlan(m.id, [
          { workOrderId: "a", title: "nope", kind: "code_edit" },
        ]),
      (e: unknown) => e instanceof AimaError && e.code === "work_order_immutable",
    );
  });
});