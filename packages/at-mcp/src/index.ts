#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAimaCore } from "@aima/core";
import { z } from "zod";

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

async function main(): Promise<void> {
  const { missions } = createAimaCore();
  const server = new McpServer({
    name: "aima-at",
    version: "0.0.1",
  });

  server.tool(
    "at_status",
    "本节点与当前阶段能力（M0：本地 Lead/成员一体）",
    {},
    async () => {
      const node = missions.getOrCreateNodeProfile();
      return jsonText({
        phase: "M0",
        peerId: node.peerId,
        displayName: node.displayName,
        roles: node.roles,
        tags: node.tags,
        network: { connectedPeers: 0, hub: false },
      });
    },
  );

  server.tool(
    "at_mission_start",
    "开启新 Mission，本机为 Lead",
    {
      intent: z.string().describe("要完成的一件事"),
      title: z.string().optional(),
      acceptance: z.array(z.string()).optional().describe("验收条件"),
      repoRef: z.string().optional().describe("仓库引用或路径"),
    },
    async ({ intent, title, acceptance, repoRef }) => {
      const mission = missions.startMission({
        intent,
        title,
        acceptance,
        repoRef: repoRef ?? null,
      });
      return jsonText({ mission });
    },
  );

  server.tool(
    "at_mission_apply_plan",
    "写入工单板 DAG（由 Host Agent/LLM 生成后提交，不在 AT 内调用模型）",
    {
      missionId: z.string(),
      workOrders: z.array(workOrderInputSchema),
    },
    async ({ missionId, workOrders }) => {
      const result = missions.applyPlan(missionId, workOrders);
      return jsonText(result);
    },
  );

  server.tool(
    "at_mission_dispatch",
    "将依赖已满足的工单指派给本机成员（M0 本地闭环）",
    { missionId: z.string() },
    async ({ missionId }) => {
      const result = missions.dispatchLocal(missionId);
      return jsonText(result);
    },
  );

  server.tool(
    "at_mission_plan_and_dispatch",
    "apply_plan + dispatch 合并（须同时传入 workOrders）",
    {
      missionId: z.string(),
      workOrders: z.array(workOrderInputSchema),
    },
    async ({ missionId, workOrders }) => {
      missions.applyPlan(missionId, workOrders);
      const result = missions.dispatchLocal(missionId);
      return jsonText(result);
    },
  );

  server.tool(
    "at_mission_get",
    "Mission 与全部工单状态",
    { missionId: z.string() },
    async ({ missionId }) => {
      const mission = missions.getMission(missionId);
      if (!mission) {
        return jsonText({ error: "mission_not_found", missionId });
      }
      const workOrders = missions.listWorkOrdersForMission(missionId);
      return jsonText({ mission, workOrders });
    },
  );

  server.tool(
    "at_work_order_next",
    "获取下一条待本机执行的 running 工单（若无 accepted 则不会自动创建）",
    { missionId: z.string() },
    async ({ missionId }) => {
      const workOrder = missions.nextReadyWorkOrder(missionId);
      return jsonText({ workOrder });
    },
  );

  server.tool(
    "at_work_order_complete",
    "完成工单；summary 由 Agent 填写（借鉴 agichan：以语义为准）",
    {
      workOrderId: z.string(),
      summary: z.string(),
      succeeded: z.boolean(),
      branch: z.string().optional(),
    },
    async ({ workOrderId, summary, succeeded, branch }) => {
      const result = missions.completeWorkOrder(workOrderId, {
        summary,
        succeeded,
        branch: branch ?? null,
      });
      return jsonText(result);
    },
  );

  server.tool(
    "at_mission_integrate_done",
    "Mission 处于 integrating 时标记交付完成",
    { missionId: z.string() },
    async ({ missionId }) => {
      const mission = missions.markMissionDone(missionId);
      return jsonText({ mission });
    },
  );

  server.tool(
    "at_mission_cancel",
    "取消 Mission 及未完成的工单",
    { missionId: z.string() },
    async ({ missionId }) => {
      const mission = missions.cancelMission(missionId);
      return jsonText({ mission });
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});