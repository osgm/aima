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
  recordSpaceRef: string | null;
  recordSpaceGitRemote: string | null;
  /** 编组 Mission：受 Team 派发策略约束 */
  teamId: string | null;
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
  /** 越大越优先派发与执行；默认 0 */
  priority?: number;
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
  priority: number;
  status: WorkOrderStatus;
  resultSummary: string | null;
  branch: string | null;
  lastProgressAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NodeProfile {
  peerId: string;
  displayName: string;
  roles: MemberRole[];
  tags: string[];
}

/** Hub Mission 快照 → 本地库同步（成员 WSS / hubFallback 落库） */
export interface HubMissionSyncSnapshot {
  missionId: string;
  leadPeerId: string;
  title: string;
  intent: string;
  planVersion: number;
  state: MissionState;
  teamId?: string | null;
  recordSpaceRef?: string | null;
  repoRef?: string | null;
  acceptance?: string[];
  updatedAt: string;
  workOrders?: {
    id: string;
    title: string;
    status: WorkOrderStatus;
    assigneePeerId: string | null;
    kind: WorkOrderKind;
  }[];
}

/** Lead → 成员：跨节点工单邀约（M1） */
export interface WorkOrderOfferPacket {
  handshakeId?: string;
  mission: {
    id: string;
    title: string;
    intent: string;
    acceptance: string[];
    leadPeerId: string;
    repoRef: string | null;
    planVersion: number;
    recordSpaceRef?: string | null;
  };
  workOrder: WorkOrder;
}

export interface ArtifactRef {
  kind: string;
  path: string;
  cid?: string | null;
}

export interface WorkOrderResultPacket {
  missionId: string;
  workOrderId: string;
  summary: string;
  succeeded: boolean;
  branch?: string | null;
  gitCommit?: string | null;
  recordSpaceRef?: string | null;
  artifactRefs?: ArtifactRef[];
  fromPeerId: string;
}

export interface DispatchHandshakePayload {
  handshakeId: string;
  missionId: string;
  workOrderId: string;
  kind: WorkOrderKind;
  assignedRole: MemberRole | null;
  requiredTags: string[];
  estTokens: number | null;
  repoRef: string | null;
  leadPeerId: string;
  expiresAt: string;
}

export interface DispatchHandshakeAckPayload {
  handshakeId: string;
  peerId: string;
  canAccept: boolean;
  reason: string;
  rejectCode: string | null;
}

export interface ApplyPlanResult {
  mission: Mission;
  workOrders: WorkOrder[];
  created?: WorkOrder[];
  updated?: WorkOrder[];
}