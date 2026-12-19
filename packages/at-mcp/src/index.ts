#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAimaCore, type AimaContext } from "@aima/core";
import { AimaNetwork } from "@aima/network";
import { z } from "zod";
import { attachNetworkHandlers, notifyLeadOfResult } from "./network-runtime.js";
import {
  broadcastTeamAnnounce,
  broadcastTeamMemberJoin,
} from "./team-network.js";
import { runMissionPreflight, handshakeRemoteOffer } from "./preflight-bridge.js";
import {
  buildSchedulerPeers,
  resolveLeadDispatchNet,
  schedulerPeerForRemote,
  assertDispatchAllowed,
} from "./scheduler-bridge.js";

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
          hub: false,
        },
        teams: ctx.teams.listTeamIdsForPeer(node.peerId),
      });
    },
  );

  server.tool(
    "at_join_network",
    "启动 libp2p；join=true 时启用局域网 mDNS 发现（默认 true）",
    {
      join: z
        .boolean()
        .optional()
        .describe("是否入网并开启局域网发现，默认 true"),
    },
    async ({ join }) => {
      if (!network) {
        network = new AimaNetwork(ctx, ctx.dataDir);
        attachNetworkHandlers(ctx, network);
      }
      if (network.isRunning()) {
        return jsonText({
          already: true,
          peerId: network.getPeerId(),
          listen: network.getListenAddresses(),
        });
      }
      const info = await network.start({ enableMdns: join ?? true });
      return jsonText(info);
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
    },
    async (args) => {
      const mission = ctx.missions.startMission({
        intent: args.intent,
        title: args.title,
        acceptance: args.acceptance,
        repoRef: args.repoRef ?? null,
      });
      return jsonText({ mission });
    },
  );

  server.tool(
    "at_mission_apply_plan",
    "写入工单板 DAG（Host LLM 生成 JSON）",
    {
      missionId: z.string(),
      workOrders: z.array(workOrderInputSchema),
    },
    async ({ missionId, workOrders }) =>
      jsonText(ctx.missions.applyPlan(missionId, workOrders)),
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
      const preflightRows = usePreflight
        ? await runMissionPreflight(ctx, netwk, missionId, plan.remoteOffers)
        : [];
      const sent: string[] = [];
      const skipped: typeof preflightRows = [];
      if (!usePreflight) {
        for (const remote of plan.remoteOffers) {
          if (!remote.packet) continue;
          await netwk.send(remote.peerId, {
            type: "work_order_offer",
            payload: remote.packet,
          });
          sent.push(remote.workOrderId);
        }
      }
      for (const remote of plan.remoteOffers) {
        if (!usePreflight) continue;
        const row = preflightRows.find(
          (r) =>
            r.workOrderId === remote.workOrderId && r.peerId === remote.peerId,
        );
        if (!row?.canAccept) {
          if (row) skipped.push(row);
          continue;
        }
        const packet = ctx.missions.prepareRemoteOffer(
          remote.workOrderId,
          remote.peerId,
        );
        await netwk.send(remote.peerId, {
          type: "work_order_offer",
          payload: packet,
        });
        sent.push(remote.workOrderId);
      }
      return jsonText({
        ...plan,
        dispatchNet,
        peersUsed: peers.length,
        preflight: usePreflight ? preflightRows : undefined,
        skipped,
        offersSent: sent,
      });
    },
  );

  server.tool(
    "at_mission_preflight",
    "派发前握手矩阵（不派单）",
    { missionId: z.string(), team: z.string().optional() },
    async ({ missionId, team }) => {
      const netwk = getNetwork();
      const teamId = resolveTeamFilter(ctx, team);
      const peers = buildSchedulerPeers(ctx, netwk, teamId);
      const leadPolicy = ctx.policy.getPolicy();
      const dispatchNet = resolveLeadDispatchNet(ctx, undefined);
      const plan = ctx.missions.autoDispatchPlan(
        missionId,
        peers,
        leadPolicy,
        dispatchNet,
        { deferRemoteOffers: true },
      );
      const rows = await runMissionPreflight(ctx, netwk, missionId, plan.remoteOffers);
      return jsonText({ localAccepted: plan.localAccepted, preflight: rows });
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
    { missionId: z.string() },
    async ({ missionId }) => {
      const mission = ctx.missions.getMission(missionId);
      if (!mission) return jsonText({ error: "mission_not_found", missionId });
      return jsonText({
        mission,
        workOrders: ctx.missions.listWorkOrdersForMission(missionId),
      });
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
      return jsonText(result);
    },
  );

  server.tool(
    "at_mission_integrate_done",
    "Mission integrating → done",
    { missionId: z.string() },
    async ({ missionId }) =>
      jsonText({ mission: ctx.missions.markMissionDone(missionId) }),
  );

  server.tool(
    "at_mission_cancel",
    "取消 Mission",
    { missionId: z.string() },
    async ({ missionId }) =>
      jsonText({ mission: ctx.missions.cancelMission(missionId) }),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});