import type { AimaNetwork } from "./aima-network.js";
import type { MissionSummaryPayload } from "./messages.js";
import { gossipEnabledFromEnv } from "./gossip-env.js";

export { gossipEnabledFromEnv } from "./gossip-env.js";

export type GossipBridge = {
  enabled: boolean;
  publishCapability(): Promise<void>;
  publishMissionSummary(payload: unknown): Promise<void>;
  stop(): Promise<void>;
};

/** GossipSub：`AIMA_GOSSIP=1` 时用 pubsub；否则 no-op / 退回单播 fanout。 */
export function createGossipBridge(network: AimaNetwork): GossipBridge {
  const enabled = gossipEnabledFromEnv() && network.isRunning();
  return {
    enabled,
    async publishCapability() {
      if (!enabled) return;
      await network.publishGossipCapability();
    },
    async publishMissionSummary(payload: unknown) {
      if (!enabled) return;
      if (
        !payload ||
        typeof payload !== "object" ||
        !("missionId" in payload) ||
        !network.isRunning()
      ) {
        return;
      }
      const summary = payload as MissionSummaryPayload;
      if (network.isGossipSubActive()) {
        await network.publishGossipMissionSummary(summary);
        return;
      }
      await network.fanoutMissionSummary(summary);
    },
    async stop() {
      await network.stopGossipSub();
    },
  };
}