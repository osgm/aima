import type Database from "better-sqlite3";
import { v4 as uuidv4 } from "uuid";
import type {
  ApplyPlanResult,
  MemberRole,
  Mission,
  MissionState,
  NodeProfile,
  WorkOrder,
  WorkOrderInput,
  WorkOrderKind,
  WorkOrderOfferPacket,
  WorkOrderResultPacket,
  WorkOrderStatus,
} from "./types.js";
import type { DispatchNetworkOptions } from "./dispatch-options.js";
import type { DispatchChoice, SchedulerPeer } from "./scheduler.js";
import { planAutoDispatch } from "./scheduler.js";
import type { MemberPolicy } from "./member-policy.js";
import {
  defaultRecordSpaceRef,
  readWorkOrderResultRecord,
  writeWorkOrderResultRecord,
} from "./record-space.js";
import {
  commitRecordSpace,
  ensureMissionRecordLayout,
  syncRecordSpaceGit,
  writePlanSnapshot,
} from "./record-space-git.js";
import { AimaError } from "./errors.js";
import type { TeamService } from "./team-service.js";
import {
  DEFAULT_WORK_ORDER_PRIORITY,
  sortWorkOrdersForQueue,
} from "./work-order-queue.js";

const TERMINAL_WO: WorkOrderStatus[] = [
  "succeeded",
  "failed",
  "cancelled",
];

const WO_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  planned: ["offered", "accepted", "cancelled"],
  offered: ["accepted", "cancelled", "succeeded", "failed"],
  accepted: ["running", "cancelled"],
  running: ["succeeded", "failed", "cancelled"],
  succeeded: [],
  failed: ["offered", "accepted", "planned", "cancelled"],
  cancelled: [],
};

export class MissionService {
  constructor(
    private readonly db: Database.Database,
    private readonly dataDir: string,
    private readonly teams?: TeamService,
  ) {}

  getOrCreateNodeProfile(displayName = "local"): NodeProfile {
    const row = this.db
      .prepare(
        `SELECT peer_id, display_name, roles_json, tags_json FROM node_profile WHERE id = 1`,
      )
      .get() as
      | {
          peer_id: string;
          display_name: string;
          roles_json: string;
          tags_json: string;
        }
      | undefined;

    if (row) {
      return {
        peerId: row.peer_id,
        displayName: row.display_name,
        roles: JSON.parse(row.roles_json) as MemberRole[],
        tags: JSON.parse(row.tags_json) as string[],
      };
    }

    const peerId = `local-${uuidv4()}`;
    const profile: NodeProfile = {
      peerId,
      displayName,
      roles: ["implementer", "reviewer"],
      tags: [],
    };
    this.db
      .prepare(
        `INSERT INTO node_profile (id, peer_id, display_name, roles_json, tags_json)
         VALUES (1, ?, ?, ?, ?)`,
      )
      .run(
        profile.peerId,
        profile.displayName,
        JSON.stringify(profile.roles),
        JSON.stringify(profile.tags),
      );
    return profile;
  }

  /** libp2p 启动后绑定节点身份 */
  bindNetworkPeerId(peerId: string, displayName?: string): NodeProfile {
    const current = this.getOrCreateNodeProfile();
    const profile: NodeProfile = {
      ...current,
      peerId,
      displayName: displayName ?? current.displayName,
    };
    this.db
      .prepare(
        `UPDATE node_profile SET peer_id = ?, display_name = ? WHERE id = 1`,
      )
      .run(profile.peerId, profile.displayName);
    return profile;
  }

  startMission(params: {
    intent: string;
    title?: string;
    acceptance?: string[];
    repoRef?: string | null;
    recordSpaceGitRemote?: string | null;
    teamId?: string | null;
  }): Mission {
    const node = this.getOrCreateNodeProfile();
    const teamId = params.teamId ?? null;
    if (teamId) {
      this.teams?.assertCanDispatch(teamId, node.peerId);
    }
    const now = new Date().toISOString();
    const id = uuidv4();
    const mission: Mission = {
      id,
      title: params.title ?? params.intent.slice(0, 80),
      intent: params.intent,
      acceptance: params.acceptance ?? [],
      state: "planning",
      leadPeerId: node.peerId,
      planVersion: 0,
      repoRef: params.repoRef ?? null,
      recordSpaceRef: `aima://missions/${id}`,
      recordSpaceGitRemote: params.recordSpaceGitRemote ?? null,
      teamId,
      createdAt: now,
      updatedAt: now,
    };
    this.insertMission(mission);
    ensureMissionRecordLayout(this.dataDir, mission);
    return mission;
  }

