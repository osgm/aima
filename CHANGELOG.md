# Changelog

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.0.1] - 2026-12-19

### Added

- Monorepo：`@aima/core`、`@aima/network`、`@aima/mcp`、`@aima/hub`、`@aima/relay`、`@aima/executor`（占位）。
- **M2.5**：派发握手与租约、`at_mission_preflight`、记录空间（可选 Git remote）、`at_mission_sync_record_space`。
- MCP：handoff、plan 校验、hub publish、redispatch stale、Resource `aima://missions/{id}`。
- **Hub H1**：Presence、Mission 快照 API、Relay 登记。
- P2P：Team 同步、Lead accept、progress/stale、Hub 拨号与 `AIMA_PUBLIC_HOST`。
- 测试：调度器、握手租约、mission 图、hub、network advertise。
- 文档：`ARCHITECTURE.md`、更新 `GAP-ANALYSIS` / `MCP-TOOLS` / README。
- CI：`typecheck`、`test`、`build`。
- 许可：GPL-2.0（`LICENSE`、`NOTICE`）。

[Unreleased]: https://github.com/osgm/aima/compare/v0.0.1...dev
[0.0.1]: https://github.com/osgm/aima/releases/tag/v0.0.1