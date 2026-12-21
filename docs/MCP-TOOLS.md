# MCP 工具参考（aima-at）

> 实现入口：`packages/at-mcp/src/index.ts`。返回值均为 **JSON 文本**（MCP `content[0].text`）。  
> 失败时工具抛出 `Error("...")`（Host 可见 message）；**尚无**统一 `errorCode` 枚举（待开源迭代）。

**前置**：除单机 M0 流程外，组队/远程工单需先 `at_join_network`。

---

## 组网与本机

### `at_status`

本节点 peerId、策略、组网摘要。

| 参数 | 无 |

**返回要点**：`phase`（`M0` / `M2`）、`memberPolicy`、`activeAssignments`、`capacitySlots`（`maxConcurrent - activeAssignments`）、`network.running`、`network.hubUrl`（环境变量 `AIMA_HUB_URL` 或 join 时传入）、`teams`。

---

### `at_join_network`

启动 libp2p（默认 mDNS）；可选向 **AT Hub** 登记 presence。

| 参数 | 类型 | 说明 |
|------|------|------|
| `join` | boolean? | 是否入网并开局域网发现，默认 `true` |
| `hubUrl` | string? | Hub 根 URL；默认 `AIMA_HUB_URL` 环境变量 |

**环境变量**：`AIMA_HUB_URL`、`AIMA_AUTO_JOIN_NETWORK`（有 Hub 时默认自动 join）、`AIMA_PUBLIC_HOST`（公网 multiaddr 替换）、`AIMA_HUB_TOKEN`（与 Hub 一致时 Bearer）。

**返回**：`peerId`、`listen`、`shareableAddrs`、`hubUrl`、`hubRegistered` 等。已启动时 `already: true`。

---

### `at_hub_ping`

检查 Hub `GET /health` 是否可达。参数 `hubUrl?` 默认同上。

---

### `at_hub_team_create` / `at_hub_team_join`

在 Hub 创建或加入 **互联网编组**（`inviteCode`、`wssUrl`）。自动使用 `.aima/at-identity.json` 登记 Ed25519 公钥。

Lead：`at_hub_team_create` → `at_mission_start` 时在快照中带 `teamId`（`at_mission_hub_publish`）。

成员：`at_hub_team_join` → `at_hub_wss_watch({ teamId })` 订阅 `mission.updated` 并 **自动 sync 到本地库**。

环境变量：`AIMA_HUB_WSS_TEAM_ID` + `AIMA_HUB_URL` 可在 MCP/Worker 启动时自动 `watch`；`AIMA_HUB_WSS_SYNC=0` 关闭落库。配置页可填 **Hub Team UUID**、**mission_summary fanout**、**Gossip 实验**。

### `at_integration_github_start` / `at_integration_gitlab_start` / `at_integration_inbox_pull`

- GitHub：本地解析 Issue Webhook（`X-Hub-Signature-256` + `AIMA_GITHUB_WEBHOOK_SECRET`）。
- GitLab：`at_integration_gitlab_start`（`X-Gitlab-Token` + `AIMA_GITLAB_WEBHOOK_SECRET`）。
- Hub 收件箱：`at_integration_inbox_pull`（GitHub **与 GitLab**；Worker 可设 `AIMA_INTEGRATION_INBOX_POLL=1`）。

### `at_seed_publish_artifact` / `at_seed_locate` / `at_seed_fetch`

Hub 工单大产物（H2.3）：`sha256:` CID 登记 + 可选 Hub blob 镜像。

| 工具 | 参数要点 |
|------|----------|
| `at_seed_publish_artifact` | `filePath`；可选 `hubUrl`、`missionId`、`workOrderId`、`mirrorPolicy`（`hub_mirror` / `p2p_only`） |
| `at_seed_locate` | `cid`；返回 `record`、`hubHasBlob` |
| `at_seed_fetch` | `cid`；Hub 已镜像时返回 `base64` + `locate` |

需 `AIMA_HUB_URL` 或参数 `hubUrl`。

### `at_hub_wss_watch` / `at_hub_wss_stop` / `at_hub_wss_status`

管理 Hub WebSocket 信令订阅。

### `at_mission_hub_publish` / `at_mission_hub_fetch`

向 Hub 写入 / 拉取 Mission 快照（含工单摘要）。Lead 可用 `AIMA_HUB_AUTO_PUBLISH=true` 在计划/派发/完成时自动写入。

`at_mission_hub_fetch` 支持 `applyLocal: true` 落库。`at_mission_get({ hubFallback: true })` 会从 Hub 拉取并 **syncFromHubSnapshot**。

---

### `at_leave_network`

停止 libp2p。

---

### `at_list_peers`

已发现节点（含 `reach`、`sameSubnet`、`linkQuality`、`roles`、`tags`、`teamIds`）。

