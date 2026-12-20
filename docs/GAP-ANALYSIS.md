# 待开发与实现缺口（GAP）

> **状态（v1.1）**：日常联调与成员 Worker 主路径已齐；下文为规模化与 Hub 增强项。

**基线**：`dev` 分支；`@aitama/mcp` 0.0.7+；libp2p TCP + mDNS + `/aima/1.0.0` + 可选 Hub。

---

## 1. 总览

| 维度 | 完成度 | 说明 |
|------|--------|------|
| 单机 Mission / DAG | ~98% | 增量 `apply_plan`（新增 + 补丁 planned） |
| P2P 组队 / 工单 | ~90% | offer/accept/result/cancel、Team sync |
| 调度 / Policy | ~85% | preflight、握手租约、priority、capacity |
| 握手 / 记录空间 | ~85% | 本地 Git 记录仓 |
| Hub H1 | ~70% | Presence、Mission 快照、Relay |
| 成员体验 | ~90% | 规则模板、bootstrap、配置页 v0.3、at-worker |
| GossipSub / 子协议 | 刻意未做 | 单播够用，见 [DESIGN.md](./DESIGN.md) §6 |
| 应用层签名 | 未做 | 仍依赖 Noise |
| 测试 | ~88% | 单测 + 双库 E2E + P2P E2E（mDNS + 直拨回退、`AIMA_SKIP_P2P_E2E`） |
| 发布 | ✅ | npm `@aitama/core@0.0.6` / `network@0.0.5` / `mcp@0.0.8` |

---

## 2. MCP 工具

| Tool | 状态 |
|------|------|
| 组网 / Team / Mission / 工单 / preflight / stale / redispatch | ✅ |
| `priority` / `at_work_order_cancel` / `at_work_order_active` | ✅ |
| `at_member_bootstrap` / MCP Apps 配置页 | ✅ |
| `AimaError` `[code]` | ✅ 全部 tool 统一 `installMcpToolErrorHandling` |

---

## 3. 仍可选增强（非日常阻断）

| 项 | 说明 |
|----|------|
| Hub WSS / 会话 CRUD / 种子 blob / Ed25519 | [HUB-SERVER.md](./HUB-SERVER.md) 草案 |
| GossipSub、IPFS CID | 规模化 |
| 各 Host 官方 Executor SDK | `@aitama/executor` 仅 `runWorkerExecCommand` |
| GitHub/Jira Webhook → Mission | 集成层 |
| MCP Registry / topics | [OSS-STANDARD.md](./OSS-STANDARD.md) |

---

## 4. 路线图

```
M0–M2.5 + H1 + 成员 Worker + 配置页  ✅
增量 apply_plan + P2P E2E + 错误码     ✅
Hub 增强 / 外仓集成                    按需
```

---

*GAP v1.1 — 与当前 `dev` 源码同步*