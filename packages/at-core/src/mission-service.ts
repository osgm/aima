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
  WorkOrderStatus,
} from "./types.js";

const TERMINAL_WO: WorkOrderStatus[] = [
  "succeeded",
  "failed",
  "cancelled",
];

const WO_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  planned: ["offered", "accepted", "cancelled"],
  offered: ["accepted", "cancelled"],
  accepted: ["running", "cancelled"],
  running: ["succeeded", "failed", "cancelled"],
  succeeded: [],
  failed: ["offered", "accepted", "cancelled"],
  cancelled: [],
};

export class MissionService {
  constructor(private readonly db: Database.Database) {}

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
      tags: ["cursor"],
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

  startMission(params: {
    intent: string;
    title?: string;
    acceptance?: string[];
    repoRef?: string | null;
  }): Mission {
    const node = this.getOrCreateNodeProfile();
    const now = new Date().toISOString();
    const mission: Mission = {
      id: uuidv4(),
      title: params.title ?? params.intent.slice(0, 80),
      intent: params.intent,
      acceptance: params.acceptance ?? [],
      state: "planning",
      leadPeerId: node.peerId,
      planVersion: 0,
      repoRef: params.repoRef ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.insertMission(mission);
    return mission;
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
    if (existing.length > 0) {
      throw new Error(
        "Plan already applied; increment planVersion flow not implemented in M0",
      );
    }

    const ids = new Set<string>();
    const now = new Date().toISOString();
    const created: WorkOrder[] = [];

    for (const wo of workOrders) {
      const id = wo.workOrderId ?? `wo-${uuidv4()}`;
      if (ids.has(id)) {
        throw new Error(`Duplicate workOrderId: ${id}`);
      }
      ids.add(id);
    }

    for (const wo of workOrders) {
      const id = wo.workOrderId ?? `wo-${uuidv4()}`;
      const deps = wo.deps ?? [];
      for (const d of deps) {
        if (!ids.has(d)) {
          throw new Error(`Unknown dependency ${d} for work order ${id}`);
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
        status: "planned",
        resultSummary: null,
        branch: null,
        createdAt: now,
        updatedAt: now,
      };
      this.insertWorkOrder(row);
      created.push(row);
    }

    if (hasCycle(created)) {
      throw new Error("Work order dependency cycle detected");
    }

    const updated: Mission = {
      ...mission,
      planVersion: mission.planVersion + 1,
      state: "planning",
      updatedAt: now,
    };
    this.updateMission(updated);
    return { mission: updated, workOrders: created };
  }

  dispatchLocal(missionId: string): { mission: Mission; offered: WorkOrder[] } {
    const mission = this.getMissionOrThrow(missionId);
    const node = this.getOrCreateNodeProfile();
    const orders = this.listWorkOrders(missionId);
    const offered: WorkOrder[] = [];
    const now = new Date().toISOString();

    for (const wo of orders) {
      if (wo.status !== "planned" && wo.status !== "failed") continue;
      if (!depsSatisfied(wo, orders)) continue;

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
    for (const wo of orders) {
      if (wo.assigneePeerId !== node.peerId) continue;
      if (wo.status !== "accepted") continue;
      return this.setWorkOrderStatus(wo, "running");
    }
    for (const wo of orders) {
      if (wo.status !== "accepted") continue;
      if (wo.assigneePeerId === node.peerId) continue;
      if (!depsSatisfied(wo, orders)) continue;
    }
    return null;
  }

  completeWorkOrder(
    workOrderId: string,
    params: { summary: string; succeeded: boolean; branch?: string | null },
  ): { workOrder: WorkOrder; mission: Mission } {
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
    return { workOrder: updatedWo, mission };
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
      this.updateWorkOrderRow(cancelled);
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

  markMissionDone(missionId: string): Mission {
    const mission = this.getMissionOrThrow(missionId);
    if (mission.state !== "integrating") {
      throw new Error("Mission must be in integrating to mark done");
    }
    const updated: Mission = {
      ...mission,
      state: "done",
      updatedAt: new Date().toISOString(),
    };
    this.updateMission(updated);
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
    if (!m) throw new Error(`Mission not found: ${missionId}`);
    return m;
  }

  private getWorkOrderOrThrow(id: string): WorkOrder {
    const w = this.loadWorkOrder(id);
    if (!w) throw new Error(`Work order not found: ${id}`);
    return w;
  }

  private insertMission(m: Mission): void {
    this.db
      .prepare(
        `INSERT INTO missions (id, title, intent, acceptance_json, state, lead_peer_id, plan_version, repo_ref, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        m.createdAt,
        m.updatedAt,
      );
  }

  private updateMission(m: Mission): void {
    this.db
      .prepare(
        `UPDATE missions SET title=?, intent=?, acceptance_json=?, state=?, plan_version=?, repo_ref=?, updated_at=?
         WHERE id=?`,
      )
      .run(
        m.title,
        m.intent,
        JSON.stringify(m.acceptance),
        m.state,
        m.planVersion,
        m.repoRef,
        m.updatedAt,
        m.id,
      );
  }

  private insertWorkOrder(w: WorkOrder): void {
    this.db
      .prepare(
        `INSERT INTO work_orders (id, mission_id, title, kind, assigned_role, assignee_peer_id, deps_json, required_tags_json, est_tokens, status, result_summary, branch, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        w.status,
        w.resultSummary,
        w.branch,
        w.createdAt,
        w.updatedAt,
      );
  }

  private updateWorkOrderRow(w: WorkOrder): void {
    this.db
      .prepare(
        `UPDATE work_orders SET title=?, kind=?, assigned_role=?, assignee_peer_id=?, deps_json=?, required_tags_json=?, est_tokens=?, status=?, result_summary=?, branch=?, updated_at=?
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
        w.status,
        w.resultSummary,
        w.branch,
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

  private listWorkOrders(missionId: string): WorkOrder[] {
    const rows = this.db
      .prepare(`SELECT * FROM work_orders WHERE mission_id = ? ORDER BY created_at`)
      .all(missionId) as Record<string, unknown>[];
    return rows.map(mapWorkOrder);
  }
}

function mapMission(row: Record<string, unknown>): Mission {
  return {
    id: row.id as string,
    title: row.title as string,
    intent: row.intent as string,
    acceptance: JSON.parse(row.acceptance_json as string) as string[],
    state: row.state as MissionState,
    leadPeerId: row.lead_peer_id as string,
    planVersion: row.plan_version as number,
    repoRef: (row.repo_ref as string) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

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
    status: row.status as WorkOrderStatus,
    resultSummary: (row.result_summary as string) ?? null,
    branch: (row.branch as string) ?? null,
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