# 架构概览

```text
packages/
  at-core/     SQLite 状态机、调度、握手、记录空间（文件 + 可选 Git）
  at-network/  libp2p 单协议 /aima/1.0.0、Hub HTTP 客户端
  at-mcp/      MCP stdio 工具与 Resources（aima://missions/{id}）
  at-hub/      可选 Presence + Mission 快照 + Relay 登记
  at-relay/    Circuit relay 进程脚手架
  at-executor/ 可选：按 MCP Host 适配执行入口（M0–M2 由 Host Agent 直接完成工单）
```

**数据流**：Lead `at_mission_start` → `apply_plan` → `dispatch_auto`（preflight + offer）→ 成员 `accept` → `complete` → 记录空间 + P2P `work_order_result`。

**权威性**：工单板以 Lead SQLite 为准；产物以 `.aima/missions/{id}/`（及可选 Git remote）为准；Hub 仅辅助发现。

详见 [FLOWS.md](./FLOWS.md)、[GAP-ANALYSIS.md](./GAP-ANALYSIS.md)。