# Changelog

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Added

- **P0–P3（基础）**：握手/preflight、记录空间、`work_order_progress`、token 扣减、`at_mission_check_stale`、`npm run setup`、schema 迁移。
- **P0 联调**：Team P2P 同步、`confirmRemoteOfferAccepted`、reject 删镜像、mDNS dial、`list_peers.connected`。
- 开源协作文件：`CONTRIBUTING.md`、`SECURITY.md`、`CODE_OF_CONDUCT.md`、Issue/PR 模板。
- `@aima/core` 调度器单元测试（`node:test`）。
- [docs/OSS-STANDARD.md](./docs/OSS-STANDARD.md) 开源成熟度清单。
- [docs/GAP-ANALYSIS.md](./docs/GAP-ANALYSIS.md) 实现缺口与 P0 缺陷说明。
- [docs/DISPATCH-AND-RESULTS.md](./docs/DISPATCH-AND-RESULTS.md) 派发握手与记录空间设计。

### Changed

- README 与路线图表述与当前实现阶段对齐。

### Known gaps

- 双机 Team invite、Lead accept 同步等见 [GAP-ANALYSIS §3](./docs/GAP-ANALYSIS.md#3-阻断级缺陷双机联调前建议先修)。

## [0.0.1] - 2026-12-19

### Added

- Monorepo：`@aima/core`、`@aima/network`、`@aima/mcp`、`@aima/executor`（占位）。
- MCP：Mission / 工单、`at_join_network`、Team、`at_mission_dispatch_auto`、Member Policy。
- libp2p：TCP、Noise、mDNS、工单 offer/accept/result 单播。
- 文档：`DESIGN.md`、`FLOWS.md`、`HUB-SERVER.md`、`OPEN-SOURCE.md`。
- CI：GitHub Actions `typecheck`。
- 许可：GPL-2.0（`LICENSE`、`NOTICE`）。

[Unreleased]: https://github.com/osgm/aima/compare/v0.0.1...dev
[0.0.1]: https://github.com/osgm/aima/releases/tag/v0.0.1