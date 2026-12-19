# Changelog

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.0.5] - 2026-12-20

### Fixed

- `@aitama/mcp`：将 `@modelcontextprotocol/sdk` **钉死为 1.12.0**（勿用 `^1.12.0` 拉到 1.32+，避免 `server/mcp.js` 子路径在部分安装/镜像下 ESM 解析失败）。

## [0.0.4] - 2026-12-20

### Changed

- npm scope **`@aitama`**（`core` / `network` / `mcp`）；MCP 配置示例与 README 同步。
- Windows：**Cursor 勿用裸 `npx`**，改用 [`config/mcp.npm.windows.example.json`](config/mcp.npm.windows.example.json)（`cmd /c npx`）；本仓开发用 `node` + `packages/at-mcp/bin/run.mjs`。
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