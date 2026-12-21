# 局域网双机验收剧本

> 在无 Hub 或 Hub 仅作辅助时，用两台同事机器验证 **编组 → 派发 → 执行 → 结果回传**。默认路径见 [USER-GUIDE §7](./USER-GUIDE.md#7-局域网小队)。

**前提**：两台机 Node ≥ 20、`aima-at` 已启用、`cwd` 指向各自业务仓库 clone。

---

## A. 基础组队（必做）

### A1 Lead 机

1. Agent：`at_status` → `at_join_network`
2. `at_list_peers`（先可为空）
3. `at_team_create` → 记下 **inviteCode**
4. `at_mission_start`（`intent` 写清验收目标）
5. `at_mission_apply_plan`（2 条工单：一条本机、一条给成员）
6. `at_mission_preflight` → `at_mission_dispatch_auto`

### A2 成员机

1. 安装 [aima-member](../config/agent-rules/aima-member.mdc) 规则
2. `at_join_network` → `at_list_peers`（Lead **`connected: true`**）
3. `at_team_join`（邀请码）
4. `at_set_member_policy`（`acceptWorkOrders: manual` 或 `auto`）
5. `at_work_order_inbox` → `accept` → `next` → 改代码 → `complete`

### A3 Lead 验收

- `at_mission_get`：成员工单 `done`
- `at_mission_integrate_done`

**失败时**：`at_work_order_active`、`at_list_peers`（是否 `connected`）、成员是否在**本机**调了 `next`。

---

## B. Gossip 实验（可选，`AIMA_GOSSIP=1`）

两机 MCP `env` 增加：

```json
"AIMA_GOSSIP": "1"
```

重启 MCP 后重新 `at_join_network`。

1. Lead：`at_mission_hub_publish` 或触发会自动 fanout 的 `apply_plan`（需 `AIMA_MISSION_FANOUT` 非 `0`）
2. 成员：未手动拉 Hub 时，应通过 **gossip `mission_summary`** 在 `at_mission_get` / inbox 看到更新（需与 Lead 在同一 libp2p 连通分量）

**回退**：去掉 `AIMA_GOSSIP`，仍走 connected **单播** fanout。

---

## C. 无人值守成员（可选）

成员机：

```bash
npx -y --package=@aitama/mcp@latest at-worker
```

`acceptWorkOrders: auto` + 可选 `AIMA_WORKER_EXEC`（见 [CURSOR-EXECUTOR.md](./CURSOR-EXECUTOR.md)）。

---

## D. 记录时间与通过标准

| 步骤 | 预期 |
|------|------|
| 双机 `connected` | ≤ 2 min（同 WiFi、防火墙放行） |
| 派发 → 成员 `inbox` | ≤ 30 s |
| `complete` → Lead 状态 `done` | ≤ 1 min（P2P） |

---

*剧本版本 0.1 — 与 `@aitama/mcp` 0.0.13+ 对齐*