**注意**：看 `connected` 字段；仅 `connected: true` 适合派发/广播。

---

### `at_set_member_policy`

成员接单策略与本机角色/标签。

| 参数 | 说明 |
|------|------|
| `acceptWorkOrders` | `manual` \| `auto` |
| `maxConcurrent` | 并发工单上限 |
| `tokenBudgetPerHour` | 每小时 token 预算；完成工单会 `consumeTokens`，调度看 **有效剩余** |
| `trustLan` / `trustedPeerIds` | Lead 信任 |
| `allowShellFromUntrusted` | 是否接远程 shell 类工单 |
| `enableInternetDispatch` | Lead 自动派发默认是否含互联网节点 |
| `roles` / `tags` / `displayName` | 名册与调度匹配 |

---

### `at_config_open`

打开本机可视化配置页（`ui://aima-at/config.html`）。**仅支持 MCP Apps 的宿主**会内嵌渲染；其他宿主仍返回 JSON 摘要。

页面能力（v0.3）：

- **状态条**：阶段、并发槽位、组网、peerId
- **分页**：快捷预设 / 身份 / 接单 / 组网 / **Worker**
- **快捷**：`at_member_bootstrap`（成员·Worker·Lead）、`at_hub_ping`、`at_join_network`、`at_work_order_active` 列表
- **保存**：`at_config_save` 写入 `.aima/runtime-config.json` 与策略库

`at_config_get` 额外返回：`paths`（dataDir、projectRoot）、`worker`（轮询、EXEC、requireExec 等）、`live`（实时 activeAssignments、connectedPeers 等）。

`at_config_save` 可改：身份与策略字段，以及 `projectRoot`、`hubUrl` / `hubToken` / 组网开关、**`workerPollMs` / `workerExec` / `workerRequireExec` / `workerJoinNetwork` / `workerDryRun`**。Hub Token 只写不回显。

---

## Team（P2P `team_*` 同步 + presence）

### `at_team_create`

| 参数 | 说明 |
|------|------|
| `name` | 编组名称 |
| `designatedLeadMode?` | `true`：仅 **指定 Lead** 可对该编组 `at_mission_start(team=…)`；**创建者自动成为首位 Lead** |

**返回**：`team`（含 `inviteCode`、`designatedLeadMode`、`leadPeerIds`）。队友需 **先** `at_join_network` 并与本机连通后，方可 `at_team_join`（`team_announce` / `team_sync`）。

### `at_team_set_dispatch_policy`

| 参数 | 说明 |
|------|------|
| `teamId` | 编组 UUID |
| `designatedLeadMode` | 是否启用指定 Lead 模式 |
| `leadPeerIds` | 可派发的 peerId 列表（**可多个**；须已是编组成员） |

**权限**：编组创建者，或（已开启指定 Lead 时）当前 Lead 列表中的节点。变更后 `team_announce` 同步。

### `at_team_join`

| 参数 | 说明 |
|------|------|
| `team` | 可选。邀请码或 team UUID；**省略**时不入队，返回 `scope: network` 说明 |

**不填 `team` 不是「加入全网编队」**：只是未绑定编组；**自动派发**时请用 `at_mission_dispatch_auto` **不传 `team`**，即在全部 `connected` 节点里调度。

### `at_team_roster`

| 参数 | `teamId` |

**返回**：`members`（本机 SQLite）、`onlinePeers`（presence 中带该 `teamId` 的节点）。

---

## Mission

### `at_mission_start`

| 参数 | `intent`（必填）、`title?`、`acceptance?[]`、`repoRef?`、`recordSpaceGitRemote?`（Mission 记录仓 Git URL）、`team?`（邀请码或 UUID） |

本机为 **Lead**。状态 `planning`。若编组 **designatedLeadMode** 且本机不在 `leadPeerIds`，调用失败（`dispatch_forbidden`）。

**未绑编组**：不传 `team` 时与原先一致，任意节点可随时起 Mission（非编组范围）。

### `at_mission_plan`

| 参数 | `missionId`、`workOrders[]` |

仅 **校验** 工单板 JSON（不写库）。适合大模型生成计划后先 dry-run，再 `apply_plan`。

### `at_mission_apply_plan`

| 参数 | `missionId`、`workOrders[]` |

工单字段：`workOrderId?`、`title`、`kind`、`assignedRole?`、`deps?`、`requiredTags?`、`estTokens?`、`priority?`（整数，**越大越先**派发与 `at_work_order_next`）。

**增量**：已有工单时可 **新增** `workOrderId`；对 **`planned` / `failed` 且无 assignee** 的工单可 **同 id 补丁**（改 `title`、`priority`、`deps` 等）。已派发工单不可改。

