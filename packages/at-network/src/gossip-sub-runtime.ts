import { gossipsub, type GossipSub } from "@libp2p/gossipsub";
import type { Libp2p } from "libp2p";
import { fromString, toString } from "uint8arrays";
import { AIMA_GOSSIP_TOPICS } from "./gossip-topics.js";
import type { AimaWireMessage } from "./messages.js";

export type GossipIncomingHandler = (
  msg: AimaWireMessage,
  fromPeerId: string,
) => void;

export function createGossipsubService() {
  return gossipsub({
    allowPublishToZeroTopicPeers: true,
    emitSelf: false,
  });
}

export async function setupGossipSubscriptions(
  libp2p: Libp2p,
  onGossip: GossipIncomingHandler,
): Promise<() => Promise<void>> {
  const pubsub = libp2p.services.pubsub as GossipSub | undefined;
  if (!pubsub) {
    throw new Error("libp2p pubsub (gossipsub) not configured");
  }

  const topics = [
    AIMA_GOSSIP_TOPICS.CAPABILITY,
    AIMA_GOSSIP_TOPICS.MISSION_SUMMARY,
  ];
  for (const topic of topics) {
    await pubsub.subscribe(topic);
  }

  const onMessage = (evt: CustomEvent<{ topic: string; data: Uint8Array }>) => {
    try {
      const wire = JSON.parse(toString(evt.detail.data)) as AimaWireMessage;
      if (wire.type === "capability" && wire.payload.peerId) {
        onGossip(wire, wire.payload.peerId);
        return;
      }
      if (wire.type === "mission_summary" && wire.payload.leadPeerId) {
        onGossip(wire, wire.payload.leadPeerId);
      }
    } catch {
      /* malformed gossip frame */
    }
  };

  pubsub.addEventListener("message", onMessage as EventListener);

  return async () => {
    pubsub.removeEventListener("message", onMessage as EventListener);
    for (const topic of topics) {
      try {
        pubsub.unsubscribe(topic);
      } catch {
        /* ignore */
      }
    }
  };
}

export async function gossipPublish(
  libp2p: Libp2p,
  topic: string,
  message: AimaWireMessage,
): Promise<void> {
  const pubsub = libp2p.services.pubsub as GossipSub | undefined;
  if (!pubsub) {
    throw new Error("pubsub not configured");
  }
  await pubsub.publish(topic, fromString(JSON.stringify(message)));
}