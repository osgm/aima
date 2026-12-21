# 待开发与实现缺口（GAP）

> **状态（v1.2）**：日常联调与成员 Worker 主路径已齐；下文为规模化与 Hub 增强项。

**基线**：`dev` 分支；`@aitama/mcp` **0.0.11+**；libp2p TCP + mDNS + `/aima/1.0.0` + 可选 Hub。  
**用户文档**：[USER-GUIDE.md](./USER-GUIDE.md)、[PRODUCT-ROADMAP.md](./PRODUCT-ROADMAP.md)、[HOST-SETUP.md](./HOST-SETUP.md)。

---

## 1. 总览

| 维度 | 完成度 | 说明 |
|------|--------|------|
| 单机 Mission / DAG | ~98% | 增量 `apply_plan`（新增 + 补丁 planned） |
| P2P 组队 / 工单 | ~90% | offer/accept/result/cancel、Team sync |
| 调度 / Policy | ~85% | preflight、握手租约、priority、capacity |
| 握手 / 记录空间 | ~85% | 本地 Git 记录仓 |
| Hub H1–H2 | ~82% | H2：Team/WSS/Seed/签名；见 [ROADMAP-PHASE-H2.md](./ROADMAP-PHASE-H2.md) |
| 成员体验 | ~90% | 规则模板、bootstrap、配置页 v0.3、at-worker |
| GossipSub / 子协议 | ~75% | `AIMA_GOSSIP=1` 启用 pubsub；默认仍单播 fanout |
| 应用层签名 | H2 | Ed25519 Hub `X-AT-*`；P2P 仍 Noise |
| 测试 | ~88% | 单测 + 双库 E2E + P2P E2E（mDNS + 直拨回退、`AIMA_SKIP_P2P_E2E`） |
| 发布 | ✅ | npm `@aitama/core@0.0.9` / `network@0.0.7` / `mcp@0.0.11`（以 registry 为准） |
| 产品文档 | ~85% | USER-GUIDE / HOST-SETUP / PRODUCT-ROADMAP；英文手册待补 |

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
| GossipSub 多机压测 / mesh 调参 | H2.4 后续 |
| IPFS 全节点 | [ROADMAP-PHASE-H2.md](./ROADMAP-PHASE-H2.md) H2.8 |
| P2P 仅登记不拉取 peer 产物 | 当前 Hub 镜像路径已闭环；纯 P2P 大文件仍后置 |
| Jira Webhook、Hub Redis 扩展 | H2 后期 |
| Executor 各 Host SDK 二进制 | [EXECUTOR-SDK.md](./EXECUTOR-SDK.md) |
| MCP Registry 正式上架 | 清单见 `registry/mcp-server.json` |
| 公开 `AimaError` 错误码表 | [ERROR-CODES.md](./ERROR-CODES.md)（与代码同步待自动化） |
| 英文 README / USER-GUIDE | [OSS-STANDARD.md](./OSS-STANDARD.md) §1 |

---

## 4. 路线图

```
M0–M2.5 + H1 + 成员 Worker + 配置页  ✅
增量 apply_plan + P2P E2E + 错误码     ✅
Hub H2（WSS/Seed/签名）                🚧 已启动
Gossip 实装 / IPFS / Registry 上架      按需
```

---

*GAP v1.2 — 与当前 `dev` 源码同步*