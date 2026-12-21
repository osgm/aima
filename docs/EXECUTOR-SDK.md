# AT Executor — 各 Host 适配（H2.6）

> **现状**：`@aitama/executor` 提供 `runWorkerExecCommand`；无人值守用 `at-worker` + `AIMA_WORKER_EXEC`。  
> **目标**：按 Host 提供薄适配层，把「工单就绪」桥接到各厂商 SDK / CLI，**不**替代 Host 内 Agent 规划。

## 适配接口（草案）

```typescript
export type HostExecutorAdapter = {
  hostId: string;
  /** 本机是否可无人值守 */
  canRunUnattended(): boolean;
  /** 执行一条工单（由 Host 拉起 Agent 或子进程） */
  runWorkOrder(ctx: {
    missionId: string;
    workOrderId: string;
    title: string;
    kind: string;
  }): Promise<{ summary: string; succeeded: boolean }>;
};
```

## Host 矩阵（计划）

| Host | 适配方式 | 阶段 |
|------|----------|------|
| Cursor | Rules + MCP；Worker 见 [CURSOR-EXECUTOR.md](./CURSOR-EXECUTOR.md) | ✅ |
| Claude Desktop | MCP + 用户确认 | H2.6 |
| Cline / Continue | MCP stdio | H2.6 |
| 自研编排器 | `@aitama/mcp` + `@aitama/seed` | H2.6 |

## 与 Worker 的关系

- `at-worker`：通用轮询 `inbox` / `next`，适合**任意**能执行 shell 的环境。  
- **Executor SDK**：在 Host 有官方 API 时，替代裸 `AIMA_WORKER_EXEC`，减少拼装成本。

## 参考

- [AT-WORKER.md](./AT-WORKER.md)
- [CURSOR-EXECUTOR.md](./CURSOR-EXECUTOR.md)
- [ERROR-CODES.md](./ERROR-CODES.md)
- `packages/at-executor/src/run-exec.ts`