# 发布检查清单（维护者）

> 用户安装说明见 [USER-GUIDE.md](./USER-GUIDE.md)；开源门面见 [OSS-STANDARD.md](./OSS-STANDARD.md)。

---

## 发版前（代码）

- [ ] `npm run aima:preflight` 或至少 `typecheck` + `test` + `build`
- [ ] `npm run verify:mcp`（stdio + Windows spawn）
- [ ] 更新 `packages/at-mcp`（及依赖包）**version**，与 [CHANGELOG.md](../CHANGELOG.md) 一致
- [ ] `npm run aima:check:versions`（workspace 版本对齐）
- [ ] [GAP-ANALYSIS.md](./GAP-ANALYSIS.md) / [PRODUCT-ROADMAP.md](./PRODUCT-ROADMAP.md) 阶段描述仍诚实

---

## 发版（npm）

- [ ] `npm publish` — `@aitama/core` → `@aitama/network` → `@aitama/mcp`（按依赖顺序）
- [ ] 确认 `registry/mcp-server.json` 中 **version** 与 npm 一致
- [ ] 在干净环境验证：`npx -y @aitama/mcp@<version>` + `at_status`

---

## 发版（Git）

- [ ] CHANGELOG 定稿（`[Unreleased]` → 版本节）
- [ ] 打 tag `v0.0.x`，附 Release 说明（链到 GAP §3 / PRODUCT-ROADMAP「进行中」）
- [ ] 推送 `origin` + `gitee`（见 [OPEN-SOURCE.md](./OPEN-SOURCE.md)）
- [ ] GitHub Release 创建（可选附件：无，MCP 为 npm 分发）

---

## 发版后（产品）

- [ ] README / USER-GUIDE 中的「推荐钉版」示例是否更新
- [ ] Issue 模板中已知限制链到 GAP
- [ ] 可选：MCP Registry 提交 PR（`registry/mcp-server.json`）

---

## 首版尚未完成项（跟踪）

| 项 | 备注 |
|----|------|
| GitHub Topics / 描述 | `mcp`, `libp2p`, `multi-agent`, `collaboration` |
| 英文 README 小节 | OSS-STANDARD §1 |
| CI `npm audit` | 允许阶段性失败可接受 |
| 公开错误码表 | 从 `AimaError` 生成文档 |

---

*清单 v0.1 — 与 monorepo 发布流程同步维护*