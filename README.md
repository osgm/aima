# AI码 艾玛（aima / AT）

[![CI](https://github.com/osgm/aima/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/osgm/aima/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@aitama/mcp?label=%40aitama%2Fmcp)](https://www.npmjs.com/package/@aitama/mcp)

**把多台机器上的 AI 编成一支开发小组** —— 通过 [Model Context Protocol (MCP)](https://modelcontextprotocol.io)，在任意 MCP 宿主（Cursor、Claude Desktop、Cline、自研编排等）里，用同一套 **Mission（事项）** 与 **工单 DAG** 分工协作。**不绑定 Cursor**；执行仍在本机 Agent，艾玛只做协同与派发。

| | |
|--|--|
| **产品名** | AI码 艾玛 |
| **简称** | AT（Aima Team） |
| **npm 包** | [`@aitama/mcp`](https://www.npmjs.com/package/@aitama/mcp)（MCP 服务名：`aima-at`） |
| **许可** | [GPL-2.0](./LICENSE) |

**English (short)**：Aima Team (AT) is a **host-agnostic** MCP server that turns agents on different machines into one team for a single **Mission** — shared plans, work orders, and P2P dispatch (LAN-first, optional Hub). Execution stays on each host’s agent; AT is the coordination layer.

---

## 适合谁用

| 场景 | 艾玛能做什么 |
|------|----------------|
| **一人 + 多角色** | 单机拆 DAG，按工单切换实现 / 审查 / 测试，避免一个对话里角色混杂 |
| **同桌小队（局域网）** | Lead 拆计划，成员各接工单，在自己仓库里改代码 |
| **远程队友（跨网）** | 自建 [Hub](./docs/HUB-DEPLOY.md)，Presence + Mission 快照 + WSS 同步 |
| **无人值守成员机** | [`at-worker`](./docs/AT-WORKER.md) 自动接单，可选 `AIMA_WORKER_EXEC` 调你的 CLI |

---

## 5 分钟上手

**环境**：Node.js **≥ 20**；首次 `npx` 会安装 `@aitama/mcp` 及原生依赖 `better-sqlite3`（需能访问 npm）。

### 1. 安装 MCP

将下面片段合并进宿主规定的 MCP 配置（Cursor：项目或用户目录下的 `.cursor/mcp.json`）：

| 平台 | 示例文件 |
|------|----------|
| Windows | [`config/mcp.npm.windows.example.json`](./config/mcp.npm.windows.example.json)（`cmd /c npx`） |
| macOS / Linux | [`config/mcp.npm.example.json`](./config/mcp.npm.example.json) |
| 本仓库开发 | [`.cursor/mcp.json.example`](./.cursor/mcp.json.example) |

在宿主中**启用** MCP 服务器 **`aima-at`**，确认 Agent 能看到 `at_status`、`at_mission_start` 等工具。

**固定数据目录**：在 server 配置中加 `"cwd": "D:/your/project"`（Cursor 支持；其他宿主字段名可能不同）。默认数据写在 MCP 进程启动时的工作目录下 **`.aima/`**（SQLite、libp2p 密钥、Mission 记录）。

### 2. 单机跑通第一个 Mission

在对话中让 Agent 依次调用（或使用 Lead 规则，见 [成员 / Lead 模板](./docs/MEMBER-AGENT.md)）：

1. `at_mission_start` — 写清 `intent`（要完成的一件事）
2. `at_mission_apply_plan` — 提交工单板 JSON（含 `title`、`kind`、`deps`、`priority`）
3. `at_mission_dispatch` — 工单落到本机
4. `at_work_order_next` → 实现 → `at_work_order_complete`
5. `at_mission_integrate_done` — 收尾

### 3. 可选：可视化配置

支持 **MCP Apps** 的宿主可调用 **`at_config_open`** 打开配置页（身份、接单策略、组网、Worker）。其余宿主用 `at_config_get` / `at_config_save` 或环境变量。

一键预设：`at_member_bootstrap({ mode: "member" | "lead" | "worker", installCursorRules: true })`。

**详细步骤、局域网组队、Hub、排错** → **[用户使用手册](./docs/USER-GUIDE.md)**。

---

## 核心概念（一览）

```mermaid
flowchart LR
  subgraph Mission["Mission：一件开发事项"]
    I[意图 / 验收]
    B[工单 DAG]
  end
  L[Lead\n规划 · 派发 · 合并]
  M1[成员 A]
  M2[成员 B]
  I --> L --> B
  B --> M1 & M2
  M1 & M2 --> L
```

| 概念 | 含义 |
|------|------|
| **Mission** | 团队当前唯一主轴：意图 + 范围 + 验收 |
| **Work Order** | 子任务，带 `kind`、`deps`、`priority`（越大越优先） |
| **Team** | 组网后的小队；邀请码 / Hub `teamId` |
| **Lead** | 开 Mission、拆计划、自动/手动派发 |
| **Member** | 本机 Agent 接 inbox、`next`、改代码、`complete` |

协议与角色详见 [DESIGN.md](./docs/DESIGN.md)。

---

## 能力阶段（诚实说明）

| 里程碑 | 状态 |
|--------|------|
| M0 单机 Mission / DAG | **可用** |
| M1/M2 局域网派发、Policy、自动调度 | **可联调** — preflight、握手租约、仅 `connected` 节点 |
| M2.5 握手 / 记录空间 | **已上线** — `.aima/missions/…`、可选 Git 远程与 `at_mission_sync_record_space` |
| M3 Hub + Relay（H1） | **可联调** — Presence、Mission API、`at_mission_hub_publish` |
| H2（WSS / Team / 签名等） | **进行中** — 见 [ROADMAP-PHASE-H2.md](./docs/ROADMAP-PHASE-H2.md) |

已知限制与待办：[GAP-ANALYSIS.md](./docs/GAP-ANALYSIS.md)。参与开发前请读 [CONTRIBUTING.md](./CONTRIBUTING.md)。

---

## 典型工作流

### 单机（M0）

`at_mission_start` → `at_mission_apply_plan` → `at_mission_dispatch` → `at_work_order_next` / `complete` → `at_mission_integrate_done`

### 局域网小队（M1/M2）

1. **各机** `at_join_network` → `at_list_peers`（对方 `connected: true`）
2. Lead：`at_team_create` → 分享邀请码 → 成员 `at_team_join`
3. 成员：`at_set_member_policy`（可选 `acceptWorkOrders: auto`）+ [成员规则](./docs/MEMBER-AGENT.md)
4. Lead：`at_mission_apply_plan` → `at_mission_preflight`（建议）→ `at_mission_dispatch_auto`
5. 成员：`at_work_order_inbox` / `accept` → `next` → `complete`

握手与结果归档：[DISPATCH-AND-RESULTS.md](./docs/DISPATCH-AND-RESULTS.md)。

### 跨网 / Hub（M3）

MCP `env` 示例：`AIMA_HUB_URL`、`AIMA_AUTO_JOIN_NETWORK=true`、`AIMA_PUBLIC_HOST`、`AIMA_HUB_TOKEN`（若启用）、`AIMA_HUB_AUTO_PUBLISH=true`。

本地试跑：`npm run dev:stack`（Hub + Relay）。部署：[HUB-DEPLOY.md](./docs/HUB-DEPLOY.md)；架构：[HUB-SERVER.md](./docs/HUB-SERVER.md)。

### 成员无人值守

[`at-worker`](./docs/AT-WORKER.md) + `acceptWorkOrders: auto`；用 `priority` 区分冒烟与正式任务；卡住时用 `at_work_order_cancel` / `at_work_order_active`。

---

## 文档地图

| 读者 | 文档 |
|------|------|
| **使用者** | **[USER-GUIDE.md](./docs/USER-GUIDE.md)**（安装、场景、排错） |
| 多宿主安装 | [HOST-SETUP.md](./docs/HOST-SETUP.md)（Cursor / Claude / 通用） |
| 能力与规划 | [PRODUCT-ROADMAP.md](./docs/PRODUCT-ROADMAP.md) |
| 局域网双机验收 | [DEMO-LAN.md](./docs/DEMO-LAN.md) |
| Agent 规则 | [MEMBER-AGENT.md](./docs/MEMBER-AGENT.md) |
| MCP 工具参数 | [MCP-TOOLS.md](./docs/MCP-TOOLS.md) |
| Cursor 无人值守 | [CURSOR-EXECUTOR.md](./docs/CURSOR-EXECUTOR.md) |
| 错误码 | [ERROR-CODES.md](./docs/ERROR-CODES.md) |
| 流程图 | [FLOWS.md](./docs/FLOWS.md) |
| 架构 | [ARCHITECTURE.md](./docs/ARCHITECTURE.md) |
| 产品 / 协议 | [DESIGN.md](./docs/DESIGN.md) |

---

## 源码与镜像

| GitHub | Gitee |
|--------|-------|
| [github.com/osgm/aima](https://github.com/osgm/aima) | [gitee.com/osgm/aima](https://gitee.com/osgm/aima) |

维护者双远程推送：[OPEN-SOURCE.md](./docs/OPEN-SOURCE.md)。开源清单：[OSS-STANDARD.md](./docs/OSS-STANDARD.md)。

---

## 本地开发（贡献者）

```bash
npm install
npm run typecheck
npm run test
npm run build
```

发布前 MCP 自检：`npm run verify:mcp`。

全局安装可选：`npm i -g @aitama/mcp@latest`，配置 `node` + 全局 `…/node_modules/@aitama/mcp/bin/run.mjs`（部分 Windows 宿主对裸 `npx` 会 ENOENT，见 Windows 示例）。

---

## 路线图

[PRODUCT-ROADMAP.md](./docs/PRODUCT-ROADMAP.md)（用户）· [DESIGN.md §十二](./docs/DESIGN.md#十二分阶段实施路线) · [GAP-ANALYSIS](./docs/GAP-ANALYSIS.md)（实现缺口）。  
维护者发版：[RELEASE-CHECKLIST.md](./docs/RELEASE-CHECKLIST.md)。

---

## 安全与社区

- 漏洞：[SECURITY.md](./SECURITY.md)
- 行为准则：[CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- 变更：[CHANGELOG.md](./CHANGELOG.md)

**原则**：成员只见任务所需上下文；勿在 `complete` 摘要或 P2P 中传递 API Key / Token。