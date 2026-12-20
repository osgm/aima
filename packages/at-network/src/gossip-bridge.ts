import type { AimaNetwork } from "./aima-network.js";
import { AIMA_GOSSIP_TOPICS } from "./gossip-topics.js";

export function gossipEnabledFromEnv(): boolean {
  const raw = process.env.AIMA_GOSSIP?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

export type GossipBridge = {
  enabled: boolean;
  publishCapability(): Promise<void>;
  publishMissionSummary(payload: unknown): Promise<void>;
  stop(): Promise<void>;
};

/** GossipSub 占位：未启用时 no-op；启用时打日志提示后续版本接线。 */
export function createGossipBridge(network: AimaNetwork): GossipBridge {
  const enabled = gossipEnabledFromEnv() && network.isRunning();
  return {
    enabled,
    async publishCapability() {
      if (!enabled) return;
      console.error(
        `[aima-gossip] capability publish pending GossipSub (${AIMA_GOSSIP_TOPICS.CAPABILITY})`,
      );
    },
    async publishMissionSummary(payload: unknown) {
      if (!enabled) return;
      if (
        payload &&
        typeof payload === "object" &&
        "missionId" in payload &&
        network.isRunning()
      ) {
        await network.fanoutMissionSummary(
          payload as import("./messages.js").MissionSummaryPayload,
        );
        return;
      }
      console.error(
        `[aima-gossip] mission summary pending GossipSub (${AIMA_GOSSIP_TOPICS.MISSION_SUMMARY})`,
      );
    },
    async stop() {
      /* noop */
    },
  };
}