#!/usr/bin/env node
import { createLibp2p } from "libp2p";
import { tcp } from "@libp2p/tcp";
import { noise } from "@libp2p/noise";
import { yamux } from "@libp2p/yamux";
import { identify } from "@libp2p/identify";
import { circuitRelayServer } from "@libp2p/circuit-relay-v2";

const port = Number(process.env.AIMA_RELAY_PORT ?? 4001);
const host = process.env.AIMA_RELAY_HOST ?? "0.0.0.0";

async function registerWithHub(
  hubUrl: string,
  peerId: string,
  multiaddr: string,
): Promise<void> {
  const base = hubUrl.replace(/\/$/, "");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = process.env.AIMA_HUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${base}/v1/relays/register`, {
    method: "POST",
    headers,
    body: JSON.stringify({ peerId, multiaddr }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`hub relay register failed: ${res.status} ${text}`);
  }
}

async function main(): Promise<void> {
  const node = await createLibp2p({
    addresses: { listen: [`/ip4/${host === "0.0.0.0" ? "0.0.0.0" : host}/tcp/${port}`] },
    transports: [tcp()],
    connectionEncrypters: [noise()],
    streamMuxers: [yamux()],
    services: {
      identify: identify(),
      circuitRelay: circuitRelayServer(),
    },
  });

  const peerId = node.peerId.toString();
  const listen = node.getMultiaddrs().map((a) => a.toString());
  console.error(`[aima-relay] peerId=${peerId}`);
  for (const addr of listen) {
    console.error(`[aima-relay] listen ${addr}`);
  }

  const advertiseHost = process.env.AIMA_RELAY_ADVERTISE_HOST?.trim();
  if (advertiseHost && listen.length > 0) {
    const dialable = listen
      .map((a) => a.replace("/ip4/0.0.0.0/", `/ip4/${advertiseHost}/`))
      .filter((a) => !a.includes("/127.0.0.1/"));
    console.error(`[aima-relay] advertise ${JSON.stringify(dialable)}`);
  }

  const hubUrl = process.env.AIMA_HUB_URL?.trim();
  if (hubUrl && listen.length > 0) {
    const pick =
      listen.find((a) => a.includes(`/tcp/${port}`)) ?? listen[0]!;
    const advertised = advertiseHost
      ? pick.replace("/ip4/0.0.0.0/", `/ip4/${advertiseHost}/`)
      : pick;
    try {
      await registerWithHub(hubUrl, peerId, advertised);
      console.error(`[aima-relay] registered with hub ${hubUrl}`);
    } catch (err) {
      console.error("[aima-relay] hub register failed", err);
    }
  }

  const shutdown = async () => {
    await node.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});