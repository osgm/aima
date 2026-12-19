# 待开发与实现缺口（GAP）

> 对照 [DESIGN.md](./DESIGN.md)、[DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md) 与 `packages/*` 源码。  
> **基线**：`dev` 分支，`at-mcp` v0.2.0；网络为 libp2p TCP + mDNS + 单协议 `/aima/1.0.0`。

---

## 1. 总览

| 维度 | 设计目标 | 代码现状 | 完成度（粗估） |
|------|----------|----------|----------------|
| 单机 Mission / DAG | M0 | SQLite 状态机、deps 环检测 | ~85% |
| P2P 组队 / 工单 | M1 | offer/accept/result 单播 | ~50%（Team 跨机断裂） |
| 调度 / Policy | M2 | `dispatch_auto`、capability 轮询 | ~65% |
| 握手 / 记录空间 | M2.5 | **仅文档** | 0% |
| GossipSub / progress 协议 | §6 | **未实现** | 0% |
| Hub / Relay / CID | M3–M5 | **未实现** | 0% |
| 测试 / 迁移版本 | 工程 | **无测试**、无 schema 版本 | ~10% |

---

## 2. MCP 工具：设计 vs 已实现

| Tool（设计 §7） | 实现 | 缺口 |
|-----------------|------|------|
| `at_status` | ✅ | `phase` 固定 M0/M2，未反映握手/记录空间阶段 |
| `at_join_network` / `leave` / `list_peers` | ✅ | 见 §4 网络 |
| `at_set_member_policy` | ✅ | `tokenBudgetPerHour` 不扣减 |
| `at_team_*` | ⚠️ | **跨机 invite 不可用**（§3.1） |
| `at_mission_start` / `get` / `cancel` | ✅ | 无 `recordSpace` 字段 |
| `at_mission_apply_plan` | ⚠️ | **禁止二次规划**（`planVersion` 未落地） |
| `at_mission_dispatch` / `dispatch_auto` | ⚠️ | 无 preflight；不等 accept |
| `at_work_order_offer` / inbox / accept / reject | ⚠️ | Lead accept 同步缺失；reject 语义 |
| `at_work_order_next` / `complete` | ⚠️ | 无记录空间；result 字段不全 |
| `at_mission_integrate_done` | ✅ | 无验收项校验、无自动合并 |
| `at_mission_plan` | ❌ | 与 `apply_plan` 合并，缺「仅计划」 |
| `at_work_order_get` | ❌ | 用 `at_mission_get` 代替 |
| `at_dispatch_handshake` / `at_mission_preflight` | ❌ | [DISPATCH-AND-RESULTS](./DISPATCH-AND-RESULTS.md) |
| `at_mission_handoff` | ❌ | 双 Lead / 移交锁 |
| Resources `aima://missions/{id}` | ❌ | 无可订阅看板 |

**已实现但未写在设计表**：`at_mission_plan_and_dispatch`（apply + 本机 dispatch）。

---

## 3. 阻断级缺陷（双机联调）

### 3.1 Team 仅本机 SQLite — **已修（基础 P2P）**

**实现**：`team_announce` / `team_sync` / `team_member_join`；`TeamService.upsertTeam`；建队/入队后广播；新连接 `sendTeamSyncToPeer`。

**限制**：队友须 **先** `at_join_network` 并与创建者连通后，invite 才在 B 库可见；离线期间创建的团队依赖下次 `team_sync`。GossipSub `aima/team/v1` 仍为中长期。

### 3.2 Lead accept 未同步 — **已修**

`confirmRemoteOfferAccepted` + `network-runtime` 处理 `accepted: true`；单测见 `mission-accept.test.ts`。

### 3.3 reject 后再派 — **已修**

成员 `reject` **删除** 镜像工单；`receiveRemoteOffer` 允许覆盖原 `cancelled` 行。

### 3.4 mDNS 与连接状态 — **已修（基础）**

`peer:discovery` 尝试 `dial`；`RemotePeerView.connected` 标示 libp2p 连接。广播仍仅对 `connected` peer。

---

## 4. 网络与协议细节

### 4.1 已实现

- 协议：`AIMA_PROTOCOL_ID = "/aima/1.0.0"`（实现） vs 设计多子协议 `task/progress/payload`（未拆）。
- 消息类型：`presence` | `capability` | `work_order_offer` | `work_order_offer_response` | `work_order_result`（`messages.ts`）。
- Capability：**25s 轮询**向每个 `online` peer **单播**，非 GossipSub epidemic。
- Reach：`net-reach.ts` 私网/同网段/`linkQuality`（RTT 在 `send` 后更新）。

### 4.2 未实现

| 设计 | 说明 |
|------|------|
| `dispatch_handshake` / `ack` | [DISPATCH-AND-RESULTS](./DISPATCH-AND-RESULTS.md) |
| `/aima/task/progress/1.0.0` | 运行中心跳、Lead 超时改派 |
| `/aima/task/payload/1.0.0` | 大块；应用 Git/CID 指针 |
| Rendezvous / Circuit Relay v2 | M3 |
| Offer/Result **应用层签名** | §8，当前仅传输层 Noise |
| bootstrap multiaddr 导出 MCP | `at_join_network` 未返回可分享 dial 地址 |

### 4.3 `send()` 行为细节

