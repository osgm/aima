import type {
  DispatchHandshakeAckPayload,
  DispatchHandshakePayload,
  WorkOrderOfferPacket,
  WorkOrderResultPacket,
} from "@aitama/core";
import type { MemberRole } from "@aitama/core";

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

export interface TeamSnapshotPayload {
  id: string;
  name: string;
  inviteCode: string;
  createdAt: string;
  designatedLeadMode?: boolean;
  leadPeerIds?: string[];
  createdByPeerId?: string;
}

export interface TeamMemberJoinPayload {
  teamId: string;
  peerId: string;
  displayName: string;
  joinedAt: string;
}

export type AimaWireMessage =
  | { type: "presence"; payload: PresencePayload }
  | { type: "capability"; payload: CapabilityPayload }
  | { type: "team_announce"; payload: { team: TeamSnapshotPayload } }
  | {
      type: "team_sync";
      payload: {
        teams: TeamSnapshotPayload[];
        members: TeamMemberJoinPayload[];
      };
    }
  | { type: "team_member_join"; payload: TeamMemberJoinPayload }
  | { type: "dispatch_handshake"; payload: DispatchHandshakePayload }
  | { type: "dispatch_handshake_ack"; payload: DispatchHandshakeAckPayload }
  | {
      type: "work_order_progress";
      payload: {
        missionId: string;
        workOrderId: string;
        message: string;
        percent?: number;
      };
    }
  | { type: "work_order_offer"; payload: WorkOrderOfferPacket }
  | {
      type: "work_order_offer_response";
      payload: { workOrderId: string; accepted: boolean };
    }
  | { type: "work_order_result"; payload: WorkOrderResultPacket }
  | {
      type: "work_order_cancel";
      payload: {
        missionId: string;
        workOrderId: string;
        reason?: string;
      };
    }
  | { type: "mission_summary"; payload: MissionSummaryPayload };

/** Lead 广播 Mission 摘要（P2P 加速，对标 Gossip mission/summary） */
export interface MissionSummaryPayload {
  missionId: string;
  leadPeerId: string;
  title: string;
  intent: string;
  planVersion: number;
  state: string;
  teamId?: string | null;
  updatedAt: string;
  workOrders?: {
    id: string;
    title: string;
    status: string;
    assigneePeerId: string | null;
    kind: string;
  }[];
}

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
  discoveredVia?: "mdns" | "dial" | "hub";
  /** 已有 libp2p 连接（相对仅 mDNS 发现） */
  connected?: boolean;
}