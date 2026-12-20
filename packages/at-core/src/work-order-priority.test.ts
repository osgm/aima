import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";
import { sortWorkOrdersForQueue } from "./work-order-queue.js";
import type { WorkOrder } from "./types.js";

describe("work order priority", () => {
  it("sortWorkOrdersForQueue prefers higher priority", () => {
    const base = {
      missionId: "m",
      title: "t",
      kind: "code_edit" as const,
      assignedRole: null,
      assigneePeerId: null,
      deps: [] as string[],
      requiredTags: [] as string[],
      estTokens: null,
      status: "planned" as const,
      resultSummary: null,
      branch: null,
      lastProgressAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const orders: WorkOrder[] = [
      { ...base, id: "low", priority: 0 },
      { ...base, id: "high", priority: 10 },
    ];
    assert.deepEqual(
      sortWorkOrdersForQueue(orders).map((o) => o.id),
      ["high", "low"],
    );
  });

  it("nextReadyWorkOrder picks highest priority accepted", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-pri-"));
    const db = openDatabase(dir);
    const missions = new MissionService(db, dir);
    missions.getOrCreateNodeProfile("solo");
    const mission = missions.startMission({ intent: "prio" });
    missions.applyPlan(mission.id, [
      {
        workOrderId: "low",
        title: "low",
        kind: "code_edit",
        priority: 0,
      },
      {
        workOrderId: "high",
        title: "high",
        kind: "code_edit",
        priority: 50,
      },
    ]);
    missions.dispatchLocal(mission.id);
    const next = missions.nextReadyWorkOrder(mission.id);
    assert.equal(next?.id, "high");
  });
});