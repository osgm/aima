# AT Worker（无人值守接单）

成员机常驻进程：自动接 inbox、按 priority 执行 `next`、可选调用外部命令完成工单。与 MCP Host 并行或单独运行，共享同一 `AIMA_DATA_DIR` / `.aima/`。

## 启动

一键预设（MCP）：`at_member_bootstrap({ mode: "worker", installCursorRules: true })`。

本仓库：

```bash
npm run dev:worker
# 或 Windows：.\scripts\start-worker.ps1
```

发布后：

```bash
npx -y --package=@aitama/mcp@latest at-worker
# 或全局安装后：at-worker
```

## 环境变量

| 变量 | 说明 |
|------|------|
| `AIMA_DATA_DIR` | 数据目录，默认 `./.aima` |
| `AIMA_WORKER_POLL_MS` | 轮询间隔，默认 `3000` |
| `AIMA_WORKER_MISSION_ID` | 仅处理指定 Mission |
| `AIMA_WORKER_JOIN_NETWORK` | `1` 强制入网；`0` 仅本机库 |
| `AIMA_HUB_WSS_TEAM_ID` | Hub 编组 UUID；与 `AIMA_HUB_URL` 同设则自动 `mission.updated` 同步 |
| `AIMA_HUB_WSS_SYNC` | 默认同步到 SQLite；`0` 仅收事件不落库 |
| `AIMA_INTEGRATION_INBOX_POLL` | `1` 时每轮从 Hub 集成收件箱开 Mission |
| `AIMA_MISSION_FANOUT` | 默认 `1`；Hub 发布后向 peer 发 `mission_summary` |
| `AIMA_WORKER_DRY_RUN` | `1` 只打印将执行的工单，不 `complete` |
| `AIMA_WORKER_REQUIRE_EXEC` | 默认 **true**（未配置 EXEC 时不假完成，退回 `accepted`） |
| `AIMA_WORKER_ALLOW_PLACEHOLDER_COMPLETE` | `1` 时允许无 EXEC 占位 complete（仅联调） |
| `AIMA_WORKER_EXEC` | shell 命令；可用 env `AIMA_MISSION_ID`、`AIMA_WORK_ORDER_ID` 等 |
| `AIMA_WORKER_CWD` | 执行钩子时的 cwd |
| `AIMA_HUB_URL` / `AIMA_AUTO_JOIN_NETWORK` | 与 MCP 相同，跨网接单 |

## 策略

`at_set_member_policy` 中 `acceptWorkOrders: auto` 时，Worker 会自动 `accept` inbox 邀约。

未设置 `AIMA_WORKER_EXEC` 时，Worker 仍会把工单标为成功并写占位摘要；生产环境应配置钩子（调用 Host Agent CLI 或自建脚本再调 MCP `complete`）。

## 与算力池

多台机器各跑 **Worker + 入网 + auto policy**，Lead 使用 `at_mission_dispatch_auto`；用 `priority` 区分冒烟与正式任务，用 `at_work_order_cancel` 释放卡住的槽位。