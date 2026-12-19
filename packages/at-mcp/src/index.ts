#!/usr/bin/env node
import {
  McpServer,
  ResourceTemplate,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAimaCore, type AimaContext, isAimaError } from "@aitama/core";
import { AimaNetwork, fetchHubHealth, getHubMission } from "@aitama/network";
import {
  maybeAutoPublishMission,
  publishMissionToHub,
} from "./hub-bridge.js";
import { z } from "zod";
import { attachNetworkHandlers, notifyLeadOfResult } from "./network-runtime.js";
import {
  broadcastTeamAnnounce,
  broadcastTeamMemberJoin,
} from "./team-network.js";
import {
  runMissionPreflightDry,
  pickRemotePeerWithHandshake,
  handshakeRemoteOffer,
} from "./preflight-bridge.js";
import {
  buildSchedulerPeers,
  resolveLeadDispatchNet,
  schedulerPeerForRemote,
  assertDispatchAllowed,
} from "./scheduler-bridge.js";
import { ensureAimaNetwork, resolveNetworkEnv } from "./network-bootstrap.js";

const workOrderInputSchema = z.object({
  workOrderId: z.string().optional(),
  title: z.string(),
  kind: z.enum(["code_edit", "shell", "llm_only", "review"]),
  assignedRole: z
    .enum(["architect", "implementer", "reviewer", "qa", "integrator"])
    .optional(),
  deps: z.array(z.string()).optional(),
  requiredTags: z.array(z.string()).optional(),
  estTokens: z.number().int().optional(),
});