### `at_mission_get`

| 参数 | `missionId` |

### `at_mission_cancel`

取消 Mission 及非终端工单。

### `at_mission_dispatch`

将就绪工单 **全部接在本机**（`planned`/`failed` 且 deps 满足 → `accepted`）。

### `at_mission_dispatch_auto`

Lead 自动选人并派发。

| 参数 | `missionId`、`team?`（省略=全部 **connected** 节点）、`enableInternet?`、`preflight?` |

| `preflight` | 默认 `true`：远程派发前对每个工单做 `dispatch_handshake`，失败则换下一候选人（最多 8 次） |
| `preflight: false` | 与旧行为接近：按调度矩阵直接 `work_order_offer`，不等握手 |

**返回**：`preflightLog`、`offersSent`、`unresolvedWorkOrders`（握手全失败时）。

### `at_mission_preflight`

干跑：对 `previewDispatchChoices` 里的远程指派逐条握手，**不改**工单板状态。

| 参数 | `missionId`、`team?` |

**返回**：`dryRun: true`、`choices`、`preflight`。

### `at_dispatch_handshake`

单工单对单 `peerId` 握手（调试或手动补跑）。

| 参数 | `workOrderId`、`peerId` |

### `at_mission_check_stale`

将长时间无 `progress` 的 `running` / `accepted` 标为 `failed`。

| 参数 | `missionId`、`staleMinutes?`（默认 30） |

### `at_mission_load_result`

从本机 `.aima/missions/{missionId}/results/{workOrderId}/result.json` 读取归档。

| 参数 | `missionId`、`workOrderId` |

### `at_mission_sync_record_space`

对配置了 `recordSpaceGitRemote` 的 Mission 执行 Git **pull/push** 记录仓。

| 参数 | `missionId` |

### `at_mission_redispatch_stale`

先将超时工单 `check_stale` 标为 `failed`，再把失败工单重置为 `planned` 便于重派。

| 参数 | `missionId`、`staleMinutes?`（默认 30） |

### `at_mission_plan_and_dispatch`

`apply_plan` + `dispatch_local` 组合。

### `at_mission_integrate_done`

Mission 须 `integrating` → `done`（无验收项自动校验）。

---

## 工单

### `at_work_order_offer`

Lead 向指定 `peerId` 发 offer。

| 参数 | `workOrderId`、`peerId`、`enableInternet?` |

### `at_work_order_inbox`

本机 `offered` 远程工单列表。

### `at_work_order_accept` / `at_work_order_reject`

成员接单或拒单；会向 Lead 发 `work_order_offer_response`。

Lead 接受后工单为 `accepted`（P2P `offer_response`）；成员 reject 后可再 offer。

### `at_work_order_next`

本机下一条 `accepted` → `running`（按 missionId）。

### `at_work_order_progress`

成员上报进度；本机更新 `last_progress_at`，并向 Lead 发 `work_order_progress`。

| 参数 | `workOrderId`、`message` |

### `at_work_order_complete`

| 参数 | `workOrderId`、`summary`、`succeeded`、`branch?`、`gitCommit?`、`recordSpaceRef?` |

写入记录空间；非 Lead 且已组网时向 Lead 发送完整 `work_order_result` 包。

### `at_member_bootstrap`

一键成员/Worker/Lead 预设：`member`/`worker` 设 `acceptWorkOrders: auto`；返回规则路径与 Worker 环境提示。`installCursorRules: true` 时复制到 `projectDir/.cursor/rules`（默认 `AIMA_PROJECT_ROOT` 或 cwd）。

### `at_work_order_active`

列出占槽工单（`offered`/`accepted`/`running`），按 **priority** 排序；配合 **cancel** 释放槽位。

### `at_work_order_cancel`

取消**单条**工单（非终端 → `cancelled`），释放受托人 `activeCount`。

| 参数 | `workOrderId`、`reason?` |

**权限**：Mission **Lead** 或当前 **assignee**。Lead 取消已派发到远程成员的工单时，向成员发送 P2P `work_order_cancel`。

---

更多工具与资源见 [DESIGN.md §7](./DESIGN.md)。握手与记录空间：[DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md)。

工具失败时 message 常以 **`[code]`** 前缀（如 `[network_not_started]`、`[plan_invalid]`）。

---

## 典型错误（message 子串）

| 场景 | 示例 |
|------|------|
| 未组网 | `Network not started` |
| 非 Lead 派发 | `Only Lead can auto-dispatch` |
| 互联网被禁 | `enableInternet=true` |
| 计划重复 | `Plan already applied` |
| 状态非法 | `Invalid transition` / `Cannot accept from status` |

---

*与 `at-mcp` server 版本 0.2.0 同步；npm 包版本见根 `package.json`。*