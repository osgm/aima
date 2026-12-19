#!/usr/bin/env node
import { createHubServer } from "./server.js";
import { HubStore } from "./store.js";

const port = Number(process.env.AIMA_HUB_PORT ?? process.env.PORT ?? 8787);
const host = process.env.AIMA_HUB_HOST ?? "0.0.0.0";

const dataDir = process.env.AIMA_HUB_DATA_DIR?.trim();
const store = new HubStore({ dataDir: dataDir || undefined });

const relayMulti = process.env.AIMA_RELAY_MULTIADDR?.trim();
const relayPeer = process.env.AIMA_RELAY_PEER_ID?.trim();
if (relayMulti && relayPeer) {
  store.seedRelay(relayPeer, relayMulti);
}

const authToken = process.env.AIMA_HUB_TOKEN?.trim() || null;
const server = createHubServer(store, { authToken });
server.listen(port, host, () => {
  console.error(
    `[aima-hub] listening http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${port}`,
  );
});