# 架构概览

> 使用者只需安装 `@aitama/mcp`；Hub/Relay 为可选自建组件。安装见 [HOST-SETUP.md](./HOST-SETUP.md)。

## 包职责

```text
packages/
  at-core/     SQLite 状态机、调度、握手、记录空间（文件 + 可选 Git）
  at-network/  libp2p 单协议 /aima/1.0.0、Hub HTTP/WSS 客户端
  at-mcp/      MCP stdio 工具、MCP Apps 配置页、Resources（aima://missions/{id}）
  at-hub/      可选 Presence + Mission 快照 + Team/WSS + 集成收件箱
  at-relay/    Circuit relay 进程（NAT 辅助）
  at-seed/     工单产物 CID 与 Hub blob 索引（H2.3）
  at-executor/ 可选：Worker `AIMA_WORKER_EXEC` 辅助（Host Agent 仍为默认执行面）
```

## 运行时组件

| 组件 | 进程 | 说明 |
|------|------|------|
| **aima-at** | MCP 宿主子进程 stdio | 工具入口；数据默认 `.aima/` |
| **at-worker** | 独立 Node 进程 | 与 MCP 共享数据目录，无人值守接单 |
| **at-hub** / **at-relay** | 自建服务 | 跨网；见 [HUB-DEPLOY.md](./HUB-DEPLOY.md) |

## 数据流（组队）

```mermaid
sequenceDiagram
  participant L as Lead MCP
  participant P2P as libp2p
  participant M as Member MCP
  participant RS as 记录空间 / Git

  L->>L: start → apply_plan
  L->>P2P: dispatch_auto preflight + offer
  P2P->>M: work_order_offer
  M->>M: accept → next → 本机改代码
  M->>RS: complete 写 result
  M->>P2P: work_order_result
  P2P->>L: 同步状态
  L->>RS: sync_record_space 可选
```

## 权威性

| 数据 | 权威来源 |
|------|----------|
| 工单板状态机 | Lead 节点 SQLite（P2P 消息修订） |
| 工单产物 / 摘要 | `.aima/missions/{id}/`；可选 Git `recordSpaceGitRemote` |
| 跨网发现 / 快照 | Hub（非工单状态唯一源；成员可 `hubFallback` 拉取） |

详见 [FLOWS.md](./FLOWS.md)、[DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md)、[GAP-ANALYSIS.md](./GAP-ANALYSIS.md)。