  /** 仅校验工单板，不写库 */
  validatePlan(
    missionId: string,
    workOrders: WorkOrderInput[],
  ): { ok: true } | { ok: false; errors: string[] } {
    const errors: string[] = [];
    try {
      const mission = this.getMissionOrThrow(missionId);
      if (mission.state === "cancelled" || mission.state === "done") {
        errors.push(`Mission is ${mission.state}`);
      }
      const existing = this.listWorkOrders(missionId);
      const existingIds = new Set(existing.map((o) => o.id));
      const ids = new Set<string>(existingIds);
      for (const wo of workOrders) {
        const id = wo.workOrderId ?? `wo-new`;
        if (ids.has(wo.workOrderId ?? "") && wo.workOrderId) {
          if (existingIds.has(wo.workOrderId)) {
            errors.push(`Duplicate workOrderId: ${wo.workOrderId}`);
          }
        }
        if (wo.workOrderId) ids.add(wo.workOrderId);
        for (const d of wo.deps ?? []) {
          if (!ids.has(d) && !existingIds.has(d)) {
            errors.push(`Unknown dependency ${d}`);
          }
        }
      }
      if (errors.length > 0) return { ok: false, errors };
      const fakeOrders: WorkOrder[] = workOrders.map((wo, i) => ({
        id: wo.workOrderId ?? `validate-${i}`,
        missionId,
        title: wo.title,
        kind: wo.kind,
        assignedRole: wo.assignedRole ?? null,
        assigneePeerId: null,
        deps: wo.deps ?? [],
        requiredTags: wo.requiredTags ?? [],
        estTokens: wo.estTokens ?? null,
        priority: wo.priority ?? DEFAULT_WORK_ORDER_PRIORITY,
        status: "planned",
        resultSummary: null,
        branch: null,
        lastProgressAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));
      const merged = existing.length
        ? [...existing, ...fakeOrders]
        : fakeOrders;
      if (hasCycle(merged)) errors.push("Dependency cycle detected");
      return errors.length ? { ok: false, errors } : { ok: true };
    } catch (e) {
      return {
        ok: false,
        errors: [e instanceof Error ? e.message : String(e)],
      };
    }
  }

  applyPlan(
    missionId: string,
    workOrders: WorkOrderInput[],
  ): ApplyPlanResult {
    const mission = this.getMissionOrThrow(missionId);
    if (mission.state === "cancelled" || mission.state === "done") {
      throw new Error(`Mission ${missionId} is ${mission.state}`);
    }

    const existing = this.listWorkOrders(missionId);
    const existingById = new Map(existing.map((o) => [o.id, o]));
    const existingIds = new Set(existing.map((o) => o.id));
    const incremental = existing.length > 0;
    const toCreate: WorkOrderInput[] = [];
    const toUpdate: WorkOrderInput[] = [];
    for (const wo of workOrders) {
      if (!wo.workOrderId) {
        toCreate.push(wo);
        continue;
      }
      if (existingIds.has(wo.workOrderId)) {
        toUpdate.push(wo);
      } else {
        toCreate.push({ ...wo, workOrderId: wo.workOrderId });
      }
    }

    const ids = new Set<string>();
    const now = new Date().toISOString();
    const created: WorkOrder[] = [];
    const updated: WorkOrder[] = [];

    for (const wo of [...toCreate, ...toUpdate]) {
      const id = wo.workOrderId ?? `wo-${uuidv4()}`;
      if (ids.has(id)) {
        throw new AimaError("plan_invalid", `Duplicate workOrderId: ${id}`);
      }
      ids.add(id);
    }
    for (const id of existingIds) {
      ids.add(id);
    }

    for (const wo of toUpdate) {
      const id = wo.workOrderId!;
      const row = existingById.get(id)!;
      if (row.status !== "planned" && row.status !== "failed") {
        throw new AimaError(
          "work_order_immutable",
          `Cannot patch work order ${id} in status ${row.status}`,
        );
      }
      if (row.assigneePeerId) {
        throw new AimaError(
          "work_order_immutable",
          `Cannot patch work order ${id} after assignee set`,
        );
      }
      const deps = wo.deps ?? row.deps;
      for (const d of deps) {
        if (!ids.has(d)) {
          throw new AimaError(
            "plan_invalid",
            `Unknown dependency ${d} for work order ${id}`,
          );
        }
      }
      const next: WorkOrder = {
        ...row,
        title: wo.title ?? row.title,
        kind: wo.kind ?? row.kind,
        assignedRole: wo.assignedRole ?? row.assignedRole,
        deps,
        requiredTags: wo.requiredTags ?? row.requiredTags,
        estTokens: wo.estTokens ?? row.estTokens,
        priority: wo.priority ?? row.priority,
        updatedAt: now,
      };
      this.updateWorkOrderRow(next);
      updated.push(next);
    }

    for (const wo of toCreate) {
      const id = wo.workOrderId ?? `wo-${uuidv4()}`;
      const deps = wo.deps ?? [];
      for (const d of deps) {
        if (!ids.has(d)) {
          throw new AimaError(
            "plan_invalid",
            `Unknown dependency ${d} for work order ${id}`,
          );
        }
      }
      const row: WorkOrder = {
        id,
        missionId,
        title: wo.title,
        kind: wo.kind,
        assignedRole: wo.assignedRole ?? null,
        assigneePeerId: null,
        deps,
        requiredTags: wo.requiredTags ?? [],
        estTokens: wo.estTokens ?? null,
        priority: wo.priority ?? DEFAULT_WORK_ORDER_PRIORITY,
        status: "planned",
        resultSummary: null,
        branch: null,
        lastProgressAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.insertWorkOrder(row);
      created.push(row);
    }

    const allForCycle = incremental
      ? [...existing, ...created]
      : created;
    if (hasCycle(allForCycle)) {
      throw new AimaError("plan_invalid", "Work order dependency cycle detected");
    }

    const nextMission: Mission = {
      ...mission,
      planVersion: mission.planVersion + 1,
      state: "planning",
      updatedAt: now,
    };
    this.updateMission(nextMission);
    const all = this.listWorkOrders(missionId);
    writePlanSnapshot(this.dataDir, nextMission, all);
    return {
      mission: nextMission,
      workOrders: incremental ? all : created,
      created,
      updated: incremental ? updated : [],
    };
  }

  dispatchLocal(missionId: string): { mission: Mission; offered: WorkOrder[] } {
    const mission = this.getMissionOrThrow(missionId);
    const node = this.getOrCreateNodeProfile();
    const orders = this.listWorkOrders(missionId);
    const offered: WorkOrder[] = [];
    const now = new Date().toISOString();

    for (const wo of sortWorkOrdersForQueue(orders)) {
      if (wo.status !== "planned" && wo.status !== "failed") continue;
      if (!depsSatisfied(wo, orders)) continue;
      if (wo.assigneePeerId && wo.assigneePeerId !== node.peerId) continue;

      const next: WorkOrder = {
        ...wo,
        status: "accepted",
        assigneePeerId: node.peerId,
        updatedAt: now,
      };
      this.transitionWorkOrder(wo.status, next);
      offered.push(next);
    }

    const state: MissionState =
      offered.length > 0 || hasActiveWork(orders)
        ? "executing"
        : mission.state;
    const updatedMission: Mission = {
      ...mission,
      state,
      updatedAt: now,
    };
    this.updateMission(updatedMission);
    return { mission: updatedMission, offered };
  }

  nextReadyWorkOrder(missionId: string): WorkOrder | null {
    const node = this.getOrCreateNodeProfile();
    const orders = this.listWorkOrders(missionId);
    const ready = sortWorkOrdersForQueue(
      orders.filter(
        (wo) =>
          wo.assigneePeerId === node.peerId &&
          wo.status === "accepted" &&
          depsSatisfied(wo, orders),
      ),
    );
    if (ready.length === 0) return null;
    return this.setWorkOrderStatus(ready[0]!, "running");
  }

  completeWorkOrder(
    workOrderId: string,
    params: {
      summary: string;
      succeeded: boolean;
      branch?: string | null;
      gitCommit?: string | null;
      recordSpaceRef?: string | null;
      artifactRefs?: WorkOrderResultPacket["artifactRefs"];
    },
    policyHooks?: { consumeTokens?: (n: number) => void },
  ): { workOrder: WorkOrder; mission: Mission; resultPacket: WorkOrderResultPacket } {
    const wo = this.getWorkOrderOrThrow(workOrderId);
    const node = this.getOrCreateNodeProfile();
    if (wo.assigneePeerId !== node.peerId) {
      throw new Error("Only assignee can complete this work order");
    }
    if (wo.status !== "running" && wo.status !== "accepted") {
      throw new Error(`Cannot complete from status ${wo.status}`);
    }

    const nextStatus: WorkOrderStatus = params.succeeded
      ? "succeeded"
      : "failed";
    const updatedWo: WorkOrder = {
      ...wo,
      status: nextStatus,
      resultSummary: params.summary,
      branch: params.branch ?? wo.branch,
      updatedAt: new Date().toISOString(),
    };
    this.transitionWorkOrder(wo.status, updatedWo);

    const orders = this.listWorkOrders(wo.missionId);
    const mission = this.refreshMissionState(wo.missionId, orders);
    const recordSpaceRef =
      params.recordSpaceRef ??
      defaultRecordSpaceRef(wo.missionId, workOrderId);
    const resultPacket: WorkOrderResultPacket = {
      missionId: wo.missionId,
      workOrderId,
      summary: params.summary,
      succeeded: params.succeeded,
      branch: params.branch ?? updatedWo.branch,
      gitCommit: params.gitCommit ?? null,
      recordSpaceRef,
      artifactRefs: params.artifactRefs,
      fromPeerId: node.peerId,
    };
    writeWorkOrderResultRecord(this.dataDir, resultPacket);
    commitRecordSpace(
      this.dataDir,
      wo.missionId,
      `aima: result ${workOrderId} ${params.succeeded ? "ok" : "fail"}`,
    );
    if (wo.estTokens && policyHooks?.consumeTokens) {
      policyHooks.consumeTokens(wo.estTokens);
    }
    return { workOrder: updatedWo, mission, resultPacket };
  }

  syncMissionRecordSpace(missionId: string) {
    const mission = this.getMissionOrThrow(missionId);
    return syncRecordSpaceGit(this.dataDir, mission);
  }

  resetFailedWorkOrdersForRedispatch(missionId: string): WorkOrder[] {
    const reset: WorkOrder[] = [];
    for (const wo of this.listWorkOrders(missionId)) {
      if (wo.status !== "failed") continue;
      if (wo.resultSummary?.startsWith("stale:")) {
        const next: WorkOrder = {
          ...wo,
          status: "planned",
          assigneePeerId: null,
          resultSummary: null,
          updatedAt: new Date().toISOString(),
        };
        this.transitionWorkOrder(wo.status, next);
        reset.push(next);
      }
    }
    if (reset.length) {
      this.refreshMissionState(missionId, this.listWorkOrders(missionId));
    }
    return reset;
  }

  handoffMission(missionId: string, newLeadPeerId: string): Mission {
    const node = this.getOrCreateNodeProfile();
    const mission = this.getMissionOrThrow(missionId);
    if (mission.leadPeerId !== node.peerId) {
      throw new AimaError("lead_only", "Only current Lead can hand off");
    }
    if (newLeadPeerId === node.peerId) {
      throw new Error("newLeadPeerId must differ from current Lead");
    }
    const updated: Mission = {
      ...mission,
      leadPeerId: newLeadPeerId,
      updatedAt: new Date().toISOString(),
    };
    this.updateMission(updated);
    ensureMissionRecordLayout(this.dataDir, updated);
    commitRecordSpace(this.dataDir, missionId, `aima: handoff to ${newLeadPeerId}`);
    return updated;
  }

  checkAcceptanceCriteria(missionId: string): {
    ok: boolean;
    unchecked: string[];
  } {
    const mission = this.getMissionOrThrow(missionId);
    if (mission.acceptance.length === 0) {
      return { ok: true, unchecked: [] };
    }
    const orders = this.listWorkOrders(missionId);
    const allSucceeded =
      orders.length > 0 && orders.every((o) => o.status === "succeeded");
    return {
      ok: allSucceeded,
      unchecked: allSucceeded ? [] : mission.acceptance,
    };
  }

  recordWorkOrderProgress(
    workOrderId: string,
    _message: string,
  ): WorkOrder | null {
    const wo = this.loadWorkOrder(workOrderId);
    if (!wo) return null;
    if (wo.status !== "running" && wo.status !== "accepted") return wo;
    const now = new Date().toISOString();
    const next = { ...wo, lastProgressAt: now, updatedAt: now };
    this.updateWorkOrderRow(next);
    return next;
  }

  failStaleWorkOrders(missionId: string, staleAfterMs: number): WorkOrder[] {
    const now = Date.now();
    const failed: WorkOrder[] = [];
    for (const wo of this.listWorkOrders(missionId)) {
      if (wo.status !== "running" && wo.status !== "accepted") continue;
      const ref = wo.lastProgressAt ?? wo.updatedAt;
      if (now - new Date(ref).getTime() < staleAfterMs) continue;
      const next: WorkOrder = {
        ...wo,
        status: "failed",
        resultSummary: "stale: no progress",
        updatedAt: new Date().toISOString(),
      };
      if (wo.status === "accepted" || wo.status === "running") {
        this.transitionWorkOrder(wo.status, next);
        failed.push(next);
      }
    }
    if (failed.length > 0) {
      this.refreshMissionState(missionId, this.listWorkOrders(missionId));
    }
    return failed;
  }

  loadResultFromRecordSpace(
    missionId: string,
    workOrderId: string,
  ): WorkOrderResultPacket | null {
    return readWorkOrderResultRecord(this.dataDir, missionId, workOrderId);
  }

  getMission(missionId: string): Mission | null {
    return this.loadMission(missionId);
  }

  getWorkOrder(workOrderId: string): WorkOrder | null {
    return this.loadWorkOrder(workOrderId);
  }

  listWorkOrdersForMission(missionId: string): WorkOrder[] {
    return this.listWorkOrders(missionId);
  }

  /** 未结束的 Mission（worker / 看板轮询） */
  listOpenMissions(): Mission[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM missions WHERE state NOT IN ('done', 'cancelled') ORDER BY updated_at DESC`,
      )
      .all() as Record<string, unknown>[];
    return rows.map(mapMission);
  }

  countActiveAssignments(peerId: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) as c FROM work_orders
         WHERE assignee_peer_id = ? AND status IN ('offered','accepted','running')`,
      )
      .get(peerId) as { c: number };
    return row.c;
  }

  /** 占槽工单（offered/accepted/running），按 priority 降序 */
  listActiveWorkOrdersForPeer(peerId?: string): WorkOrder[] {
    const node = this.getOrCreateNodeProfile();
    const target = peerId ?? node.peerId;
    const rows = this.db
      .prepare(
        `SELECT * FROM work_orders
         WHERE assignee_peer_id = ? AND status IN ('offered','accepted','running')
         ORDER BY priority DESC, created_at ASC`,
      )
      .all(target) as Record<string, unknown>[];
    return rows.map(mapWorkOrder);
  }

  /** Worker 无法执行时把 running 退回 accepted，释放「执行中」语义 */
  revertRunningToAccepted(workOrderId: string): WorkOrder {
    const wo = this.getWorkOrderOrThrow(workOrderId);
    const node = this.getOrCreateNodeProfile();
    if (wo.assigneePeerId !== node.peerId) {
      throw new Error("Only assignee can revert this work order");
    }
    if (wo.status !== "running") {
      throw new Error(`Work order is not running: ${wo.status}`);
    }
    return this.setWorkOrderStatus(wo, "accepted");
  }

  /** 仅计算调度，不写库 */
  previewDispatchChoices(
    missionId: string,
    peers: SchedulerPeer[],
    leadPolicy: MemberPolicy,
    netOptions: DispatchNetworkOptions,
  ): DispatchChoice[] {
    const node = this.getOrCreateNodeProfile();
    const mission = this.getMissionOrThrow(missionId);
    if (mission.leadPeerId !== node.peerId) {
      throw new Error("Only Lead can preview dispatch");
    }
    const orders = this.listWorkOrders(missionId);
    return planAutoDispatch(
      orders,
      peers,
      node.peerId,
      leadPolicy,
      (wo) => depsSatisfied(wo, orders),
      netOptions,
    );
  }

  autoDispatchPlan(
    missionId: string,
    peers: SchedulerPeer[],
    leadPolicy: MemberPolicy,
    netOptions: DispatchNetworkOptions,
    options?: { deferRemoteOffers?: boolean },
  ): {
    choices: DispatchChoice[];
    localAccepted: WorkOrder[];
    remoteOffers: {
      peerId: string;
      workOrderId: string;
      packet?: WorkOrderOfferPacket;
    }[];
  } {
    const node = this.getOrCreateNodeProfile();
    const mission = this.getMissionOrThrow(missionId);
    if (mission.leadPeerId !== node.peerId) {
      throw new Error("Only Lead can auto-dispatch");
    }
    const orders = this.listWorkOrders(missionId);
    const depsOk = (wo: WorkOrder) => depsSatisfied(wo, orders);
    const choices = planAutoDispatch(
      orders,
      peers,
      node.peerId,
      leadPolicy,
      depsOk,
      netOptions,
    );

    const localAccepted: WorkOrder[] = [];
    const remoteOffers: {
      peerId: string;
      workOrderId: string;
      packet?: WorkOrderOfferPacket;
    }[] = [];

    for (const choice of choices) {
      if (choice.peerId === node.peerId) {
        const wo = this.getWorkOrderOrThrow(choice.workOrderId);
        const next: WorkOrder = {
          ...wo,
          status: "accepted",
          assigneePeerId: node.peerId,
          updatedAt: new Date().toISOString(),
        };
        this.transitionWorkOrder(wo.status, next);
        localAccepted.push(next);
      } else if (options?.deferRemoteOffers) {
        remoteOffers.push({
          peerId: choice.peerId,
          workOrderId: choice.workOrderId,
        });
      } else {
        const packet = this.prepareRemoteOffer(choice.workOrderId, choice.peerId);
        remoteOffers.push({
          peerId: choice.peerId,
          workOrderId: choice.workOrderId,
          packet,
        });
      }
    }

    this.updateMission({
      ...mission,
      state: "executing",
      updatedAt: new Date().toISOString(),
    });

    return { choices, localAccepted, remoteOffers };
  }

  listInboundOffers(): WorkOrder[] {
    const node = this.getOrCreateNodeProfile();
    const rows = this.db
      .prepare(
        `SELECT * FROM work_orders WHERE assignee_peer_id = ? AND status = 'offered' ORDER BY updated_at DESC`,
      )
      .all(node.peerId) as Record<string, unknown>[];
    return rows.map(mapWorkOrder);
  }

  /** Lead：将工单标记为已邀约指定成员，并生成网络载荷 */
  prepareRemoteOffer(
    workOrderId: string,
    targetPeerId: string,
    options?: {
      handshakeId?: string;
      requireHandshake?: boolean;
      leaseValidator?: (
        workOrderId: string,
        peerId: string,
        handshakeId: string,
      ) => boolean;
    },
  ): WorkOrderOfferPacket {
    const node = this.getOrCreateNodeProfile();
    const wo = this.getWorkOrderOrThrow(workOrderId);
    const mission = this.getMissionOrThrow(wo.missionId);
    if (mission.leadPeerId !== node.peerId) {
      throw new Error("Only Lead can offer work orders to remote peers");
    }
    const orders = this.listWorkOrders(wo.missionId);
    if (!depsSatisfied(wo, orders)) {
      throw new Error("Dependencies not satisfied for work order");
    }
    if (wo.status !== "planned" && wo.status !== "failed") {
      throw new Error(`Cannot offer work order in status ${wo.status}`);
    }
    if (options?.requireHandshake) {
      if (!options.handshakeId) {
        throw new AimaError(
          "handshake_lease_missing",
          "Remote offer requires handshakeId",
        );
      }
      const ok = options.leaseValidator?.(
        workOrderId,
        targetPeerId,
        options.handshakeId,
      );
      if (!ok) {
        throw new AimaError(
          "handshake_lease_mismatch",
          "Handshake lease invalid or expired",
        );
      }
    }
    const offered: WorkOrder = {
      ...wo,
      status: "offered",
      assigneePeerId: targetPeerId,
      updatedAt: new Date().toISOString(),
    };
    this.transitionWorkOrder(wo.status, offered);
    this.updateMission({
      ...mission,
      state: "executing",
      updatedAt: new Date().toISOString(),
    });
    return {
      handshakeId: options?.handshakeId,
      mission: {
        id: mission.id,
        title: mission.title,
        intent: mission.intent,
        acceptance: mission.acceptance,
        leadPeerId: mission.leadPeerId,
        repoRef: mission.repoRef,
        planVersion: mission.planVersion,
        recordSpaceRef: mission.recordSpaceRef,
      },
      workOrder: offered,
    };
  }

  receiveRemoteOffer(packet: WorkOrderOfferPacket): WorkOrder {
    const node = this.getOrCreateNodeProfile();
    if (packet.workOrder.assigneePeerId !== node.peerId) {
      throw new Error("Offer not addressed to this node");
    }
    this.upsertMissionFromRemote(packet.mission);
    const existing = this.loadWorkOrder(packet.workOrder.id);
    if (existing) {
      if (existing.status === "offered") {
        return existing;
      }
      if (existing.status === "cancelled") {
        this.deleteWorkOrder(existing.id);
      } else {
        throw new Error(
          `Work order ${existing.id} already exists as ${existing.status}`,
        );
      }
    }
    const inbound: WorkOrder = {
      ...packet.workOrder,
      lastProgressAt: packet.workOrder.lastProgressAt ?? null,
      status: "offered",
      assigneePeerId: node.peerId,
      updatedAt: new Date().toISOString(),
    };
    this.insertWorkOrder(inbound);
    return inbound;
  }

  acceptInboundOffer(workOrderId: string): WorkOrder {
    const node = this.getOrCreateNodeProfile();
    const wo = this.getWorkOrderOrThrow(workOrderId);
    if (wo.assigneePeerId !== node.peerId) {
      throw new Error("Not your work order");
    }
    if (wo.status !== "offered") {
      throw new Error(`Cannot accept from status ${wo.status}`);
    }
    return this.setWorkOrderStatus(wo, "accepted");
  }

  rejectInboundOffer(workOrderId: string): WorkOrder {
    const node = this.getOrCreateNodeProfile();
    const wo = this.getWorkOrderOrThrow(workOrderId);
    if (wo.assigneePeerId !== node.peerId) {
      throw new Error("Not your work order");
    }
    if (wo.status !== "offered") {
      throw new Error(`Cannot reject from status ${wo.status}`);
    }
    this.deleteWorkOrder(workOrderId);
    return { ...wo, status: "cancelled" as WorkOrderStatus };
  }

  /** Lead：成员接受邀约后同步工单板 */
  confirmRemoteOfferAccepted(
    workOrderId: string,
    assigneePeerId: string,
  ): WorkOrder {
    const node = this.getOrCreateNodeProfile();
    const wo = this.getWorkOrderOrThrow(workOrderId);
    const mission = this.getMissionOrThrow(wo.missionId);
    if (mission.leadPeerId !== node.peerId) {
      throw new Error("Only Lead can confirm remote acceptance");
    }
    if (wo.assigneePeerId !== assigneePeerId) {
      throw new Error("Assignee mismatch for work order acceptance");
    }
    if (wo.status === "accepted" || wo.status === "running") {
      return wo;
    }
    if (wo.status !== "offered") {
      throw new Error(`Cannot confirm accept from status ${wo.status}`);
    }
    return this.setWorkOrderStatus(wo, "accepted");
  }

  applyRemoteResult(packet: WorkOrderResultPacket): WorkOrder {
    const node = this.getOrCreateNodeProfile();
    const mission = this.getMissionOrThrow(packet.missionId);
    if (mission.leadPeerId !== node.peerId) {
      throw new Error("Only Lead can apply remote results");
    }
    let wo = this.loadWorkOrder(packet.workOrderId);
    if (!wo) {
      throw new Error(`Work order not found: ${packet.workOrderId}`);
    }
    if (
      (wo.status === "succeeded" || wo.status === "failed") &&
      wo.resultSummary === packet.summary
    ) {
      writeWorkOrderResultRecord(this.dataDir, packet);
      return wo;
    }
    const nextStatus: WorkOrderStatus = packet.succeeded
      ? "succeeded"
      : "failed";
    const updated: WorkOrder = {
      ...wo,
      status: nextStatus,
      resultSummary: packet.summary,
      branch: packet.branch ?? wo.branch,
      assigneePeerId: packet.fromPeerId,
      updatedAt: new Date().toISOString(),
    };
    if (
      wo.status === "offered" ||
      wo.status === "accepted" ||
      wo.status === "running"
    ) {
      this.updateWorkOrderRow(updated);
    } else {
      this.transitionWorkOrder(wo.status, updated);
    }
    writeWorkOrderResultRecord(this.dataDir, packet);
    const orders = this.listWorkOrders(packet.missionId);
    this.refreshMissionState(packet.missionId, orders);
    return updated;
  }

  handleRemoteOfferRejected(workOrderId: string): WorkOrder {
    const wo = this.getWorkOrderOrThrow(workOrderId);
    if (wo.status !== "offered") {
      return wo;
    }
    const reset: WorkOrder = {
      ...wo,
      status: "planned",
      assigneePeerId: null,
      updatedAt: new Date().toISOString(),
    };
    this.transitionWorkOrder(wo.status, reset);
    return reset;
  }

  /**
   * Lead 或当前受托人取消单条工单（释放 activeCount / 租约）。
   * 返回 `notifyPeerId`：Lead 取消远程受托单时，应对该 peer 发送 `work_order_cancel`。
   */
  cancelWorkOrder(
    workOrderId: string,
    options?: { reason?: string },
  ): { workOrder: WorkOrder; mission: Mission; notifyPeerId: string | null } {
    const wo = this.getWorkOrderOrThrow(workOrderId);
    const mission = this.getMissionOrThrow(wo.missionId);
    const node = this.getOrCreateNodeProfile();
    const isLead = mission.leadPeerId === node.peerId;
    const isAssignee = wo.assigneePeerId === node.peerId;
    if (!isLead && !isAssignee) {
      throw new AimaError(
        "cancel_forbidden",
        "Only Lead or assignee can cancel this work order",
      );
    }
    if (TERMINAL_WO.includes(wo.status)) {
      return { workOrder: wo, mission, notifyPeerId: null };
    }
    const prevStatus = wo.status;
    const now = new Date().toISOString();
    const reason = options?.reason?.trim();
    const cancelled: WorkOrder = {
      ...wo,
      status: "cancelled",
      resultSummary: reason ? `cancelled: ${reason}` : wo.resultSummary,
      updatedAt: now,
    };
    this.transitionWorkOrder(wo.status, cancelled);
    const orders = this.listWorkOrders(mission.id);
    const updatedMission = this.refreshMissionState(mission.id, orders);
    let notifyPeerId: string | null = null;
    if (
      isLead &&
      wo.assigneePeerId &&
      wo.assigneePeerId !== node.peerId &&
      (prevStatus === "offered" ||
        prevStatus === "accepted" ||
        prevStatus === "running")
    ) {
      notifyPeerId = wo.assigneePeerId;
    }
    return {
      workOrder: cancelled,
      mission: updatedMission,
      notifyPeerId,
    };
  }

  applyRemoteCancel(payload: {
    missionId: string;
    workOrderId: string;
    reason?: string;
  }): WorkOrder | null {
    const wo = this.loadWorkOrder(payload.workOrderId);
    if (!wo || wo.missionId !== payload.missionId) return null;
    const node = this.getOrCreateNodeProfile();
    if (wo.assigneePeerId && wo.assigneePeerId !== node.peerId) {
      return null;
    }
    if (TERMINAL_WO.includes(wo.status)) return wo;
    const reason = payload.reason?.trim();
    const cancelled: WorkOrder = {
      ...wo,
      status: "cancelled",
      resultSummary: reason ? `cancelled: ${reason}` : wo.resultSummary,
      updatedAt: new Date().toISOString(),
    };
    this.transitionWorkOrder(wo.status, cancelled);
    this.refreshMissionState(
      payload.missionId,
      this.listWorkOrders(payload.missionId),
    );
    return cancelled;
  }

  cancelMission(missionId: string): Mission {
    const mission = this.getMissionOrThrow(missionId);
    const now = new Date().toISOString();
    const orders = this.listWorkOrders(missionId);
    for (const wo of orders) {
      if (TERMINAL_WO.includes(wo.status)) continue;
      const cancelled: WorkOrder = {
        ...wo,
        status: "cancelled",
        updatedAt: now,
      };
      this.transitionWorkOrder(wo.status, cancelled);
    }
    const updated: Mission = {
      ...mission,
      state: "cancelled",
      updatedAt: now,
    };
    this.updateMission(updated);
    return updated;
  }

  private refreshMissionState(
    missionId: string,
    orders: WorkOrder[],
  ): Mission {
    const mission = this.getMissionOrThrow(missionId);
    const now = new Date().toISOString();
    const nonTerminal = orders.filter((o) => !TERMINAL_WO.includes(o.status));

    let state = mission.state;
    if (mission.state !== "cancelled" && mission.state !== "done") {
      if (
        orders.length > 0 &&
        orders.every((o) => o.status === "succeeded")
      ) {
        state = "integrating";
      } else if (
        nonTerminal.some(
          (o) =>
            o.status === "running" ||
            o.status === "accepted" ||
            o.status === "planned" ||
            o.status === "offered" ||
            o.status === "failed",
        )
      ) {
        state = "executing";
      }
    }

    const updated: Mission = { ...mission, state, updatedAt: now };
    this.updateMission(updated);
    return updated;
  }

  markMissionDone(
    missionId: string,
    options?: { skipAcceptanceCheck?: boolean },
  ): Mission {
    const mission = this.getMissionOrThrow(missionId);
    if (mission.state !== "integrating") {
      throw new Error("Mission must be in integrating to mark done");
    }
    const acceptance = this.checkAcceptanceCriteria(missionId);
    if (!options?.skipAcceptanceCheck && !acceptance.ok) {
      throw new AimaError(
        "acceptance_failed",
        `Acceptance not met; require all work orders succeeded: ${acceptance.unchecked.join("; ")}`,
      );
    }
    const updated: Mission = {
      ...mission,
      state: "done",
      updatedAt: new Date().toISOString(),
    };
    this.updateMission(updated);
    commitRecordSpace(this.dataDir, missionId, "aima: mission done");
    return updated;
  }

  private transitionWorkOrder(from: WorkOrderStatus, next: WorkOrder): void {
    const allowed = WO_TRANSITIONS[from];
    if (!allowed.includes(next.status)) {
      throw new Error(`Invalid transition ${from} -> ${next.status}`);
    }
    this.updateWorkOrderRow(next);
  }

  private setWorkOrderStatus(wo: WorkOrder, status: WorkOrderStatus): WorkOrder {
    const next = { ...wo, status, updatedAt: new Date().toISOString() };
    this.transitionWorkOrder(wo.status, next);
    return next;
  }

  private getMissionOrThrow(missionId: string): Mission {
    const m = this.loadMission(missionId);
    if (!m) {
      throw new AimaError("mission_not_found", `Mission not found: ${missionId}`);
    }
    return m;
  }

  private getWorkOrderOrThrow(id: string): WorkOrder {
    const w = this.loadWorkOrder(id);
    if (!w) {
      throw new AimaError("work_order_not_found", `Work order not found: ${id}`);
    }
    return w;
  }

  /**
   * 从 Hub 快照合并 Mission/工单（成员看板；不覆盖本机 running 工单）。
   */
  syncFromHubSnapshot(snapshot: import("./types.js").HubMissionSyncSnapshot): {
    mission: Mission;
    workOrdersSynced: number;
  } {
    const missionId = snapshot.missionId;
    const now = new Date().toISOString();
    let mission = this.loadMission(missionId);
    if (!mission) {
      mission = {
        id: missionId,
        title: snapshot.title,
        intent: snapshot.intent,
        acceptance: snapshot.acceptance ?? [],
        state: snapshot.state,
        leadPeerId: snapshot.leadPeerId,
        planVersion: snapshot.planVersion,
        repoRef: snapshot.repoRef ?? null,
        recordSpaceRef:
          snapshot.recordSpaceRef ?? `aima://missions/${missionId}`,
        recordSpaceGitRemote: null,
        teamId: snapshot.teamId ?? null,
        createdAt: snapshot.updatedAt ?? now,
        updatedAt: snapshot.updatedAt ?? now,
      };
      this.insertMission(mission);
      ensureMissionRecordLayout(this.dataDir, mission);
    } else if (snapshot.planVersion >= mission.planVersion) {
      mission = {
        ...mission,
        title: snapshot.title,
        intent: snapshot.intent,
        acceptance: snapshot.acceptance ?? mission.acceptance,
        state: snapshot.state,
        leadPeerId: snapshot.leadPeerId,
        planVersion: snapshot.planVersion,
        repoRef: snapshot.repoRef ?? mission.repoRef,
        recordSpaceRef: snapshot.recordSpaceRef ?? mission.recordSpaceRef,
        teamId: snapshot.teamId ?? mission.teamId,
        updatedAt: snapshot.updatedAt ?? now,
      };
      this.updateMission(mission);
    }

    let workOrdersSynced = 0;
    for (const row of snapshot.workOrders ?? []) {
      const kind = row.kind;
      const status = row.status;
      const local = this.loadWorkOrder(row.id);
      if (!local) {
        const wo: WorkOrder = {
          id: row.id,
          missionId,
          title: row.title,
          kind,
          assignedRole: null,
          assigneePeerId: row.assigneePeerId,
          deps: [],
          requiredTags: [],
          estTokens: null,
          priority: 0,
          status,
          resultSummary: null,
          branch: null,
          lastProgressAt: null,
          createdAt: now,
          updatedAt: now,
        };
        this.insertWorkOrder(wo);
        workOrdersSynced += 1;
        continue;
      }
      if (local.status === "running") continue;
      const merged: WorkOrder = {
        ...local,
        title: row.title,
        kind,
        assigneePeerId: row.assigneePeerId,
        status:
          local.status === "accepted" && status === "planned"
            ? local.status
            : status,
        updatedAt: now,
      };
      this.updateWorkOrderRow(merged);
      workOrdersSynced += 1;
    }
    return { mission: mission!, workOrdersSynced };
  }

  private upsertMissionFromRemote(
    snapshot: WorkOrderOfferPacket["mission"],
  ): void {
    const existing = this.loadMission(snapshot.id);
    const now = new Date().toISOString();
    const incomingVersion = snapshot.planVersion ?? 1;
    if (!existing) {
      const mission: Mission = {
        id: snapshot.id,
        title: snapshot.title,
        intent: snapshot.intent,
        acceptance: snapshot.acceptance,
        state: "executing",
        leadPeerId: snapshot.leadPeerId,
        planVersion: incomingVersion,
        repoRef: snapshot.repoRef,
        recordSpaceRef: snapshot.recordSpaceRef ?? `aima://missions/${snapshot.id}`,
        recordSpaceGitRemote: null,
        teamId: null,
        createdAt: now,
        updatedAt: now,
      };
      this.insertMission(mission);
      ensureMissionRecordLayout(this.dataDir, mission);
      return;
    }
    if (
      incomingVersion >= existing.planVersion ||
      existing.intent !== snapshot.intent ||
      existing.repoRef !== snapshot.repoRef
    ) {
      const updated: Mission = {
        ...existing,
        title: snapshot.title,
        intent: snapshot.intent,
        acceptance: snapshot.acceptance,
        leadPeerId: snapshot.leadPeerId,
        planVersion: Math.max(existing.planVersion, incomingVersion),
        repoRef: snapshot.repoRef,
        recordSpaceRef:
          snapshot.recordSpaceRef ?? existing.recordSpaceRef,
        updatedAt: now,
      };
      this.updateMission(updated);
      ensureMissionRecordLayout(this.dataDir, updated);
    }
  }

  private insertMission(m: Mission): void {
    this.db
      .prepare(
        `INSERT INTO missions (id, title, intent, acceptance_json, state, lead_peer_id, plan_version, repo_ref, record_space_ref, record_space_git_remote, team_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        m.id,
        m.title,
        m.intent,
        JSON.stringify(m.acceptance),
        m.state,
        m.leadPeerId,
        m.planVersion,
        m.repoRef,
        m.recordSpaceRef,
        m.recordSpaceGitRemote,
        m.teamId,
        m.createdAt,
        m.updatedAt,
      );
  }

  private updateMission(m: Mission): void {
    this.db
      .prepare(
        `UPDATE missions SET title=?, intent=?, acceptance_json=?, state=?, plan_version=?, repo_ref=?, record_space_ref=?, record_space_git_remote=?, updated_at=?
         WHERE id=?`,
      )
      .run(
        m.title,
        m.intent,
        JSON.stringify(m.acceptance),
        m.state,
        m.planVersion,
        m.repoRef,
        m.recordSpaceRef,
        m.recordSpaceGitRemote,
        m.updatedAt,
        m.id,
      );
  }

  private insertWorkOrder(w: WorkOrder): void {
    this.db
      .prepare(
        `INSERT INTO work_orders (id, mission_id, title, kind, assigned_role, assignee_peer_id, deps_json, required_tags_json, est_tokens, priority, status, result_summary, branch, last_progress_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        w.id,
        w.missionId,
        w.title,
        w.kind,
        w.assignedRole,
        w.assigneePeerId,
        JSON.stringify(w.deps),
        JSON.stringify(w.requiredTags),
        w.estTokens,
        w.priority,
        w.status,
        w.resultSummary,
        w.branch,
        w.lastProgressAt,
        w.createdAt,
        w.updatedAt,
      );
  }

  private updateWorkOrderRow(w: WorkOrder): void {
    this.db
      .prepare(
        `UPDATE work_orders SET title=?, kind=?, assigned_role=?, assignee_peer_id=?, deps_json=?, required_tags_json=?, est_tokens=?, priority=?, status=?, result_summary=?, branch=?, last_progress_at=?, updated_at=?
         WHERE id=?`,
      )
      .run(
        w.title,
        w.kind,
        w.assignedRole,
        w.assigneePeerId,
        JSON.stringify(w.deps),
        JSON.stringify(w.requiredTags),
        w.estTokens,
        w.priority,
        w.status,
        w.resultSummary,
        w.branch,
        w.lastProgressAt,
        w.updatedAt,
        w.id,
      );
  }

  private loadMission(id: string): Mission | null {
    const row = this.db
      .prepare(`SELECT * FROM missions WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return mapMission(row);
  }

  private loadWorkOrder(id: string): WorkOrder | null {
    const row = this.db
      .prepare(`SELECT * FROM work_orders WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return mapWorkOrder(row);
  }

  private deleteWorkOrder(workOrderId: string): void {
    this.db.prepare(`DELETE FROM work_orders WHERE id = ?`).run(workOrderId);
  }

  private listWorkOrders(missionId: string): WorkOrder[] {
    const rows = this.db
      .prepare(`SELECT * FROM work_orders WHERE mission_id = ? ORDER BY created_at`)
      .all(missionId) as Record<string, unknown>[];
    return rows.map(mapWorkOrder);
  }
}

function mapMission(row: Record<string, unknown>): Mission {
  const id = row.id as string;
  return {
    id,
    title: row.title as string,
    intent: row.intent as string,
    acceptance: JSON.parse(row.acceptance_json as string) as string[],
    state: row.state as MissionState,
    leadPeerId: row.lead_peer_id as string,
    planVersion: row.plan_version as number,
    repoRef: (row.repo_ref as string) ?? null,
    recordSpaceRef:
      (row.record_space_ref as string) ?? `aima://missions/${id}`,
    recordSpaceGitRemote: (row.record_space_git_remote as string) ?? null,
    teamId: (row.team_id as string) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export { depsSatisfied, hasCycle };

function mapWorkOrder(row: Record<string, unknown>): WorkOrder {
  return {
    id: row.id as string,
    missionId: row.mission_id as string,
    title: row.title as string,
    kind: row.kind as WorkOrderKind,
    assignedRole: (row.assigned_role as MemberRole) ?? null,
    assigneePeerId: (row.assignee_peer_id as string) ?? null,
    deps: JSON.parse(row.deps_json as string) as string[],
    requiredTags: JSON.parse(row.required_tags_json as string) as string[],
    estTokens: (row.est_tokens as number) ?? null,
    priority:
      typeof row.priority === "number"
        ? (row.priority as number)
        : DEFAULT_WORK_ORDER_PRIORITY,
    status: row.status as WorkOrderStatus,
    resultSummary: (row.result_summary as string) ?? null,
    branch: (row.branch as string) ?? null,
    lastProgressAt: (row.last_progress_at as string) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

function depsSatisfied(wo: WorkOrder, all: WorkOrder[]): boolean {
  if (wo.deps.length === 0) return true;
  const byId = new Map(all.map((o) => [o.id, o]));
  return wo.deps.every((d) => byId.get(d)?.status === "succeeded");
}

function hasActiveWork(orders: WorkOrder[]): boolean {
  return orders.some(
    (o) =>
      o.status === "running" ||
      o.status === "accepted" ||
      o.status === "offered",
  );
}

function hasCycle(orders: WorkOrder[]): boolean {
  const graph = new Map(orders.map((o) => [o.id, o.deps]));
  const visiting = new Set<string>();
  const done = new Set<string>();

  const dfs = (id: string): boolean => {
    if (done.has(id)) return false;
    if (visiting.has(id)) return true;
    visiting.add(id);
    for (const d of graph.get(id) ?? []) {
      if (dfs(d)) return true;
    }
    visiting.delete(id);
    done.add(id);
    return false;
  };

  for (const id of graph.keys()) {
    if (dfs(id)) return true;
  }
  return false;
}