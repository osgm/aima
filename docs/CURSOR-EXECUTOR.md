# Cursor Executor 适配（H2.6）

> 通用 Worker 见 [AT-WORKER.md](./AT-WORKER.md)；协议见 [EXECUTOR-SDK.md](./EXECUTOR-SDK.md)。

Cursor 无官方「无人值守 Agent API」时，推荐 **成员规则 + MCP 工具** 交互；无人值守用 **`AIMA_WORKER_EXEC`** 调本机 CLI。

## 推荐分工

| 模式 | 配置 |
|------|------|
| **人在 IDE** | `.cursor/rules/aima-member.mdc` + 对话触发 `inbox` / `next` |
| **关 IDE 仍接单** | `at-worker` + `acceptWorkOrders: auto` + `AIMA_WORKER_EXEC` |

## 示例：`AIMA_WORKER_EXEC`

复制 [config/worker.cursor.example.env](../config/worker.cursor.example.env)，将 `AIMA_WORKER_EXEC` 指向仓库脚本或你自己的编排命令。

脚本可读环境变量：

- `AIMA_MISSION_ID`
- `AIMA_WORK_ORDER_ID`
- `AIMA_WORK_ORDER_TITLE`
- `AIMA_WORK_ORDER_KIND`

脚本职责：在本机仓库完成工单，并调用 MCP `at_work_order_complete`（或把结果写到约定路径再由另一进程 complete）。

示例 PowerShell 骨架见 [scripts/cursor-agent-exec.example.ps1](../scripts/cursor-agent-exec.example.ps1)（需按你环境替换为真实 Agent 启动方式）。

## `@aitama/executor`

```typescript
import { runWorkerExecCommand } from "@aitama/executor";

await runWorkerExecCommand(process.env.AIMA_WORKER_EXEC!, {
  missionId,
  workOrderId,
  title,
  kind,
  cwd: process.env.AIMA_PROJECT_ROOT,
});
```

`at-worker` 内建等价 spawn 逻辑；自定义编排器可复用该函数。

## 后续

- Claude Desktop / Cline：同样以 MCP + `AIMA_WORKER_EXEC` 或 Host 规则为主
- 官方 SDK 二进制：按 Host 分别发布，见 EXECUTOR-SDK 矩阵