- 每次 `dialProtocol` → 写一行 JSONL → `close stream`；**无流复用**。
- `readLoop` 异常 `.catch(() => {})` 静默；无背压/最大消息长度限制（恶意大 JSON 风险）。

---

## 5. 调度与 Policy 细节

### 5.1 `scheduler.ts`

- 梯队：`lan_same_subnet` → `lan` → `internet`（`enableInternet` 门闩）✅。
- `scorePeerForWorkOrder`：角色、标签、负载、`shell`+`trustedPeerIds` ✅。
- **缺口**：远程 peer **未**用 `kindAllowedForPeer`（成员侧 Policy）；`estTokens` 与静态 `tokenRemaining` 比较，**不记账**。
- `schedulerPeerFromSnapshot`：`tokenRemaining ?? 0` → 未收到 capability 的对端易被当成 0，**永不被选中**。

### 5.2 `member-policy.ts` — `shouldAutoAcceptOffer`

- 检查：`auto` 模式、并发、`leadIsTrusted`（含 `trustLan`）、shell、`requiredTags`。
- **未检查**：`assignedRole`、`estTokens`、`kind` 白名单（除 shell）、**仓库/记录空间就绪**。

### 5.3 `autoDispatchPlan`

- 本地：直接 `accepted`（跳过 offered）；远程：`prepareRemoteOffer` + 外层 `send` offer。
- **不等** accept / 握手；失败成员无自动换下一候选人（除非 Lead 重跑 dispatch）。

---

## 6. Mission / 工单数据一致性

| 场景 | 行为 | 风险 |
|------|------|------|
| `applyPlan` 第二次 | 抛错 *planVersion flow not implemented* | 无法增量规划 |
| `upsertMissionFromRemote` | mission 已存在则 **不更新** | Lead 改 intent 不同步成员 |
| `receiveRemoteOffer` | 插入工单；已存在且非 offered 抛错 | reject/重派困难 |
| `applyRemoteResult` | 要求 Lead 本地已有工单 | 仅靠 result 无法修复 Lead DB |
| `completeWorkOrder` | 仅 assignee | ✅；远程靠 `notifyLeadOfResult` |
| Mission `integrating` | 全部 WO `succeeded` 即进入 | 无独立 `qa` gate、`acceptance[]` 不校验 |

**WO_TRANSITIONS** 允许 `offered` → `succeeded`/`failed`，但正常路径未用；与 accept 缺失叠加时状态更乱。

---

## 7. M2.5+ 实施 checklist（实现细节）

### 7.1 派发前握手 — **已实现（基础）**

- [x] `dispatch_handshake` / `ack` + `evaluateDispatchHandshake`
- [x] MCP：`at_dispatch_handshake`、`at_mission_preflight`；`dispatch_auto` 默认 `preflight: true`
- [ ] 握手并发**租约**、失败后自动换下一候选人

### 7.2 记录空间 — **已实现（本地）**

- [x] `.aima/missions/{id}/results/{woId}/result.json`
- [x] `WorkOrderResultPacket` 扩展 + `complete` / `applyRemoteResult` 幂等
- [ ] Git push 同步、`at_mission_start` 的 `recordSpace` 配置

### 7.3 进度与改派 — **已实现（基础）**

- [x] `work_order_progress`、`last_progress_at` 迁移
- [x] `at_mission_check_stale` → `failed`

### 7.4 工程

- [x] `schema_migrations` + `user_version` 2
- [x] `npm run setup`、policy 单测
- [ ] 单测：`depsSatisfied`、`hasCycle`、`planAutoDispatch`、`WO_TRANSITIONS`、`net-reach`
- [ ] 集成测试：双进程 stdio MCP（可选后做）

---

## 8. 分阶段路线图（建议优先级）

```
P0  Lead accept 同步 + reject 语义 + Team 跨机同步 + discovery dial
P1  dispatch_handshake + preflight 嵌入 dispatch_auto
P2  记录空间 + result 字段 + Lead 幂等 apply
P3  progress + 超时改派 + token 记账
P4  GossipSub 或文档降级为「单播 capability」并优化 dial
P5  M3 Relay / M4 CID / at-executor / Hub 可选
```

---

## 9. 文档与产品表述待改

- [FLOWS.md](./FLOWS.md) §6 仍写 `at-network stub` — 已为 libp2p 实现。
- [DESIGN.md](./DESIGN.md) §十一 `at-network（M1 stub）` — 过时。
- [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md) §七 可链到本文 §3。

---

## 10. 标准开源项目（与实现并列）

工程与社区项见 **[OSS-STANDARD.md](./OSS-STANDARD.md)**。摘要：

| 已具备 | 仍缺 |
|--------|------|
| GPL、NOTICE、CONTRIBUTING、SECURITY、CoC | README 英文完整版、GitHub Topics |
| CI typecheck + test | CI build、`npm audit`、Release/tag |
| Issue/PR 模板、CHANGELOG | `docs/MCP-TOOLS.md`、npm 发布 `@aima/mcp` |
| 调度器单测 | mission 状态机 / 网络解析单测、E2E 双机 |

**原则**：对外宣称的里程碑须与 [README](../README.md)「诚实阶段」及本文 §1 一致，避免「M2 完成」而双机 Team 不可用。

---

*版本 v0.2 — 与代码审阅日期同步*