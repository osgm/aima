import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { createAimaCore } from "./index.js";

describe("syncFromHubSnapshot", () => {
  it("imports mission and work orders from hub", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-hub-sync-"));
    const ctx = createAimaCore({ dataDir: dir });
    const out = ctx.missions.syncFromHubSnapshot({
      missionId: "m-hub-1",
      leadPeerId: "lead",
      title: "from hub",
      intent: "sync test",
      planVersion: 2,
      state: "executing",
      updatedAt: new Date().toISOString(),
      workOrders: [
        {
          id: "wo-1",
          title: "task",
          status: "planned",
          assigneePeerId: null,
          kind: "code_edit",
        },
      ],
    });
    assert.equal(out.mission.id, "m-hub-1");
    assert.equal(out.workOrdersSynced, 1);
    assert.equal(ctx.missions.getWorkOrder("wo-1")?.title, "task");
  });
});