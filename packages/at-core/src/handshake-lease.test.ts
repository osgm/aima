import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HandshakeService } from "./handshake.js";

describe("HandshakeService leases", () => {
  it("consumes lead lease once", () => {
    const hs = new HandshakeService();
    const exp = new Date(Date.now() + 60_000).toISOString();
    hs.storeLeadLease("wo1", "peerB", "h1", exp);
    assert.equal(hs.consumeLeadLease("wo1", "peerB", "h1"), true);
    assert.equal(hs.consumeLeadLease("wo1", "peerB", "h1"), false);
  });

  it("member lease blocks duplicate work order", () => {
    const hs = new HandshakeService();
    const exp = new Date(Date.now() + 60_000).toISOString();
    assert.equal(hs.reserveMemberLease("wo1", "h1", exp), true);
    assert.equal(hs.reserveMemberLease("wo1", "h2", exp), false);
    assert.equal(hs.verifyMemberLease("wo1", "h1"), true);
    hs.releaseMemberLease("wo1");
    assert.equal(hs.verifyMemberLease("wo1", "h1"), false);
  });
});