import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkOrder } from "./types.js";
import { depsSatisfied, hasCycle } from "./mission-service.js";

function wo(
  partial: Partial<WorkOrder> & Pick<WorkOrder, "id" | "status">,
): WorkOrder {
  return {
    id: partial.id,
    missionId: "m1",
    title: partial.title ?? partial.id,
    kind: partial.kind ?? "code_edit",
    assignedRole: null,
    assigneePeerId: null,
    deps: partial.deps ?? [],
    requiredTags: [],
    estTokens: null,
    priority: partial.priority ?? 0,
    status: partial.status,
    resultSummary: null,
    branch: null,
    lastProgressAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("depsSatisfied", () => {
  it("requires all deps succeeded", () => {
    const orders = [
      wo({ id: "a", status: "succeeded" }),
      wo({ id: "b", status: "planned", deps: ["a"] }),
    ];
    assert.equal(depsSatisfied(orders[1]!, orders), true);
    orders[0]!.status = "running";
    assert.equal(depsSatisfied(orders[1]!, orders), false);
  });
});

describe("hasCycle", () => {
  it("detects dependency cycle", () => {
    const orders = [
      wo({ id: "a", status: "planned", deps: ["b"] }),
      wo({ id: "b", status: "planned", deps: ["a"] }),
    ];
    assert.equal(hasCycle(orders), true);
  });

  it("accepts DAG", () => {
    const orders = [
      wo({ id: "a", status: "planned" }),
      wo({ id: "b", status: "planned", deps: ["a"] }),
    ];
    assert.equal(hasCycle(orders), false);
  });
});