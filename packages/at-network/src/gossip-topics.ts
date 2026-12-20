/** libp2p GossipSub 主题（H2.4+ 启用 `AIMA_GOSSIP=1`） */
export const AIMA_GOSSIP_TOPICS = {
  CAPABILITY: "aima/capability/v1",
  MISSION_SUMMARY: "aima/mission/summary/v1",
} as const;

export type AimaGossipTopic =
  (typeof AIMA_GOSSIP_TOPICS)[keyof typeof AIMA_GOSSIP_TOPICS];