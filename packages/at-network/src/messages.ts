import type {
  WorkOrderOfferPacket,
  WorkOrderResultPacket,
} from "@aima/core";
import type { MemberRole } from "@aima/core";

export const AIMA_PROTOCOL_ID = "/aima/1.0.0";

export interface PresencePayload {
  peerId: string;
  displayName: string;
  roles: MemberRole[];
  tags: string[];
  teamIds: string[];
  /** 本机对外 IPv4（用于同网段判断） */
  hostIps?: string[];
}

/** M2 Gossip：成员负载与接单意愿（周期性广播） */
export interface CapabilityPayload {
  peerId: string;
  maxConcurrent: number;
  activeCount: number;
  tokenRemaining: number;
  acceptWorkOrders: "manual" | "auto";
}

export type AimaWireMessage =
  | { type: "presence"; payload: PresencePayload }
  | { type: "capability"; payload: CapabilityPayload }
  | { type: "work_order_offer"; payload: WorkOrderOfferPacket }
  | {
      type: "work_order_offer_response";
      payload: { workOrderId: string; accepted: boolean };
    }
  | { type: "work_order_result"; payload: WorkOrderResultPacket };

export type PeerReach = "lan" | "internet";

export interface RemotePeerView extends PresencePayload {
  online: boolean;
  lastSeen: string;
  maxConcurrent?: number;
  activeCount?: number;
  tokenRemaining?: number;
  acceptWorkOrders?: "manual" | "auto";
  reach?: PeerReach;
  sameSubnet?: boolean;
  linkQuality?: number;
  remoteIp?: string | null;
  lastRttMs?: number;
  discoveredVia?: "mdns" | "dial";
}