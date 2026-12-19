import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { openDatabase } from "./db.js";
import { MemberPolicyService } from "./member-policy.js";

describe("MemberPolicyService", () => {
  it("getPolicy on empty db does not recurse", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-policy-"));
    const db = openDatabase(dir);
    const policy = new MemberPolicyService(db);
    const p = policy.getPolicy();
    assert.equal(p.maxConcurrent, 2);
    const again = policy.getPolicy();
    assert.equal(again.acceptWorkOrders, "manual");
    const remaining = policy.getEffectiveTokenRemaining();
    assert.equal(remaining, 100_000);
  });
});