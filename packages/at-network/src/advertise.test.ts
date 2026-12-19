import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveAdvertisedLibp2pAddrs } from "./advertise.js";

describe("resolveAdvertisedLibp2pAddrs", () => {
  it("replaces listen host with public host", () => {
    const out = resolveAdvertisedLibp2pAddrs(
      ["/ip4/0.0.0.0/tcp/51234/p2p/12D3Koo"],
      "203.0.113.10",
    );
    assert.deepEqual(out, ["/ip4/203.0.113.10/tcp/51234/p2p/12D3Koo"]);
  });

  it("skips loopback addresses", () => {
    const out = resolveAdvertisedLibp2pAddrs([
      "/ip4/127.0.0.1/tcp/51234/p2p/12D3Koo",
    ]);
    assert.equal(out.length, 0);
  });
});