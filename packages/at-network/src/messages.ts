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
}

export type AimaWireMessage =
  | { type: "presence"; payload: PresencePayload }
  | { type: "work_order_offer"; payload: WorkOrderOfferPacket }
  | {
      type: "work_order_offer_response";
      payload: { workOrderId: string; accepted: boolean };
    }
  | { type: "work_order_result"; payload: WorkOrderResultPacket };

export interface RemotePeerView extends PresencePayload {
  online: boolean;
  lastSeen: string;
}