function jsonText(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isTeamUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

function resolveTeamFilter(
  ctx: AimaContext,
  team?: string,
): string | undefined {
  if (!team?.trim()) return undefined;
  const ref = team.trim();
  if (isTeamUuid(ref)) return ref;
  return ctx.teams.findTeamByInvite(ref)?.id ?? ref;
}

async function main(): Promise<void> {
  const ctx: AimaContext = createAimaCore();
  let network: AimaNetwork | null = null;

  const getNetwork = (): AimaNetwork => {
    if (!network?.isRunning()) {
      throw new Error("Network not started; call at_join_network first");
    }
    return network;
  };

  const server = new McpServer({
    name: "aima-at",
    version: "0.2.0",
  });

  server.tool(
    "at_status",
    "本节点、组网、策略与阶段",
    {},
    async () => {
      const node = ctx.missions.getOrCreateNodeProfile();
      const policy = ctx.policy.getPolicy();
      return jsonText({
        phase: network?.isRunning() ? "M2" : "M0",
        peerId: node.peerId,
        displayName: node.displayName,
        roles: node.roles,
        tags: node.tags,
        memberPolicy: policy,
        activeAssignments: ctx.missions.countActiveAssignments(node.peerId),
        network: {
          running: network?.isRunning() ?? false,
          listen: network?.getListenAddresses() ?? [],
          connectedPeers: network?.listPeers().length ?? 0,
          hubUrl: network?.getHubUrl() ?? process.env.AIMA_HUB_URL ?? null,
          shareableAddrs: network?.isRunning()
            ? network.getShareableListenAddresses()
            : [],
        },
        teams: ctx.teams.listTeamIdsForPeer(node.peerId),
      });
    },
  );

  server.tool(
    "at_join_network",
    "启动 libp2p；可选 Hub 登记；join=true 时启用 mDNS（默认 true）",
    {
      join: z
        .boolean()
        .optional()
        .describe("是否入网并开启局域网发现，默认 true"),
      hubUrl: z
        .string()
        .url()
        .optional()
        .describe("AT Hub 根地址；默认用环境变量 AIMA_HUB_URL"),
    },
    async ({ join, hubUrl }) => {
      const envHub = process.env.AIMA_HUB_URL?.trim();
      const result = await ensureAimaNetwork(
        ctx,
        network,
        () => new AimaNetwork(ctx, ctx.dataDir),
        {
          enableMdns: join ?? true,
          hubUrl: hubUrl ?? envHub,
        },
      );
      network = result.network;
      if (!result.started) {
        return jsonText({
          already: true,
          peerId: network.getPeerId(),
          listen: network.getListenAddresses(),
          hubUrl: network.getHubUrl() ?? null,
          shareableAddrs: network.getShareableListenAddresses(),
        });
      }
      return jsonText({
        ...result.info,
        hubUrl: network.getHubUrl() ?? null,
        shareableAddrs: network.getShareableListenAddresses(),
        hint: "跨网设 AIMA_PUBLIC_HOST；队友 at_join_network；at_list_peers 看 connected",
      });
    },
  );

  server.tool(
    "at_hub_ping",
    "检查 AT Hub 是否可达",
    {
      hubUrl: z.string().url().optional(),
    },
    async ({ hubUrl }) => {
      const target =
        hubUrl ?? network?.getHubUrl() ?? process.env.AIMA_HUB_URL?.trim();
      if (!target) {
        return jsonText({ ok: false, error: "no hubUrl configured" });
      }
      const ok = await fetchHubHealth(target);
      return jsonText({ ok, hubUrl: target });
    },
  );

  server.tool(
    "at_leave_network",
    "停止 libp2p",
    {},
    async () => {
      if (network?.isRunning()) {
        await network.stop();
      }
      return jsonText({ stopped: true });
    },
  );

  server.tool(
    "at_list_peers",
    "局域网已发现的 AT 节点",
    {},
    async () =>
      jsonText({
        peers: network?.listPeers() ?? [],
        hint: "reach/sameSubnet/linkQuality 用于派发优先级",
      }),
  );

  server.tool(
    "at_set_member_policy",
    "成员接单策略与角色/标签",
    {
      acceptWorkOrders: z.enum(["manual", "auto"]).optional(),
      maxConcurrent: z.number().int().min(1).optional(),
      tokenBudgetPerHour: z.number().int().optional(),
      trustLan: z.boolean().optional(),
      trustedPeerIds: z.array(z.string()).optional(),
      allowShellFromUntrusted: z.boolean().optional(),
      enableInternetDispatch: z.boolean().optional(),
      roles: z
        .array(
          z.enum([
            "architect",
            "implementer",
            "reviewer",
            "qa",
            "integrator",
          ]),
        )
        .optional(),
      tags: z.array(z.string()).optional(),
      displayName: z.string().optional(),
    },
    async (patch) => {
      const { roles, tags, displayName, ...policyPatch } = patch;
      if (displayName) {
        const node = ctx.missions.getOrCreateNodeProfile();
        ctx.missions.bindNetworkPeerId(node.peerId, displayName);
      }
      ctx.policy.updateProfile(roles, tags);
      const policy = ctx.policy.setPolicy(policyPatch);
      const node = ctx.missions.getOrCreateNodeProfile();
      return jsonText({ policy, profile: node });
    },
  );

  server.tool(
    "at_team_create",
    "创建 AI 团队",
    { name: z.string() },
    async ({ name }) => {
      const team = ctx.teams.createTeam(name);
      const node = ctx.missions.getOrCreateNodeProfile();
      const member = ctx.teams.joinTeam(team.id, node.peerId, node.displayName);
      if (network?.isRunning()) {
        await broadcastTeamAnnounce(network, team);
        await broadcastTeamMemberJoin(network, member);
      }
      return jsonText({
        team,
        hint: "队友 at_join_network 后 at_team_join({ team: inviteCode })",
      });
    },
  );

  server.tool(
    "at_team_join",
    "加入编组 team=邀请码或 team UUID；不填 team 则不入队（派发时不传 team 等同全网已连接节点）",
    {
      team: z
        .string()
        .optional()
        .describe("邀请码（如 A1B2C3D4）或 team UUID；省略表示仅使用全网调度范围"),
    },
    async ({ team: teamRef }) => {
      const node = ctx.missions.getOrCreateNodeProfile();
      if (!teamRef?.trim()) {
        return jsonText({
          joined: false,
          scope: "network",
          teamIds: ctx.teams.listTeamIdsForPeer(node.peerId),
          hint:
            "未指定 team：未加入新编组。at_mission_dispatch_auto 不传 team 时，在全部 connected 节点中选人（不限小队）；要入队请传邀请码或 team UUID。",
        });
      }
      const ref = teamRef.trim();
      if (isTeamUuid(ref)) {
        const member = ctx.teams.joinTeam(ref, node.peerId, node.displayName);
        const team = ctx.teams.getTeam(ref);
        if (network?.isRunning() && team) {
          await broadcastTeamAnnounce(network, team);
          await broadcastTeamMemberJoin(network, member);
          await network.syncHubNow();
        }
        return jsonText({ team, member });
      }
      const result = ctx.teams.joinByInviteCode(
        ref,
        node.peerId,
        node.displayName,
      );
      if (network?.isRunning()) {
        await broadcastTeamAnnounce(network, result.team);
        await broadcastTeamMemberJoin(network, result.member);
        await network.syncHubNow();
      }
      return jsonText(result);
    },
  );

  server.tool(
    "at_team_roster",
    "团队成员（本地登记 + 在线节点）",
    { teamId: z.string() },
    async ({ teamId }) => {
      const members = ctx.teams.listMembers(teamId);
      const online = (network?.listPeers() ?? []).filter((p) =>
        p.teamIds.includes(teamId),
      );
      return jsonText({ teamId, members, onlinePeers: online });
    },
  );

  server.tool(
    "at_mission_start",
    "开启新 Mission，本机为 Lead",
    {
      intent: z.string(),
      title: z.string().optional(),
      acceptance: z.array(z.string()).optional(),
      repoRef: z.string().optional(),
      recordSpaceGitRemote: z
        .string()
        .optional()
        .describe("可选：Mission 记录仓 Git 远程 URL"),
    },
    async (args) => {
      const mission = ctx.missions.startMission({
        intent: args.intent,
        title: args.title,
        acceptance: args.acceptance,
        repoRef: args.repoRef ?? null,
        recordSpaceGitRemote: args.recordSpaceGitRemote ?? null,
      });
      await maybeAutoPublishMission(ctx, mission.id, network);
      return jsonText({ mission });
    },
  );

  server.tool(
    "at_mission_plan",
    "仅校验工单板（不写库）",
    {
      missionId: z.string(),
      workOrders: z.array(workOrderInputSchema),
    },
    async ({ missionId, workOrders }) =>
      jsonText(ctx.missions.validatePlan(missionId, workOrders)),
  );

  server.tool(
    "at_mission_apply_plan",
    "写入工单板 DAG（Host LLM 生成 JSON）",
    {
      missionId: z.string(),
      workOrders: z.array(workOrderInputSchema),
    },
    async ({ missionId, workOrders }) => {
      const out = ctx.missions.applyPlan(missionId, workOrders);
      await maybeAutoPublishMission(ctx, missionId, network);
      return jsonText(out);
    },
  );

  server.tool(
    "at_mission_dispatch",
    "将就绪工单指派给本机",
    { missionId: z.string() },
    async ({ missionId }) =>
      jsonText(ctx.missions.dispatchLocal(missionId)),
  );

  server.tool(
    "at_mission_dispatch_auto",
    "自动指派：局域网→同网段→（可选）互联网按 linkQuality",
    {
      missionId: z.string(),
      team: z
        .string()
        .optional()
        .describe("仅在该编组内选人；省略=全部已连接节点（全网）"),
      enableInternet: z
        .boolean()
        .optional()
        .describe("是否启用互联网节点；默认 false 或用策略 enableInternetDispatch"),
      preflight: z
        .boolean()
        .optional()
        .describe("远程派发前先握手，默认 true"),
    },
    async ({ missionId, team, enableInternet, preflight }) => {
      const netwk = getNetwork();
      const teamId = resolveTeamFilter(ctx, team);
      const peers = buildSchedulerPeers(ctx, netwk, teamId);
      const leadPolicy = ctx.policy.getPolicy();
      const dispatchNet = resolveLeadDispatchNet(ctx, enableInternet);
      const usePreflight = preflight ?? true;
      const plan = ctx.missions.autoDispatchPlan(
        missionId,
        peers,
        leadPolicy,
        dispatchNet,
        { deferRemoteOffers: usePreflight },
      );
      const mission = ctx.missions.getMission(missionId)!;
      const localPeerId = ctx.missions.getOrCreateNodeProfile().peerId;
      const sent: string[] = [];
      const preflightLog: Awaited<
        ReturnType<typeof pickRemotePeerWithHandshake>
      >["log"] = [];
      const unresolved: string[] = [];

      if (!usePreflight) {
        for (const remote of plan.remoteOffers) {
          if (!remote.packet) continue;
          await netwk.send(remote.peerId, {
            type: "work_order_offer",
            payload: remote.packet,
          });
          sent.push(remote.workOrderId);
        }
      } else {
        const woIds = [...new Set(plan.remoteOffers.map((r) => r.workOrderId))];
        for (const workOrderId of woIds) {
          const wo = ctx.missions.getWorkOrder(workOrderId);
          if (!wo) continue;
          const { peerId, handshakeId, log } =
            await pickRemotePeerWithHandshake(
            ctx,
            netwk,
            mission,
            wo,
            peers,
            leadPolicy,
            dispatchNet,
            localPeerId,
          );
          preflightLog.push(...log);
          if (!peerId || !handshakeId) {
            unresolved.push(workOrderId);
            continue;
          }
          const packet = ctx.missions.prepareRemoteOffer(workOrderId, peerId, {
            handshakeId,
            requireHandshake: true,
            leaseValidator: (w, p, h) =>
              ctx.handshakes.consumeLeadLease(w, p, h),
          });
          await netwk.send(peerId, {
            type: "work_order_offer",
            payload: packet,
          });
          sent.push(workOrderId);
        }
      }

      await maybeAutoPublishMission(ctx, missionId, network);
      return jsonText({
        ...plan,
        dispatchNet,
        peersUsed: peers.length,
        preflightLog: usePreflight ? preflightLog : undefined,
        offersSent: sent,
        unresolvedWorkOrders: unresolved,
      });
    },
  );

  server.tool(
    "at_mission_preflight",
    "派发前握手矩阵（干跑，不改工单板）",
    { missionId: z.string(), team: z.string().optional() },
    async ({ missionId, team }) => {
      const netwk = getNetwork();
      const teamId = resolveTeamFilter(ctx, team);
      const peers = buildSchedulerPeers(ctx, netwk, teamId);
      const leadPolicy = ctx.policy.getPolicy();
      const dispatchNet = resolveLeadDispatchNet(ctx, undefined);
      const dry = await runMissionPreflightDry(
        ctx,
        netwk,
        missionId,
        peers,
        leadPolicy,
        dispatchNet,
      );
      return jsonText({ dryRun: true, ...dry });
    },
  );

  server.tool(
    "at_dispatch_handshake",
    "单工单对单节点握手",
    {
      workOrderId: z.string(),
      peerId: z.string(),
    },
    async ({ workOrderId, peerId }) => {
      const netwk = getNetwork();
      const wo = ctx.missions.getWorkOrder(workOrderId);
      if (!wo) throw new Error(`Work order not found: ${workOrderId}`);
      const mission = ctx.missions.getMission(wo.missionId);
      if (!mission) throw new Error("Mission not found");
      const lead = ctx.missions.getOrCreateNodeProfile().peerId;
      const row = await handshakeRemoteOffer(
        ctx,
        netwk,
        mission,
        wo,
        peerId,
        lead,
      );
      return jsonText(row);
    },
  );

  server.tool(
    "at_work_order_progress",
    "成员上报工单进度（本机 + 通知 Lead）",
    {
      workOrderId: z.string(),
      message: z.string(),
    },
    async ({ workOrderId, message }) => {
      const wo = ctx.missions.recordWorkOrderProgress(workOrderId, message);
      if (!wo) throw new Error(`Work order not found: ${workOrderId}`);
      const mission = ctx.missions.getMission(wo.missionId);
      if (mission && network?.isRunning()) {
        const node = ctx.missions.getOrCreateNodeProfile();
        if (mission.leadPeerId !== node.peerId) {
          await network.send(mission.leadPeerId, {
            type: "work_order_progress",
            payload: {
              missionId: wo.missionId,
              workOrderId,
              message,
            },
          });
        }
      }
      return jsonText({ workOrder: wo });
    },
  );

  server.tool(
    "at_mission_load_result",
    "从本机记录空间读取工单 result.json",
    {
      missionId: z.string(),
      workOrderId: z.string(),
    },
    async ({ missionId, workOrderId }) =>
      jsonText({
        result: ctx.missions.loadResultFromRecordSpace(missionId, workOrderId),
      }),
  );

  server.tool(
    "at_mission_check_stale",
    "将长时间无进度的 running/accepted 标为 failed",
    {
      missionId: z.string(),
      staleMinutes: z.number().int().min(1).optional(),
    },
    async ({ missionId, staleMinutes }) => {
      const ms = (staleMinutes ?? 30) * 60_000;
      const failed = ctx.missions.failStaleWorkOrders(missionId, ms);
      return jsonText({ failed });
    },
  );

  server.tool(
    "at_mission_redispatch_stale",
    "stale 标 failed 后，将失败工单重置为 planned 便于重派",
    { missionId: z.string(), staleMinutes: z.number().int().min(1).optional() },
    async ({ missionId, staleMinutes }) => {
      const ms = (staleMinutes ?? 30) * 60_000;
      const failed = ctx.missions.failStaleWorkOrders(missionId, ms);
      const reset = ctx.missions.resetFailedWorkOrdersForRedispatch(missionId);
      return jsonText({ failed, reset });
    },
  );

  server.tool(
    "at_mission_sync_record_space",
    "Git pull/push Mission 记录仓（需 start 时配置 recordSpaceGitRemote）",
    { missionId: z.string() },
    async ({ missionId }) =>
      jsonText(ctx.missions.syncMissionRecordSpace(missionId)),
  );

  server.tool(
    "at_mission_hub_publish",
    "向 Hub 登记 Mission 快照（发现用）",
    {
      missionId: z.string(),
      hubUrl: z.string().url().optional(),
    },
    async ({ missionId, hubUrl }) => {
      const result = await publishMissionToHub(
        ctx,
        missionId,
        network,
        hubUrl,
      );
      if (!result.published) {
        throw new Error(result.reason ?? "publish failed");
      }
      return jsonText(result);
    },
  );

  server.tool(
    "at_mission_hub_fetch",
    "从 Hub 拉取 Mission 快照（本地无库时可恢复看板）",
    {
      missionId: z.string(),
      hubUrl: z.string().url().optional(),
    },
    async ({ missionId, hubUrl }) => {
      const url =
        hubUrl ??
        network?.getHubUrl() ??
        process.env.AIMA_HUB_URL?.trim();
      if (!url) throw new Error("hubUrl or AIMA_HUB_URL required");
      const snapshot = await getHubMission(url, missionId);
      if (!snapshot) {
        return jsonText({ found: false, missionId, hubUrl: url });
      }
      return jsonText({ found: true, hubUrl: url, snapshot });
    },
  );

  server.tool(
    "at_mission_handoff",
    "将 Lead 移交给另一 peerId",
    {
      missionId: z.string(),
      newLeadPeerId: z.string(),
    },
    async ({ missionId, newLeadPeerId }) => {
      try {
        return jsonText({
          mission: ctx.missions.handoffMission(missionId, newLeadPeerId),
        });
      } catch (e) {
        if (isAimaError(e)) {
          throw new Error(`[${e.code}] ${e.message}`);
        }
        throw e;
      }
    },
  );

  server.tool(
    "at_work_order_get",
    "单条工单",
    { workOrderId: z.string() },
    async ({ workOrderId }) => {
      const wo = ctx.missions.getWorkOrder(workOrderId);
      if (!wo) return jsonText({ error: "work_order_not_found", workOrderId });
      return jsonText({ workOrder: wo });
    },
  );

  server.tool(
    "at_work_order_offer",
    "Lead：向远程成员邀约工单（须已 at_join_network）",
    {
      workOrderId: z.string(),
      peerId: z.string(),
      enableInternet: z.boolean().optional(),
    },
    async ({ workOrderId, peerId, enableInternet }) => {
      const netwk = getNetwork();
      const dispatchNet = resolveLeadDispatchNet(ctx, enableInternet);
      const snap = schedulerPeerForRemote(netwk, peerId);
      if (snap) assertDispatchAllowed(snap, ctx.missions.getOrCreateNodeProfile().peerId, dispatchNet);
      const packet = ctx.missions.prepareRemoteOffer(workOrderId, peerId);
      await netwk.send(peerId, { type: "work_order_offer", payload: packet });
      return jsonText({ sent: true, dispatchNet, packet });
    },
  );

  server.tool(
    "at_work_order_inbox",
    "待接受的远程工单邀约",
    {},
    async () => jsonText({ offers: ctx.missions.listInboundOffers() }),
  );

  server.tool(
    "at_work_order_accept",
    "接受邀约工单",
    { workOrderId: z.string() },
    async ({ workOrderId }) => {
      const wo = ctx.missions.acceptInboundOffer(workOrderId);
      const mission = ctx.missions.getMission(wo.missionId);
      if (mission && network?.isRunning()) {
        await network.send(mission.leadPeerId, {
          type: "work_order_offer_response",
          payload: { workOrderId, accepted: true },
        });
      }
      return jsonText({ workOrder: wo });
    },
  );

  server.tool(
    "at_work_order_reject",
    "拒绝邀约工单",
    { workOrderId: z.string() },
    async ({ workOrderId }) => {
      const wo = ctx.missions.rejectInboundOffer(workOrderId);
      const mission = ctx.missions.getMission(wo.missionId);
      if (mission && network?.isRunning()) {
        await network.send(mission.leadPeerId, {
          type: "work_order_offer_response",
          payload: { workOrderId, accepted: false },
        });
      }
      return jsonText({ workOrder: wo });
    },
  );

  server.tool(
    "at_mission_plan_and_dispatch",
    "apply_plan + 本机 dispatch",
    {
      missionId: z.string(),
      workOrders: z.array(workOrderInputSchema),
    },
    async ({ missionId, workOrders }) => {
      ctx.missions.applyPlan(missionId, workOrders);
      return jsonText(ctx.missions.dispatchLocal(missionId));
    },
  );

  server.tool(
    "at_mission_get",
    "Mission 与工单",
    {
      missionId: z.string(),
      hubFallback: z
        .boolean()
        .optional()
        .describe("本地无时从 Hub 只读拉取快照"),
    },
    async ({ missionId, hubFallback }) => {
      const mission = ctx.missions.getMission(missionId);
      if (mission) {
        return jsonText({
          source: "local",
          mission,
          workOrders: ctx.missions.listWorkOrdersForMission(missionId),
        });
      }
      if (hubFallback) {
        const url =
          network?.getHubUrl() ?? process.env.AIMA_HUB_URL?.trim();
        if (url) {
          const snapshot = await getHubMission(url, missionId);
          if (snapshot) {
            return jsonText({ source: "hub", hubUrl: url, snapshot });
          }
        }
      }
      return jsonText({ error: "mission_not_found", missionId });
    },
  );

  server.tool(
    "at_work_order_next",
    "下一条本机待执行工单 → running",
    { missionId: z.string() },
    async ({ missionId }) =>
      jsonText({ workOrder: ctx.missions.nextReadyWorkOrder(missionId) }),
  );

  server.tool(
    "at_work_order_complete",
    "完成工单；写记录空间并回传 Lead",
    {
      workOrderId: z.string(),
      summary: z.string(),
      succeeded: z.boolean(),
      branch: z.string().optional(),
      gitCommit: z.string().optional(),
      recordSpaceRef: z.string().optional(),
    },
    async ({
      workOrderId,
      summary,
      succeeded,
      branch,
      gitCommit,
      recordSpaceRef,
    }) => {
      const result = ctx.missions.completeWorkOrder(
        workOrderId,
        {
          summary,
          succeeded,
          branch: branch ?? null,
          gitCommit: gitCommit ?? null,
          recordSpaceRef: recordSpaceRef ?? null,
        },
        { consumeTokens: (n) => ctx.policy.consumeTokens(n) },
      );
      if (network?.isRunning()) {
        await notifyLeadOfResult(network, ctx, result.resultPacket);
      }
      const wo = ctx.missions.getWorkOrder(workOrderId);
      if (wo) {
        await maybeAutoPublishMission(ctx, wo.missionId, network);
      }
      return jsonText(result);
    },
  );

  server.tool(
    "at_mission_integrate_done",
    "Mission integrating → done（默认校验全部工单 succeeded）",
    {
      missionId: z.string(),
      skipAcceptanceCheck: z.boolean().optional(),
    },
    async ({ missionId, skipAcceptanceCheck }) => {
      try {
        const mission = ctx.missions.markMissionDone(missionId, {
          skipAcceptanceCheck,
        });
        await maybeAutoPublishMission(ctx, missionId, network);
        return jsonText({
          mission,
        });
      } catch (e) {
        if (isAimaError(e)) throw new Error(`[${e.code}] ${e.message}`);
        throw e;
      }
    },
  );

  server.resource(
    "mission-board",
    new ResourceTemplate("aima://missions/{missionId}", { list: undefined }),
    async (uri, variables) => {
      const missionId = String(
        Array.isArray(variables.missionId)
          ? variables.missionId[0]
          : variables.missionId,
      );
      const mission = ctx.missions.getMission(missionId);
      if (!mission) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "application/json",
              text: JSON.stringify({ error: "mission_not_found", missionId }),
            },
          ],
        };
      }
      const workOrders = ctx.missions.listWorkOrdersForMission(missionId);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify({ mission, workOrders }, null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    "at_mission_cancel",
    "取消 Mission",
    { missionId: z.string() },
    async ({ missionId }) =>
      jsonText({ mission: ctx.missions.cancelMission(missionId) }),
  );

  const netEnv = resolveNetworkEnv();
  if (netEnv.autoJoin) {
    try {
      const result = await ensureAimaNetwork(
        ctx,
        network,
        () => new AimaNetwork(ctx, ctx.dataDir),
        {
          enableMdns: netEnv.enableMdns,
          hubUrl: netEnv.hubUrl,
        },
      );
      network = result.network;
      if (result.started) {
        console.error(
          `[aima-at] auto-joined network hub=${netEnv.hubUrl ?? ""} peer=${network.getPeerId()}`,
        );
      }
    } catch (err) {
      console.error("[aima-at] auto-join failed", err);
    }
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});