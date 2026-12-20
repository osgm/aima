# aima — AI码 艾玛（AT）

[![CI](https://github.com/osgm/aima/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/osgm/aima/actions/workflows/ci.yml)

**协同开发 MCP**：通过标准 **Model Context Protocol**，把各开发者机器上、**任意 MCP 宿主**里的 AI Agent 编组成 **AI 团队**，合力完成一件开发事项（Mission）。**不绑定 Cursor**；Cursor 仅为常用配置示例之一。

| | |
|--|--|
| **MCP 名称** | AI码 艾玛 |
| **简称** | AT（Aima Team） |
| **许可** | [GPL-2.0](./LICENSE) |

**English (short)**：Aima Team (AT) is a **host-agnostic** MCP server: any MCP-compatible client can expose its agent as a team member for one **Mission** — shared plan, work orders, and P2P dispatch over libp2p (LAN-first). Execution stays on each machine’s **Host Agent**; AT is the coordination layer, not a single-IDE plugin.

## 当前能力（诚实阶段）

| 里程碑 | 状态 |
|--------|------|
| M0 单机 Mission / DAG | 可用 |
| M1/M2 局域网派发、Policy、自动调度 | **可联调** — preflight、握手租约、connected 过滤 |
| M2.5 握手 / 记录空间 | **已上线** — `.aima/missions/…`、可选 `recordSpaceGitRemote` + `at_mission_sync_record_space` |
| M3 Hub + Relay（H1） | **可联调** — Presence、Mission 快照 API、`at_mission_hub_publish` |

参与贡献前请读 [CONTRIBUTING.md](./CONTRIBUTING.md) 与 [开源成熟度清单](./docs/OSS-STANDARD.md)。

## 源码

| GitHub | Gitee |
|--------|-------|
| [github.com/osgm/aima](https://github.com/osgm/aima) | [gitee.com/osgm/aima](https://gitee.com/osgm/aima) |

维护者推送见 [docs/OPEN-SOURCE.md](./docs/OPEN-SOURCE.md)。

## 文档

| 文档 | 说明 |
|------|------|
| [DESIGN.md](./docs/DESIGN.md) | 产品与协议 |
| [FLOWS.md](./docs/FLOWS.md) | 流程图 |
| [GAP-ANALYSIS.md](./docs/GAP-ANALYSIS.md) | **待开发与已知缺陷** |
| [OSS-STANDARD.md](./docs/OSS-STANDARD.md) | 开源项目清单 |
| [MCP-TOOLS.md](./docs/MCP-TOOLS.md) | MCP 工具参数与已知限制 |
| [DISPATCH-AND-RESULTS.md](./docs/DISPATCH-AND-RESULTS.md) | 握手与记录空间 |
| [LESSONS.md](./docs/LESSONS.md) / [HUB-SERVER.md](./docs/HUB-SERVER.md) | 借鉴 / 可选 Hub |

## 本地开发

**要求**：Node.js ≥ 20

```bash
npm install
npm run typecheck
npm run test
npm run build
```

在你的 **MCP 宿主**中配置并启用 **aima-at**（stdio 启动 `@aitama/mcp`）。仓库内 [`.cursor/mcp.json.example`](./.cursor/mcp.json.example) 是 **Cursor** 的配置示例；其他 Host 请按其文档添加等价的 MCP server 条目（命令一般为 `npx -y @aitama/mcp@latest` 或 `node …/run.mjs`）。

### 从 npm 使用（发布后）

**要求**：本机 **Node.js ≥ 20**（首次 `npx` 会安装 `@aitama/mcp@latest` 及原生依赖 `better-sqlite3`，需能访问 npm registry）。

1. 将 MCP 配置写入宿主规定的位置（Cursor：项目/全局 `.cursor/mcp.json`；其他客户端见其官方说明）：  
   - **Windows（部分 Host 需 `cmd /c npx`）**：[`config/mcp.npm.windows.example.json`](./config/mcp.npm.windows.example.json)  
   - **macOS / Linux**：[`config/mcp.npm.example.json`](./config/mcp.npm.example.json)  
   - **本仓库开发**：[`.cursor/mcp.json.example`](./.cursor/mcp.json.example)（`node` + `packages/at-mcp/bin/run.mjs`）
2. 默认 `@latest` 跟踪最新版；生产环境可钉版本如 `@aitama/mcp@0.0.1`。
3. 在 Host 中启用 MCP 服务器 **aima-at**；上层 Agent 应能看到 `at_status`、`at_mission_start` 等工具。

**仅本机单机（不配 Hub）**：`env` 可留空或删掉；需要组网时再调 `at_join_network`。

**连团队 Hub（跨网）**：在 `env` 中设置例如：

```json
"AIMA_HUB_URL": "https://hub.你的域名",
"AIMA_AUTO_JOIN_NETWORK": "true",
"AIMA_PUBLIC_HOST": "你的公网或局域网入口 IP",
"AIMA_HUB_TOKEN": "与 Hub 相同的 Bearer（若启用）",
"AIMA_HUB_AUTO_PUBLISH": "true"
```

数据与密钥默认写在 **MCP 进程启动时的工作目录** 下 `.aima/`。若希望固定到某个项目目录，可在该 server 配置中增加 `"cwd": "D:/path/to/your/project"`（字段名因 Host 而异，Cursor 使用 `mcp.json` 的 `cwd`）。

也可全局安装后使用：`npm i -g @aitama/mcp@latest`，配置 `"command": "node"`、`"args": ["<npm 全局目录>/node_modules/@aitama/mcp/bin/run.mjs"]`（Windows 上裸 `at-mcp` / `npx` 在部分 Host 下会 ENOENT）。

发布前自检：`npm run verify:mcp`（stdio 握手 + Windows 启动方式）。

数据目录：项目下 `.aima/`（已 gitignore，含 SQLite 与 libp2p 密钥）。

**可视化配置（MCP Apps）**：调用 `at_config_open` 打开配置页（状态条、成员/Worker 预设、组网与 **at-worker** 参数、占槽工单一览）。保存写入 `.aima/runtime-config.json`。无 MCP Apps 的宿主用 `at_config_get` / `at_config_save` 或 `mcp.json` env。

### Agent 典型流程

**单机（M0）**

1. `at_mission_start` → `at_mission_apply_plan` → `at_mission_dispatch`  
2. `at_work_order_next` → 实现 → `at_work_order_complete` → `at_mission_integrate_done`  

**成员无人值守（P1）**：另起 [`at-worker`](./docs/AT-WORKER.md)（`acceptWorkOrders: auto` + 可选 `AIMA_WORKER_EXEC`）；计划里可用 `priority` 控制顺序，卡住时用 `at_work_order_cancel`。

**局域网小队（M1/M2）**

1. **两机均** `at_join_network` → `at_list_peers` 确认对方 `connected: true`  
2. Lead：`at_team_create` → 将邀请码告知队友 → 队友 `at_team_join({ team: "邀请码" })`  
3. 队友 `at_set_member_policy`（可选 `acceptWorkOrders: auto`）  
4. Lead：`at_mission_apply_plan` → `at_mission_dispatch_auto`（可加 `team` 限制编组；省略则在全部 connected 节点中派发）  
5. 成员：`at_work_order_inbox` / accept → `at_work_order_next` → `at_work_order_complete`  

仍缺 M2.5 **派发握手**与 **Git 记录空间**，见 [DISPATCH-AND-RESULTS](./docs/DISPATCH-AND-RESULTS.md)。

**跨网 / Hub（M3 H1）**

1. 服务器或本机：`npm run dev:stack`（或分别 `dev:hub` / `dev:relay`）  
2. Relay 日志里确认已向 Hub 注册；公网部署时设置 `AIMA_RELAY_ADVERTISE_HOST` 与 `AIMA_PUBLIC_HOST`（各 MCP 节点）  
3. MCP server 环境变量（在宿主配置 `env` 中）：`AIMA_HUB_URL`、`AIMA_AUTO_JOIN_NETWORK=true`；可选 `AIMA_HUB_TOKEN` 与 Hub 一致  
4. 启动 MCP 后 `at_hub_ping`、`at_list_peers`；互联网派发需 `enableInternet: true`  

详见 [HUB-SERVER.md](./docs/HUB-SERVER.md)。**一键起 Hub**： [HUB-DEPLOY.md](./docs/HUB-DEPLOY.md)。

成员侧请复制 Agent 规则：[MEMBER-AGENT.md](./docs/MEMBER-AGENT.md)。

## 路线图

[DESIGN.md §十二](./docs/DESIGN.md#十二分阶段实施路线) — 近期：**P0 联调修复** → **M2.5 握手与记录空间** → M3 跨网。

## 安全

漏洞报告见 [SECURITY.md](./SECURITY.md)。行为准则见 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)。

## 变更记录

[CHANGELOG.md](./CHANGELOG.md)