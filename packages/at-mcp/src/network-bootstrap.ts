import type { AimaContext } from "@aitama/core";
import type { AimaNetwork, AimaNetworkStartOptions } from "@aitama/network";
import { attachNetworkHandlers } from "./network-runtime.js";

export function resolveNetworkEnv(): AimaNetworkStartOptions & { autoJoin: boolean } {
  const hubUrl = process.env.AIMA_HUB_URL?.trim();
  const autoRaw = process.env.AIMA_AUTO_JOIN_NETWORK?.trim().toLowerCase();
  let autoJoin = Boolean(hubUrl);
  if (autoRaw === "0" || autoRaw === "false" || autoRaw === "no") {
    autoJoin = false;
  }
  if (autoRaw === "1" || autoRaw === "true" || autoRaw === "yes") {
    autoJoin = true;
  }
  const mdnsEnv = process.env.AIMA_ENABLE_MDNS?.trim().toLowerCase();
  const enableMdns = mdnsEnv !== "0" && mdnsEnv !== "false";

  return {
    autoJoin,
    hubUrl,
    enableMdns,
  };
}

export async function ensureAimaNetwork(
  ctx: AimaContext,
  network: AimaNetwork | null,
  createNetwork: () => AimaNetwork,
  options: AimaNetworkStartOptions,
): Promise<{ network: AimaNetwork; started: boolean; info?: Record<string, unknown> }> {
  let net = network;
  if (!net) {
    net = createNetwork();
    attachNetworkHandlers(ctx, net);
  }
  if (net.isRunning()) {
    return { network: net, started: false };
  }
  const info = await net.start(options);
  return { network: net, started: true, info: info as Record<string, unknown> };
}