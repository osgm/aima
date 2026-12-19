# 待开发与实现缺口（GAP）

> **状态（v1.0）**：M0–M2.5 与 H1 Hub 主路径已在代码落地；下文「仍缺」为增强或运维项，非阻断联调。

**基线**：`dev` 分支，`at-mcp` server 0.2.0；libp2p TCP + mDNS + `/aima/1.0.0` + 可选 Hub。

---

## 1. 总览

| 维度 | 完成度 | 说明 |
|------|--------|------|
| 单机 Mission / DAG | ~95% | 增量 `apply_plan`、`at_mission_plan` 校验 |
| P2P 组队 / 工单 | ~85% | Team sync、offer/accept/result、Mission 镜像更新 |
| 调度 / Policy | ~85% | preflight、握手租约、token 记账、connected 过滤 |
| 握手 / 记录空间 | ~85% | 本地 Git 记录仓、sync、result.json |
| Hub H1 | ~70% | Presence、Mission PUT/GET、Relay 登记 |
| GossipSub / 子协议 | 刻意未做 | 单播 + 文档降级，见 [DESIGN.md](./DESIGN.md) §6 |
| 应用层签名 | 未做 | 仍依赖 Noise；可选后续 Ed25519 |
| 测试 | ~60% | 调度/握手/状态机单测；无双进程 E2E |
| 发布 | 运维 | npm tag / `@aitama/mcp` 发布待维护者操作 |

---

## 2. MCP 工具

| Tool | 状态 |
|------|------|
| 组网 / Team / Mission / 工单 / preflight / stale / redispatch | ✅ |
| `at_mission_plan` / `at_work_order_get` / `at_mission_handoff` | ✅ |
| `at_mission_sync_record_space` / `at_mission_hub_publish` | ✅ |
| Resource `aima://missions/{missionId}` | ✅ |
| `AimaError` code（部分工具 `[code]` 前缀） | ⚠️ 未全覆盖 |

---

## 3. 仍可选增强

| 项 | 说明 |
|----|------|
| GossipSub capability | 保持 25s 单播；规模大时再上 epidemic |
| `/aima/task/*` 多子协议 | 单协议 JSONL 已够用 |
| CID / IPFS 大文件 | `artifactRefs.cid` 字段已留，无节点实现 |
| `at-executor` 独立进程 | 仍为 Host Agent |
| 双进程 MCP E2E | CI 可选后做 |
| npm Release、Topics | [OSS-STANDARD.md](./OSS-STANDARD.md) |

---

## 4. P0–P3 路线图

```
P0–P3  ✅ 已实现（见 CHANGELOG / README）
P4    文档化单播降级（本文 §3）
P5    发布与 npm（维护者）
```

---

*GAP v1.0 — 与当前 `dev` 源码同步*