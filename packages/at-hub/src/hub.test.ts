import assert from "node:assert/strict";
import { describe, it } from "node:test";
import http from "node:http";
import { createHubServer } from "./server.js";
import { HubStore } from "./store.js";

describe("aima hub", () => {
  it("registers presence and lists peers", async () => {
    const store = new HubStore();
    const server = createHubServer(store);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;

    const put = await fetch(`${base}/v1/presence`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        peerId: "peer-a",
        teamIds: ["team-1"],
        addrs: { libp2p: ["/ip4/1.2.3.4/tcp/4001/p2p/peer-a"] },
      }),
    });
    assert.equal(put.status, 200);
    const data = (await put.json()) as { peers: unknown[] };
    assert.equal(data.peers.length, 0);

    const putB = await fetch(`${base}/v1/presence`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        peerId: "peer-b",
        teamIds: ["team-1"],
      }),
    });
    assert.equal(putB.status, 200);
    const dataB = (await putB.json()) as {
      peers: { peerId: string }[];
    };
    assert.ok(dataB.peers.some((p) => p.peerId === "peer-a"));

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("stores mission snapshot", async () => {
    const store = new HubStore();
    const server = createHubServer(store);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;
    const missionId = "m-123";
    const put = await fetch(`${base}/v1/missions/${missionId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        missionId,
        leadPeerId: "peer-lead",
        title: "t",
        intent: "i",
        planVersion: 1,
        state: "executing",
        updatedAt: new Date().toISOString(),
      }),
    });
    assert.equal(put.status, 200);
    const get = await fetch(`${base}/v1/missions/${missionId}`);
    const snap = (await get.json()) as { missionId: string };
    assert.equal(snap.missionId, missionId);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("rejects when bearer token mismatch", async () => {
    const store = new HubStore();
    const server = createHubServer(store, { authToken: "secret" });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;

    const res = await fetch(`${base}/v1/presence`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peerId: "x" }),
    });
    assert.equal(res.status, 401);

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });
});