import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

  it("creates team and mirrors mission over wss", async () => {
    const store = new HubStore();
    const server = createHubServer(store, {
      publicHttpBase: "http://127.0.0.1:0",
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;
    const wsBase = `ws://127.0.0.1:${addr.port}`;

    const teamRes = await fetch(`${base}/v1/teams`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadPeerId: "lead-1", name: "demo" }),
    });
    assert.equal(teamRes.status, 201);
    const team = (await teamRes.json()) as {
      teamId: string;
      inviteCode: string;
    };

    const events: unknown[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(
        `${wsBase}/v1/teams/${encodeURIComponent(team.teamId)}/signal`,
      );
      ws.addEventListener("message", (ev) => {
        events.push(JSON.parse(String(ev.data)));
        if (
          events.some(
            (e) =>
              typeof e === "object" &&
              e !== null &&
              (e as { type?: string }).type === "mission.updated",
          )
        ) {
          ws.close();
          resolve();
        }
      });
      ws.addEventListener("error", reject);
      setTimeout(() => {
        ws.close();
        reject(new Error("wss timeout"));
      }, 5000);
      ws.addEventListener("open", () => {
        void fetch(`${base}/v1/missions/m-wss`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            missionId: "m-wss",
            leadPeerId: "lead-1",
            teamId: team.teamId,
            title: "t",
            intent: "i",
            planVersion: 1,
            state: "executing",
            updatedAt: new Date().toISOString(),
          }),
        });
      });
    });

    assert.ok(events.length >= 1);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("stores seed blob roundtrip", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-hub-blob-"));
    const store = new HubStore({ dataDir });
    const server = createHubServer(store);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;
    const cid = "sha256:abc";
    const put = await fetch(`${base}/v1/blobs/${encodeURIComponent(cid)}`, {
      method: "PUT",
      body: "hello-seed",
    });
    assert.equal(put.status, 200);
    const get = await fetch(`${base}/v1/blobs/${encodeURIComponent(cid)}`);
    assert.equal(get.status, 200);
    assert.equal(await get.text(), "hello-seed");
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("registers seed, locate, and blob roundtrip", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-hub-seed-"));
    const store = new HubStore({ dataDir });
    const server = createHubServer(store);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;
    const cid = "sha256:deadbeef";
    const reg = await fetch(`${base}/v1/seeds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cid,
        size: 4,
        peerId: "peer-test",
        kind: "artifact",
      }),
    });
    assert.equal(reg.status, 200);
    const locate = await fetch(
      `${base}/v1/seeds/${encodeURIComponent(cid)}/locate`,
    );
    assert.equal(locate.status, 200);
    const locBody = (await locate.json()) as {
      record: { cid: string } | null;
      hubHasBlob: boolean;
    };
    assert.equal(locBody.record?.cid, cid);
    assert.equal(locBody.hubHasBlob, false);
    const put = await fetch(`${base}/v1/blobs/${encodeURIComponent(cid)}`, {
      method: "PUT",
      body: "blob",
    });
    assert.equal(put.status, 200);
    const locate2 = await fetch(
      `${base}/v1/seeds/${encodeURIComponent(cid)}/locate`,
    );
    const loc2 = (await locate2.json()) as { hubHasBlob: boolean };
    assert.equal(loc2.hubHasBlob, true);
    const get = await fetch(`${base}/v1/blobs/${encodeURIComponent(cid)}`);
    assert.equal(await get.text(), "blob");
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("enqueues github webhook to integration inbox", async () => {
    const store = new HubStore();
    const server = createHubServer(store);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;
    const res = await fetch(`${base}/v1/webhooks/github`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "opened",
        issue: { title: "bug", html_url: "https://example.com/1" },
        repository: { full_name: "org/repo" },
      }),
    });
    assert.equal(res.status, 200);
    const inbox = await fetch(`${base}/v1/integrations/inbox`);
    const data = (await inbox.json()) as { items: unknown[] };
    assert.ok(data.items.length >= 1);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("enqueues gitlab webhook to integration inbox", async () => {
    const store = new HubStore();
    const server = createHubServer(store);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;
    const res = await fetch(`${base}/v1/webhooks/gitlab`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        object_kind: "issue",
        object_attributes: {
          title: "feat",
          url: "https://gitlab.example/p/-/issues/2",
          action: "open",
        },
        project: { path_with_namespace: "g/p" },
      }),
    });
    assert.equal(res.status, 200);
    const inbox = await fetch(`${base}/v1/integrations/inbox`);
    const data = (await inbox.json()) as { items: { source: string }[] };
    assert.ok(data.items.some((i) => i.source === "gitlab"));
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