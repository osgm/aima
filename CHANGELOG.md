# Changelog

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.0.14] - 2026-12-21

### Added

- GitLab Issue Webhook：`POST /v1/webhooks/gitlab`、`at_integration_gitlab_start`；收件箱 `source: gitlab`。
- [DEMO-LAN.md](./docs/DEMO-LAN.md) 局域网双机 + Gossip 验收剧本。

### Changed

- `@aitama/core` **0.0.10** — `parseGitlabWebhook` / `verifyGitlabToken`。
- `at_integration_inbox_pull` 同时处理 GitHub 与 GitLab 项。

## [0.0.13] - 2026-12-21

### Added

- `@aitama/network` **0.0.9**：`AIMA_GOSSIP=1` 时 libp2p **GossipSub**（`aima/capability/v1`、`aima/mission/summary/v1`）。
- [CURSOR-EXECUTOR.md](./docs/CURSOR-EXECUTOR.md)、`worker.cursor.example.env`；[ERROR-CODES.md](./docs/ERROR-CODES.md)。

### Changed

- Mission P2P fanout：Gossip 开启时经 pubsub 发布摘要，否则仍为 connected 单播。

## [0.0.12] - 2026-12-21

### Added

- 产品文档：`USER-GUIDE`、`HOST-SETUP`、`PRODUCT-ROADMAP`、`RELEASE-CHECKLIST`；README 面向发布重构。
- `@aitama/network`：**0.0.8** — `locateHubSeed` / `getHubBlob` Hub 客户端。
- `@aitama/seed`：**0.0.2**（npm 首发）— `fetchWorkOrderArtifact`；与 Hub blob 闭环。
- `@aitama/mcp`：**0.0.12** — `at_seed_publish_artifact` / `at_seed_locate` / `at_seed_fetch`。

## [0.0.11] - 2026-12-20

### Added

- `at_integration_github_start` / `at_integration_inbox_pull`；Hub `/v1/integrations/inbox`。
- P2P `mission_summary` fanout（`AIMA_MISSION_FANOUT`）；配置页 Hub Team / WSS / Gossip 开关。
- GitHub Webhook 解析迁至 `@aitama/core`。

## [0.0.10] - 2026-12-20

### Added

- MCP：`at_hub_team_create` / `at_hub_team_join` / `at_hub_wss_watch|stop|status`。
- `@aitama/core` **0.0.8**：`syncFromHubSnapshot`；`hubFallback` / WSS 自动落库。
- Worker / MCP：`AIMA_HUB_WSS_TEAM_ID` 自动订阅 Hub 信令。

## [0.0.9] - 2026-12-20

### Added

- **阶段 H2 启动**：[ROADMAP-PHASE-H2.md](docs/ROADMAP-PHASE-H2.md)。
- `@aitama/core` **0.0.7**：Ed25519 `at-identity.json`、`buildAtAuthCanonical`。
- `@aitama/hub` **0.0.2**：Team CRUD、Mission PATCH、WSS、`/v1/seeds` + blobs、GitHub Webhook 草案。
- `@aitama/network` **0.0.6**：Hub 签名请求、WSS 客户端、Gossip 占位。
- `@aitama/seed`：工单制品 CID + Hub mirror。
- `registry/mcp-server.json`、`docs/EXECUTOR-SDK.md`。

## [0.0.8] - 2026-12-20

### Added

- 全部 MCP 工具统一 `[code]` 错误包装（`mcp-server-wrap`）。
- P2P E2E：mDNS 超时后 **127.0.0.1 直拨回退**；`AIMA_SKIP_P2P_E2E` / `AIMA_P2P_E2E_TIMEOUT_MS`。
- `work_order_result` / `work_order_cancel` 发送 **3 次指数退避重试**。
- `@aitama/mcp` 单元测 `mcp-tool-errors.test.ts`。

## [0.0.7] - 2026-12-20

### Added

- `@aitama/core` **0.0.6**：工单 `priority`、`cancelWorkOrder`、增量 `apply_plan`、`AimaError` 扩展。
- `@aitama/network` **0.0.5**：`work_order_cancel` 线协议、`connectToPeerListen`。
- `@aitama/mcp` **0.0.7**：`at_work_order_cancel` / `at_work_order_active`、`at_member_bootstrap`、MCP Apps 配置页 v0.3、`at-worker`。
- 无人值守 Worker（[AT-WORKER.md](docs/AT-WORKER.md)）、成员 Agent 规则（[MEMBER-AGENT.md](docs/MEMBER-AGENT.md)）、Hub 部署（[HUB-DEPLOY.md](docs/HUB-DEPLOY.md)）。
- libp2p 双节点 E2E：`npm run test:e2e:p2p`；`@aitama/executor` `runWorkerExecCommand`。

### Fixed

- Lead 侧 `applyRemoteResult` 可从 `offered`/`accepted` 落终态（P2P 回传）。

## [0.0.5] - 2026-12-20

### Fixed

- `@aitama/mcp`：将 `@modelcontextprotocol/sdk` **钉死为 1.12.0**（勿用 `^1.12.0` 拉到 1.32+，避免 `server/mcp.js` 子路径在部分安装/镜像下 ESM 解析失败）。

## [0.0.4] - 2026-12-20

### Changed

- npm scope **`@aitama`**（`core` / `network` / `mcp`）；MCP 配置示例与 README 同步。
- Windows：部分 MCP Host **勿用裸 `npx`**，改用 [`config/mcp.npm.windows.example.json`](config/mcp.npm.windows.example.json)（`cmd /c npx`）；本仓开发用 `node` + `packages/at-mcp/bin/run.mjs`。
- `@aitama/mcp`：`bin/run.mjs` 入口；`npm run verify:mcp` 自检脚本。

## [0.0.1] - 2026-12-19

### Added

- Monorepo：`@aitama/core`、`@aitama/network`、`@aitama/mcp`、`@aitama/hub`、`@aitama/relay`、`@aitama/executor`（占位）。
- **M2.5**：派发握手与租约、`at_mission_preflight`、记录空间（可选 Git remote）、`at_mission_sync_record_space`。
- MCP：handoff、plan 校验、hub publish、redispatch stale、Resource `aima://missions/{id}`。
- **Hub H1**：Presence、Mission 快照 API、Relay 登记。
- P2P：Team 同步、Lead accept、progress/stale、Hub 拨号与 `AIMA_PUBLIC_HOST`。
- 测试：调度器、握手租约、mission 图、hub、network advertise。
- 文档：`ARCHITECTURE.md`、更新 `GAP-ANALYSIS` / `MCP-TOOLS` / README。
- CI：`typecheck`、`test`、`build`。
- 许可：GPL-2.0（`LICENSE`、`NOTICE`）。

[Unreleased]: https://github.com/osgm/aima/compare/v0.0.5...dev
[0.0.5]: https://github.com/osgm/aima/compare/v0.0.4...v0.0.5
[0.0.4]: https://github.com/osgm/aima/compare/v0.0.1...v0.0.4
[0.0.1]: https://github.com/osgm/aima/releases/tag/v0.0.1