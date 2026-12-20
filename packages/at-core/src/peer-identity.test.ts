import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildAtAuthCanonical,
  loadOrCreateAtIdentity,
  verifyAtAuthSignature,
} from "./peer-identity.js";

describe("peer-identity", () => {
  it("creates stable signer and verifies canonical", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-id-"));
    const a = loadOrCreateAtIdentity(dir);
    const b = loadOrCreateAtIdentity(dir);
    assert.equal(a.publicKeyB64, b.publicKeyB64);
    const canonical = buildAtAuthCanonical(
      "PUT",
      "/v1/presence",
      1_700_000_000,
      '{"peerId":"x"}',
    );
    const sig = a.signUtf8(canonical);
    assert.ok(
      verifyAtAuthSignature(a.publicKeyPem, canonical, sig),
    );
    assert.ok(
      !verifyAtAuthSignature(a.publicKeyPem, canonical + "x", sig),
    );
  });
});