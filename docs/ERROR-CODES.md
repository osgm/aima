# MCP 错误码（`AimaError`）

工具失败时，Host 可见的 `Error.message` 常以 **`[code]`** 为前缀（见 `packages/at-mcp/src/mcp-server-wrap.ts`）。

## 核心错误码

| `code` | 含义 | 常见处理 |
|--------|------|----------|
| `mission_not_found` | Mission ID 不存在 | 检查 `missionId`、Hub `hubFallback` |
| `work_order_not_found` | 工单不存在 | 核对 `workOrderId` |
| `invalid_transition` | 状态机不允许的迁移 | `at_mission_get` 看工单 `status` |
| `network_not_started` | 未 `at_join_network` | 先组网 |
| `handshake_lease_missing` | 派发握手租约缺失 | 重新 `dispatch_auto` / `preflight` |
| `handshake_lease_mismatch` | 握手 ID 不一致 | Lead/成员时钟、重派 |
| `lead_only` | 非 Lead 调用 Lead 接口 | 确认本机为 Mission Lead |
| `acceptance_failed` | 验收未通过 | 补工单或改 `acceptance` |
| `plan_invalid` | 工单板 JSON 非法 | 先 `at_mission_plan` |
| `dispatch_forbidden` | 编组指定 Lead 策略拒绝 | `at_team_set_dispatch_policy` |
| `cancel_forbidden` | 无权取消工单 | Lead 或 assignee |
| `assignee_only` | 仅受托人可操作 | 在成员机 `next` |
| `work_order_immutable` | 已派发工单不可改计划 | 取消后重派或增量新 id |
| `mission_state_invalid` | Mission 阶段不对 | 如未 `integrating` 就 `integrate_done` |

## 非枚举 message（子串）

| 子串 | 场景 |
|------|------|
| `Network not started` | 未启动 libp2p |
| `Only Lead can auto-dispatch` | 非 Lead 调 `dispatch_auto` |
| `hubUrl or AIMA_HUB_URL required` | Hub 工具缺 URL |
| `GossipSub not active` | 未设 `AIMA_GOSSIP=1` 或入网前发布 |
| `[blob_not_on_hub]` | `at_seed_fetch` 时 Hub 无镜像 |

完整列表以 `@aitama/core` 的 `AimaErrorCode` 为准。