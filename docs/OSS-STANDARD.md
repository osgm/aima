# 开源项目成熟度清单

> aima 目标：成为可协作、可审计、可发布的 **标准 GPL 开源 MCP 项目**。  
> 技术缺口见 [GAP-ANALYSIS.md](./GAP-ANALYSIS.md)；维护流程见 [OPEN-SOURCE.md](./OPEN-SOURCE.md)。

---

## 1. 仓库门面（第一印象）

| 项 | 状态 | 说明 |
|----|------|------|
| README：定位、安装、快速开始 | ✅ | 含 5 分钟上手、npm 徽章 |
| 用户使用手册 | ✅ | [USER-GUIDE.md](./USER-GUIDE.md) |
| 宿主安装 / 产品路线图 | ✅ | [HOST-SETUP.md](./HOST-SETUP.md)、[PRODUCT-ROADMAP.md](./PRODUCT-ROADMAP.md) |
| README：徽章 CI | ✅ | `dev` 分支 workflow |
| LICENSE + NOTICE | ✅ | GPL-2.0 |
| CHANGELOG | ✅ | [CHANGELOG.md](../CHANGELOG.md) |
| 中英文 | ⚠️ | 主文档中文；PR/Issue 可双语，**对外 README 可加 English 小节** |
| 仓库描述 / Topics | ⬜ | GitHub：`mcp`, `libp2p`, `ai-agents`, `collaboration` |

---

## 2. 社区与治理

| 项 | 状态 | 文件 |
|----|------|------|
| 贡献指南 | ✅ | [CONTRIBUTING.md](../CONTRIBUTING.md) |
| 行为准则 | ✅ | [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) |
| 安全报告 | ✅ | [SECURITY.md](../SECURITY.md) |
| Issue 模板 | ✅ | `.github/ISSUE_TEMPLATE/` |
| PR 模板 | ✅ | `.github/pull_request_template.md` |
| MAINTAINERS / GOVERNANCE | ⬜ | 单维护者可暂不写；多人时补充 |

**分支策略（当前）**：`dev` 开发，`main` 发布；PR 目标 `dev`。

---

## 3. 工程与质量

| 项 | 状态 | 说明 |
|----|------|------|
| `engines.node` ≥ 20 | ✅ | root `package.json` |
| lockfile 提交 | ✅ | `package-lock.json` |
| CI：typecheck | ✅ | `.github/workflows/ci.yml` |
| CI：test | ✅ | `@aitama/core` 调度单测 |
| CI：build | ✅ | `ci.yml` 与 typecheck/test 同 job |
| ESLint / Prettier | ⬜ | 可选；`strict` TS 已兜底部分 |
| 依赖审计 | ⬜ | 建议 CI `npm audit --audit-level=high`（允许阶段性失败） |
| 预提交 hook | ⬜ | 可选 husky |

**版本号约定（待统一）**：

| 位置 | 当前 | 建议 |
|------|------|------|
| npm `0.0.1` | 包版本 | 与 git tag 一致 |
| MCP server `0.2.0` | 能力阶段 | 改为与 npm 同步，或文档写清「协议版本 ≠ 包版本」 |

---

## 4. 文档体系

| 文档 | 角色 |
|------|------|
| [DESIGN.md](./DESIGN.md) | 产品与协议 SOt |
| [FLOWS.md](./FLOWS.md) | 流程图 |
| [GAP-ANALYSIS.md](./GAP-ANALYSIS.md) | **实现真相** + P0 缺陷 |
| [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md) | M2.5 设计 |
| [OPEN-SOURCE.md](./OPEN-SOURCE.md) | 双仓推送 |
| **OSS-STANDARD.md**（本文） | 开源清单 |

**待补**：

- [x] `docs/MCP-TOOLS.md`：每个 `at_*` 参数与说明（错误码待统一枚举）。
- [x] `docs/ARCHITECTURE.md`：包边界摘要（可扩展依赖图）。
- [x] `docs/USER-GUIDE.md` / `HOST-SETUP.md` / `PRODUCT-ROADMAP.md`。
- [ ] 英文 `README.en.md` 或完整英文手册。
- [ ] `RELEASE-CHECKLIST.md` 发版时执行勾选 — 见 [RELEASE-CHECKLIST.md](./RELEASE-CHECKLIST.md)。

---

## 5. 发布与分发

| 项 | 状态 | 说明 |
|----|------|------|
| Git tag + GitHub Release | ⬜ | 首版 `v0.0.1` + 发布说明 |
| npm 发布 `@aitama/mcp` | ⬜ | 当前 `private` monorepo；发布前改 visibility、bin、`files` 字段 |
| Docker 镜像 | ⬜ | 非必须；MCP 多为本机 stdio |
| Cursor MCP Registry | ⬜ | 可选上架 |

**发布检查清单**：

1. `npm run typecheck && npm run test && npm run build`
2. 更新 CHANGELOG、打 tag
3. `origin` + `gitee` 推送 tag
4. GitHub Release 附「已知限制」链到 GAP §3

---

## 6. 产品与实现（开源可信度）

外部贡献者会认为「能跑、状态诚实」比门面更重要：

| 优先级 | 内容 | 文档 |
|--------|------|------|
| **P0** | Team 跨机、Lead accept、reject 再派、dial | ✅；步骤见 README / USER-GUIDE §7 |
| **P1** | handshake + 记录空间 | DISPATCH-AND-RESULTS |
| **P2** | 单测覆盖 `mission-service` 状态机、网络消息解析 | GAP §7.4 |
| **P3** | GossipSub 或设计降级说明 | DESIGN §6 |

---

## 7. 建议推进顺序（开源 + 产品一体）

```text
阶段 A — 开源基线（本文档 §1–3 打勾）
  → CONTRIBUTING / SECURITY / CI test / Issue 模板（已完成大部分）
  → README 诚实阶段 + CI badge + 首版 Release tag

阶段 B — 可联调（GAP P0）
  → 双机 demo 写进 README「验证场景」

阶段 C — 可贡献（测试 + MCP 工具文档）
  → mission 状态机测试、MCP-TOOLS.md

阶段 D — 可安装（npm / 版本统一）
  → 发布 @aitama/mcp、semver 与 CHANGELOG 联动
```

---

*清单版本 v0.1*