# 参与贡献

感谢你对 **aima（AI码 艾玛 / AT）** 的关注。本项目为 **GPL-2.0**，你提交的补丁将按同一许可证分发。

## 开始前

1. 阅读 [DESIGN.md](./docs/DESIGN.md) 与 [GAP-ANALYSIS.md](./docs/GAP-ANALYSIS.md)，了解产品与当前缺口。
2. 大功能请先开 Issue 或讨论，避免与 [路线图](./docs/DESIGN.md#十二分阶段实施路线) 冲突。
3. 安全相关问题请见 [SECURITY.md](./SECURITY.md)，**勿**在公开 Issue 中贴漏洞利用细节。

## 开发环境

- **Node.js** ≥ 20（推荐 22，与 CI 一致）
- Windows / macOS / Linux 均可；MCP 宿主不限（Cursor、Claude Desktop、Cline、自研等）

```bash
git clone https://github.com/osgm/aima.git
cd aima
git checkout dev
npm install
npm run typecheck
npm run test
npm run build
```

本地 MCP：在所用 Host 中配置 `@aitama/mcp`；Cursor 可复制 [`.cursor/mcp.json.example`](./.cursor/mcp.json.example) 为 `.cursor/mcp.json`。

## 分支与提交

| 分支 | 用途 |
|------|------|
| `dev` | 日常开发与 PR 目标分支 |
| `main` | 稳定发布（由维护者从 `dev` 合并） |

- 提交信息：简明说明 **为什么**（英文或中文均可，保持与历史风格一致即可）。
- 一个 PR 聚焦一个主题；大改动可拆分（见 [docs/OSS-STANDARD.md](./docs/OSS-STANDARD.md)）。

## 质量门禁（提交前自查）

```bash
npm run typecheck   # 必过
npm run test        # 必过（随用例增加而扩展）
npm run test:e2e:p2p   # libp2p 双节点（CI 默认 45s 连接超时 + 直拨回退）
npm run build       # 改动了 TS 源码时
```

libp2p E2E 环境变量（本地/CI 调试用）：

| 变量 | 说明 |
|------|------|
| `AIMA_SKIP_P2P_E2E=1` | 跳过 P2P 集成测（不推荐 CI 默认开） |
| `AIMA_P2P_E2E_TIMEOUT_MS` | mDNS 等待上限，默认 30000 |

- 状态机、调度、协议改动：**优先补** `packages/at-core` 或对应包的单元测试。
- 新增 MCP 工具：同步更新 `docs/DESIGN.md` §7 与 `README.md` Agent 流程（若影响用户路径）。

## Pull Request

1. Fork → 从 `dev` 拉功能分支 → push 到你的远程。
2. 打开 PR：**base = `dev`**，填写模板中的测试说明。
3. 维护者 review 后合并；双仓镜像由维护者推送到 Gitee（见 [OPEN-SOURCE.md](./docs/OPEN-SOURCE.md)）。

## 行为准则

请遵守 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)。

## 版权

贡献即表示你拥有提交内容的权利，并同意以 **GPL-2.0** 授权给本项目（与 [LICENSE](./LICENSE) 一致）。