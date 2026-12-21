# 产品路线图（用户视角）

> 实现细节与完成度估算见 [GAP-ANALYSIS.md](./GAP-ANALYSIS.md)；Hub 阶段见 [ROADMAP-PHASE-H2.md](./ROADMAP-PHASE-H2.md)。

---

## 已可用（日常使用）

| 能力 | 你能做什么 | 文档 |
|------|------------|------|
| **单机 Mission** | DAG 拆任务、本机 `next` / `complete`、增量改计划 | [USER-GUIDE §5](./USER-GUIDE.md#5-快速体验单机-mission) |
| **成员体验** | Agent 规则、`at_member_bootstrap`、配置页 v0.3 | [MEMBER-AGENT.md](./MEMBER-AGENT.md) |
| **局域网编组** | mDNS + Team 邀请码、自动调度、priority | [USER-GUIDE §7](./USER-GUIDE.md#7-局域网小队) |
| **派发预检** | `preflight`、握手租约、失败换候选人 | [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md) |
| **记录空间** | `.aima/missions/{id}/`、本地 `result.json` | [USER-GUIDE §14](./USER-GUIDE.md#14-记录空间与-git-同步) |
| **工单运维** | `cancel` / `active` / `check_stale` / `redispatch_stale` | [MCP-TOOLS.md](./MCP-TOOLS.md) |
| **无人值守** | `at-worker` + `AIMA_WORKER_EXEC` | [AT-WORKER.md](./AT-WORKER.md) |
| **npm 安装** | `npx @aitama/mcp@latest` | [HOST-SETUP.md](./HOST-SETUP.md) |

---

## 可联调（愿意自建基础设施）

| 能力 | 说明 | 文档 |
|------|------|------|
| **Hub H1** | Presence、Mission 快照、`at_mission_hub_publish` | [HUB-SERVER.md](./HUB-SERVER.md) |
| **Hub Team + WSS** | 跨网编组、`mission.updated` 自动落库 | [USER-GUIDE §8](./USER-GUIDE.md#8-跨网协作hub) |
| **Relay** | 辅助 NAT 穿透 | [HUB-DEPLOY.md](./HUB-DEPLOY.md) |
| **Git 记录仓** | `recordSpaceGitRemote` + `at_mission_sync_record_space` | [USER-GUIDE §14](./USER-GUIDE.md#14-记录空间与-git-同步) |
| **GitHub → Mission** | Webhook / Hub 收件箱 + `at_integration_*` | [USER-GUIDE §15](./USER-GUIDE.md#15-github-与集成收件箱) |
| **签名校验** | Hub `AIMA_HUB_REQUIRE_SIG` + `at-identity.json` | [ROADMAP-PHASE-H2.md](./ROADMAP-PHASE-H2.md) |
| **Hub Seed / 大产物** | `at_seed_*`、`@aitama/seed` | [USER-GUIDE §17](./USER-GUIDE.md#17-工单产物与-hub-seed) |

---

## 进行中 / 骨架已备

| 项 | 状态 | 预期价值 |
|----|------|----------|
| **GossipSub 调优** | 已实装，需多机验收 | mesh 参数、与 Hub/WSS 并存策略 |
| **Executor 其它 Host SDK** | Claude/Cline 待补 | Cursor 见 [CURSOR-EXECUTOR.md](./CURSOR-EXECUTOR.md) |
| **MCP Registry 正式上架** | `registry/mcp-server.json` 清单 | 宿主商店一键发现 **aima-at** |
| **统一错误码枚举** | 已有 `[code]` 前缀，未生成公开列表 | 宿主/SDK 可程序化分支 |

---

## 刻意后置（非当前版本承诺）

| 项 | 说明 |
|----|------|
| Hub 多副本 + Redis 横向 WSS | 大规模公网 SaaS 形态 |
| Jira Webhook | 与 GitHub 收件箱同模式 |
| GitLab Webhook | ✅ `POST /v1/webhooks/gitlab` |
| 嵌入式 IPFS 全节点 | 仅 CID / sha256 指针规范，不内嵌节点 |
| 算力市场 / Token 计费 | 非产品主语，见 [DESIGN.md §1.4](./DESIGN.md) |

---

## 文档与发布待补（面向维护者）

| 项 | 说明 |
|----|------|
| 英文 README / 手册 | [OSS-STANDARD.md §1](./OSS-STANDARD.md) |
| GitHub Release + Topics | 首版 tag 与仓库描述 |
| `npm audit` in CI | 可选 |
| [RELEASE-CHECKLIST.md](./RELEASE-CHECKLIST.md) | 发版前勾选 |

---

## 建议选型

```text
只有你 + 一个 IDE          → 单机 M0，不配 Hub
同桌 2–5 人、同一 WiFi      → 局域网 Team + 成员规则
异地 / 关 IDE 仍接单        → Hub + WSS + at-worker
Issue 驱动自动化            → Hub Webhook + integration inbox
```

---

*路线图随 `dev` 分支更新；安装行为以你本机 `@aitama/mcp` 版本为准。*