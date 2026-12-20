# Changelog

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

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