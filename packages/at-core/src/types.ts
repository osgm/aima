export type MissionState =
  | "planning"
  | "executing"
  | "integrating"
  | "done"
  | "cancelled";

export type WorkOrderKind = "code_edit" | "shell" | "llm_only" | "review";

export type WorkOrderStatus =
  | "planned"
  | "offered"
  | "accepted"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type MemberRole =
  | "architect"
  | "implementer"
  | "reviewer"
  | "qa"
  | "integrator";

export interface Mission {
  id: string;
  title: string;
  intent: string;
  acceptance: string[];
  state: MissionState;
  leadPeerId: string;
  planVersion: number;
  repoRef: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkOrderInput {
  workOrderId?: string;
  title: string;
  kind: WorkOrderKind;
  assignedRole?: MemberRole;
  deps?: string[];
  requiredTags?: string[];
  estTokens?: number;
}

export interface WorkOrder {
  id: string;
  missionId: string;
  title: string;
  kind: WorkOrderKind;
  assignedRole: MemberRole | null;
  assigneePeerId: string | null;
  deps: string[];
  requiredTags: string[];
  estTokens: number | null;
  status: WorkOrderStatus;
  resultSummary: string | null;
  branch: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NodeProfile {
  peerId: string;
  displayName: string;
  roles: MemberRole[];
  tags: string[];
}

/** Lead → 成员：跨节点工单邀约（M1） */
export interface WorkOrderOfferPacket {
  mission: {
    id: string;
    title: string;
    intent: string;
    acceptance: string[];
    leadPeerId: string;
    repoRef: string | null;
  };
  workOrder: WorkOrder;
}

export interface WorkOrderResultPacket {
  missionId: string;
  workOrderId: string;
  summary: string;
  succeeded: boolean;
  branch?: string | null;
  fromPeerId: string;
}

export interface ApplyPlanResult {
  mission: Mission;
  workOrders: WorkOrder[];
}