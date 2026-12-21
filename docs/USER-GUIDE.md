# AI码 艾玛 — 用户使用手册

> 面向**安装、配置与日常使用**的说明。协议与实现细节见 [DESIGN.md](./DESIGN.md)、[MCP-TOOLS.md](./MCP-TOOLS.md)。

**当前推荐包版本**：npm [`@aitama/mcp`](https://www.npmjs.com/package/@aitama/mcp)（MCP 服务名 **`aima-at`**）。安装示例默认 `@latest`；生产可钉版本如 `@aitama/mcp@0.0.12`。

---

## 目录

1. [艾玛是什么](#1-艾玛是什么)
2. [环境要求](#2-环境要求)
3. [安装与启用 MCP](#3-安装与启用-mcp)
4. [数据目录与配置](#4-数据目录与配置)
5. [快速体验：单机 Mission](#5-快速体验单机-mission)
6. [让 Agent 会干活：规则与 Bootstrap](#6-让-agent-会干活规则与-bootstrap)
7. [局域网小队](#7-局域网小队)
8. [跨网协作（Hub）](#8-跨网协作hub)
9. [无人值守：at-worker](#9-无人值守at-worker)
10. [Lead / 成员操作速查](#10-lead--成员操作速查)
11. [工单与计划技巧](#11-工单与计划技巧)
12. [常见问题与排错](#12-常见问题与排错)
13. [相关文档](#13-相关文档)
14. [记录空间与 Git 同步](#14-记录空间与-git-同步)
15. [GitHub 与集成收件箱](#15-github-与集成收件箱)
16. [MCP 资源与其它宿主](#16-mcp-资源与其它宿主)
17. [工单产物与 Hub Seed](#17-工单产物与-hub-seed)
18. [后续能力与路线图](#18-后续能力与路线图)

---

## 1. 艾玛是什么

**艾玛（AT）** 是一个 **MCP 服务器**，不内嵌大模型，也不远程操控别人的 IDE。它提供：

- **Mission（事项）**：团队当下要完成的一件事
- **工单板（DAG）**：Lead 拆好的子任务，带依赖与优先级
- **编组与派发**：局域网 libp2p 对等组网，可选 **Hub** 做跨网 Presence 与 Mission 快照
- **执行在本机**：每个成员机器上的 **Host Agent**（或 `at-worker`）读工单、改仓库、调用 `at_work_order_complete`

你可以把它想成：**多个「人 + 各自选的 AI 工具」在同一张任务板上协作**，而不是单一 IDE 插件。

---

## 2. 环境要求

| 项 | 要求 |
|----|------|
| Node.js | **≥ 20** |
| 网络 | 首次安装需访问 **npm registry**（含 `better-sqlite3` 预编译或本地编译） |
| MCP 宿主 | 任意支持 MCP **tools** 的客户端（Cursor 为常用示例） |
| 局域网组队 | 各机同一子网或可达 TCP；防火墙需允许艾玛监听端口 |
| 跨网 | 需自建或可访问的 **AT Hub**，并配置公网/内网入口地址 |

---

## 3. 安装与启用 MCP

### 3.1 复制配置

将仓库中的示例合并进宿主规定的 MCP 配置路径：

| 宿主（示例） | 配置文件位置 |
|--------------|----------------|
| **Cursor** | 项目 `.cursor/mcp.json` 或用户级 MCP 设置 |
| **Claude Desktop** | 参见其官方 MCP 配置文档 |
| 其他 | 见其文档；通用说明见 **[HOST-SETUP.md](./HOST-SETUP.md)** |

| 操作系统 | 仓库示例 |
|----------|----------|
| Windows | [`config/mcp.npm.windows.example.json`](../config/mcp.npm.windows.example.json) |
| macOS / Linux | [`config/mcp.npm.example.json`](../config/mcp.npm.example.json) |

典型条目：

```json
{
  "mcpServers": {
    "aima-at": {
      "command": "npx",
      "args": ["-y", "@aitama/mcp@latest"],
      "cwd": "D:/path/to/your/project",
      "env": {
        "AIMA_AUTO_JOIN_NETWORK": "false"
      }
    }
  }
}
```

Windows 上若宿主启动失败（`ENOENT`），改用 **`cmd` + `/c npx`**（见 Windows 示例文件）。

### 3.2 验证安装

在 Agent 对话中让其调用 **`at_status`**，应返回 JSON，包含 `peerId`、`phase`、`capacitySlots` 等。

若工具列表中没有 `at_*`：

- 确认宿主已**重启**或重新加载 MCP
- 确认 server 名称与配置中的键一致（建议 `aima-at`）
- 在终端手动试跑：`npx -y @aitama/mcp@latest`（应挂起等待 stdio，Ctrl+C 退出）

仓库维护者自检：`npm run verify:mcp`。

### 3.3 仅本机、不组网

`env` 可留空或保持 `AIMA_AUTO_JOIN_NETWORK=false`。需要组队时再调用 `at_join_network` 或改环境变量。

---

## 4. 数据目录与配置

### 4.1 `.aima/` 里有什么

默认位于 **MCP 进程工作目录**（建议用 `cwd` 指到业务仓库根）：

| 内容 | 说明 |
|------|------|
| SQLite | Mission、工单、Team 状态 |
| libp2p 密钥 | 节点身份 |
| `.aima/missions/{id}/` | 记录空间、工单结果等 |
| `runtime-config.json` | 配置页 / `at_config_save` 写入的运行时项 |
| `at-identity.json` | Hub 签名用 Ed25519（跨网 Team 时） |

目录已加入 gitignore，**不要提交到 Git**。

环境变量 **`AIMA_DATA_DIR`** 可覆盖数据根路径（`at-worker` 与 MCP 需指向同一目录才能共享状态）。

### 4.2 常用环境变量

| 变量 | 作用 |
|------|------|
| `AIMA_PROJECT_ROOT` | 业务仓库根（bootstrap 装规则、路径解析） |
| `AIMA_HUB_URL` | Hub 根 URL，如 `https://hub.example.com` |
| `AIMA_AUTO_JOIN_NETWORK` | `true` 时启动后倾向自动 `join`（常配合 Hub） |
| `AIMA_PUBLIC_HOST` | 对外公布的 IP/主机名（NAT 场景） |
| `AIMA_HUB_TOKEN` | Hub Bearer（与 Hub 端一致） |
| `AIMA_HUB_AUTO_PUBLISH` | Lead 侧自动 `at_mission_hub_publish` |
| `AIMA_HUB_WSS_TEAM_ID` | Hub 编组 UUID，自动 WSS 订阅 Mission 更新 |

完整列表见 [MCP-TOOLS.md](./MCP-TOOLS.md) 与 [AT-WORKER.md](./AT-WORKER.md)。

### 4.3 可视化配置（MCP Apps）

支持 MCP Apps 的宿主可调用 **`at_config_open`**：身份、接单策略、组网、Worker 参数、占槽工单列表。

不支持内嵌 UI 的宿主：

- **`at_config_get`** — 读当前快照（含 `live` 联网状态）
- **`at_config_save`** — 写 `runtime-config.json` 与策略库（Hub Token 保存后不回显）

---

## 5. 快速体验：单机 Mission

以下可由你口述目标，让 **Lead Agent** 代劳调用工具。

### 步骤

1. **`at_mission_start`**  
   - 必填：`intent`（要完成什么）  
   - 可选：`title`、`acceptance`（验收条目）、`repoRef`

2. **`at_mission_apply_plan`**  
   - `missionId` + `workOrders[]`  
   - 每条至少：`title`、`kind`（如 `code_edit`、`review`、`llm_only`、`shell`）  
   - 可选：`deps`（依赖其他 `workOrderId`）、`priority`（整数，**越大越先**）

3. **`at_mission_dispatch`** — 将就绪工单接到**本机**

4. **`at_work_order_next`** — 取一条 `accepted` → `running`

5. 在本仓库实现后 **`at_work_order_complete`**  
   - `summary`：做了什么、如何验证  
   - `succeeded`：`true` / `false`

6. 全部工单完成后 **`at_mission_integrate_done`**

### 工单板示例（示意）

```json
{
  "missionId": "<上一步返回的 id>",
  "workOrders": [
    {
      "workOrderId": "wo-1",
      "title": "梳理需求与接口边界",
      "kind": "llm_only",
      "priority": 10
    },
    {
      "workOrderId": "wo-2",
      "title": "实现 API",
      "kind": "code_edit",
      "deps": ["wo-1"],
      "priority": 50
    },
    {
      "workOrderId": "wo-3",
      "title": "补充测试",
      "kind": "code_edit",
      "deps": ["wo-2"],
      "priority": 40
    }
  ]
}
```

计划可先口述，由 Agent 生成 JSON 再 `apply_plan`；大计划建议多次 **增量** `apply_plan`（新增 id 或补丁 `planned` 工单），见 [MCP-TOOLS.md § Mission](./MCP-TOOLS.md)。

---

## 6. 让 Agent 会干活：规则与 Bootstrap

派发成功但**无人执行**，多半是成员侧 Agent 不知道要查 inbox / `next`。

### 6.1 复制 Agent 规则（Cursor 示例）

| 角色 | 文件 | 建议路径 |
|------|------|----------|
| 成员 | [`config/agent-rules/aima-member.mdc`](../config/agent-rules/aima-member.mdc) | `.cursor/rules/aima-member.mdc` |
| Lead | [`config/agent-rules/aima-lead.mdc`](../config/agent-rules/aima-lead.mdc) | `.cursor/rules/aima-lead.mdc` |

一键安装（在业务仓库根执行）：

```bash
npm run setup:agent-rules
# 或指定目录：
node scripts/install-agent-rules.mjs D:\your\project
```

### 6.2 MCP 一键预设

在对话中调用：

```text
at_member_bootstrap({
  "mode": "member",
  "installCursorRules": true,
  "projectDir": "D:/your/project"
})
```

`mode` 还可为 `lead`、`worker`。详见 [MEMBER-AGENT.md](./MEMBER-AGENT.md)。

### 6.3 成员首条提示语（示例）

> 按 aima-member 规则：先 `at_status`，再查 `at_work_order_inbox`，接受后能做的工单并 `next` 执行。

---

## 7. 局域网小队

### 7.1 前置检查

- 各机已安装并启用 **aima-at**
- 建议各机 `cwd` / `AIMA_PROJECT_ROOT` 指向**各自 clone 的同一业务仓库**（或约定分工范围）
- 防火墙允许艾玛 TCP 端口

### 7.2 组网

**每台机器**（含 Lead）：

1. `at_join_network`（默认 mDNS 发现）
2. `at_list_peers` — 确认对方 **`connected: true`**（仅有 `discovered` 不够派发）

### 7.3 建队

1. **Lead**：`at_team_create`（可选 `designatedLeadMode: true` 限制谁可对该队 `start` Mission）  
   → 将返回的 **邀请码** 发给队友  
2. **成员**：`at_team_join({ "team": "<邀请码>" })`  
3. **成员**：`at_set_member_policy` — 建议设 `displayName`、`roles`/`tags`、`maxConcurrent`、`acceptWorkOrders`（`manual` 或 `auto`）

### 7.4 开 Mission 并派发

1. Lead：`at_mission_start`（`team` 填邀请码或 teamId）  
2. `at_mission_apply_plan`  
3. 建议：`at_mission_preflight` 干跑握手  
4. `at_mission_dispatch_auto`（`team` 可限制在本编组；省略则在全部 **connected** 节点中调度）

### 7.5 成员执行

1. `at_work_order_inbox` → `at_work_order_accept`（`auto` 策略 + Worker 可自动 accept）  
2. `at_work_order_next` → 本机实现 → `at_work_order_complete`  
3. Lead 汇总：`at_mission_get`、必要时 `at_mission_load_result`

**注意**：不要在 **Lead 机器**上对成员工单调用 `next` 期望远程执行；`next` 只跑**本机**已 accept 的工单。

远程派发默认带 **preflight 握手**；失败会换候选人，见 [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md)。

---

## 8. 跨网协作（Hub）

当队友不在同一局域网时，使用 **AT Hub**（Presence + Mission 快照 + 可选 WSS）。

### 8.1 成员 MCP 环境变量（示例）

```json
"env": {
  "AIMA_HUB_URL": "https://hub.你的域名",
  "AIMA_AUTO_JOIN_NETWORK": "true",
  "AIMA_PUBLIC_HOST": "你的公网或内网入口 IP",
  "AIMA_HUB_TOKEN": "与 Hub 相同的 Bearer（若启用）",
  "AIMA_HUB_AUTO_PUBLISH": "true"
}
```

### 8.2 常用工具流

| 步骤 | 工具 |
|------|------|
| 检查 Hub | `at_hub_ping` |
| Hub 上建互联网编组 | `at_hub_team_create` / `at_hub_team_join` |
| 订阅 Mission 更新 | `at_hub_wss_watch` |
| Lead 发布快照 | `at_mission_hub_publish` |
| 成员拉取并落库 | `at_mission_hub_fetch` 或 `at_mission_get` + `hubFallback: true` |

本地试跑 Hub + Relay：`npm run dev:stack`（仓库根目录，需先 `npm install` / `build`）。

部署与防火墙：[HUB-DEPLOY.md](./HUB-DEPLOY.md)、[HUB-SERVER.md](./HUB-SERVER.md)。

互联网节点派发需策略允许（如 `enableInternetDispatch` / `dispatch_auto` 的 `enableInternet`）。

---

## 9. 无人值守：at-worker

在**不开着 IDE 对话**的成员机上，可常驻 **`at-worker`**，与 MCP 共享 `.aima/`。

### 启动

```bash
npx -y --package=@aitama/mcp@latest at-worker
```

策略需 **`acceptWorkOrders: auto`**。生产环境应配置 **`AIMA_WORKER_EXEC`**（外部命令，可用环境变量传入 `AIMA_WORK_ORDER_ID` 等）；默认 **`AIMA_WORKER_REQUIRE_EXEC=true`**，无 EXEC 不会假完成。

预设：`at_member_bootstrap({ mode: "worker" })`。

细节：[AT-WORKER.md](./AT-WORKER.md)。

---

## 10. Lead / 成员操作速查

### Lead 标准流

```text
at_team_create / at_team_join（可选）
→ at_mission_start(team=…)
→ at_mission_apply_plan
→ at_mission_preflight（远程前建议）
→ at_mission_dispatch_auto
→ 本机工单：at_work_order_next / complete
→ at_mission_integrate_done
```

运维：`at_list_peers`、`at_work_order_active`、`at_work_order_cancel`、`at_mission_cancel`。

### 成员标准流

```text
at_status → at_join_network（如需）
→ at_team_join
→ at_set_member_policy
→ at_work_order_inbox → accept
→ at_work_order_next → complete（循环）
```

### 常用诊断工具

| 工具 | 用途 |
|------|------|
| `at_status` | 阶段、槽位、组网、Team |
| `at_list_peers` | 谁在线、`connected`、角色标签 |
| `at_work_order_active` | 占槽工单（按 priority） |
| `at_mission_get` | Mission + 工单状态一览 |

---

## 11. 工单与计划技巧

| 技巧 | 说明 |
|------|------|
| **priority** | 冒烟 / 占位用较低值（如 -10），正式任务 50–100 |
| **deps** | 确保依赖工单 `done` 后再派发下游 |
| **kind** | `code_edit` / `review` / `llm_only` / `shell`（shell 远程需信任策略） |
| **requiredTags / roles** | 自动调度时匹配成员 `tags` / `roles` |
| **增量计划** | 对已 `planned` 且无 assignee 的工单可补丁字段 |
| **卡住** | `at_work_order_cancel` 释放槽位；`at_mission_check_stale` 标记超时 |

---

## 12. 常见问题与排错

### MCP 工具不出现

- 检查 Node 版本 ≥ 20  
- Windows 改用 `cmd /c npx` 配置  
- 查看宿主 MCP 日志中的 spawn 错误  
- 运行 `npx -y @aitama/mcp@latest` 看是否缺 `better-sqlite3` 编译环境  

### `Network not started` / 派发不到人

- 双方先 `at_join_network`  
- `at_list_peers` 必须是 **`connected: true`**  
- Lead 派发前看成员 `acceptWorkOrders`、`capacitySlots`  

### 派发成功但成员不动

- 成员是否安装 **aima-member** 规则或 Worker  
- 成员是否 `inbox` + `accept`（非 auto 时）  
- 是否在 Lead 机上误调 `next`  

### 握手 / preflight 全失败

- 查看 `at_mission_dispatch_auto` 返回的 `preflightLog`  
- 对单条工单调试：`at_dispatch_handshake`  
- 临时可 `preflight: false`（接近旧行为，不等握手）  

### Hub 连不上

- `at_hub_ping`、`AIMA_HUB_URL` 是否含正确协议与端口  
- `AIMA_HUB_TOKEN` 与 Hub 配置是否一致  
- 公网需配置 `AIMA_PUBLIC_HOST`、Relay 广告地址（见 Hub 文档）  

### 错误码

工具失败时 message 常带 **`[code]`** 前缀，例如 `[network_not_started]`、`[plan_invalid]`。列表见 [MCP-TOOLS.md § 典型错误](./MCP-TOOLS.md)。

### 安全提醒

- 勿在 `summary`、工单正文或 P2P 中写 API Key、密码  
- 谨慎开启 `allowShellFromUntrusted`  
- Hub Token 仅存本机配置，配置页不回显  

---

## 13. 相关文档

| 文档 | 内容 |
|------|------|
| [README.md](../README.md) | 产品概览与 5 分钟上手 |
| [MCP-TOOLS.md](./MCP-TOOLS.md) | 全部工具参数 |
| [MEMBER-AGENT.md](./MEMBER-AGENT.md) | Agent 规则与 Bootstrap |
| [AT-WORKER.md](./AT-WORKER.md) | 无人值守 Worker |
| [FLOWS.md](./FLOWS.md) | 流程图 |
| [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md) | 握手与记录空间 |
| [HUB-DEPLOY.md](./HUB-DEPLOY.md) | Hub 部署 |
| [GAP-ANALYSIS.md](./GAP-ANALYSIS.md) | 已知缺口与路线图 |
| [SECURITY.md](../SECURITY.md) | 漏洞报告 |
| [HOST-SETUP.md](./HOST-SETUP.md) | 多宿主安装 |
| [PRODUCT-ROADMAP.md](./PRODUCT-ROADMAP.md) | 已发布 / 规划中能力 |

---

## 14. 记录空间与 Git 同步

工单完成后，除 P2P `work_order_result` 外，艾玛会把摘要与元数据写入 **Mission 记录空间**：

- 本机路径：`.aima/missions/{missionId}/`（含 `results/{workOrderId}/result.json`）
- Lead 可读：`at_mission_load_result`
- MCP **Resource**：`aima://missions/{missionId}`（宿主支持 Resources 时可在上下文引用）

### 团队协作：Git 远程

开 Mission 时指定 Git 远程（与业务 `repoRef` 可不同）：

```text
at_mission_start({
  "intent": "…",
  "recordSpaceGitRemote": "https://github.com/org/aima-records.git"
})
```

成员 `complete` 后本地写入记录仓；Lead 或成员可调用：

```text
at_mission_sync_record_space({ "missionId": "…" })
```

进行 **pull / push**（需本机已配置 Git 凭据，且对该远程有写权限）。  
设计动机：**P2P 通知可丢，Git 可重试**，见 [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md)。

### 超时与重派

| 工具 | 用途 |
|------|------|
| `at_mission_check_stale` | 长时间无进度的 `running`/`accepted` → `failed` |
| `at_mission_redispatch_stale` | stale 标失败后，将失败工单重置为 `planned` 便于重派 |

---

## 15. GitHub 与集成收件箱

适用于「Issue 打开 → 自动开 Mission」类流程（需 **Hub** 接收 Webhook 或本机解析）。

### 本机解析 Webhook（调试 / 无 Hub）

`at_integration_github_start`：

- `body`：GitHub 发来的 **原始 JSON 字符串**
- 可选 `signature` + `secret`（`X-Hub-Signature-256` 验签）
- 可选 `teamId` / `hubTeamId`、`publishHub`

### Hub 集成收件箱（推荐跨机）

1. 按 [HUB-SERVER.md](./HUB-SERVER.md) 配置 Webhook：
   - **GitHub** → `POST /v1/webhooks/github`（`AIMA_GITHUB_WEBHOOK_SECRET`）
   - **GitLab** → `POST /v1/webhooks/gitlab`（`AIMA_GITLAB_WEBHOOK_SECRET` + 请求头 `X-Gitlab-Token`）
2. 本机调试：`at_integration_github_start` / **`at_integration_gitlab_start`**（传原始 JSON）。
3. Lead 或 Worker 周期性调用 **`at_integration_inbox_pull`**，或 Worker 设 **`AIMA_INTEGRATION_INBOX_POLL=1`** 自动拉取 `GET /v1/integrations/inbox` 并 `startMission`。

与手工 `at_mission_start` 一样，仍需 **`apply_plan` → 派发** 才会产生可执行工单。

---

## 16. MCP 资源与其它宿主

### Resources

| URI | 内容 |
|-----|------|
| `aima://missions/{id}` | Mission 摘要 + 工单状态（供 Agent 拉上下文） |

### P2P Team 与 Hub Team

| 类型 | 创建方式 | 适用 |
|------|----------|------|
| **P2P Team** | `at_team_create` / `at_team_join` + 邀请码 | 局域网、libp2p 直连 |
| **Hub Team** | `at_hub_team_create` / `at_hub_team_join` | 跨网、WSS 同步 Mission |

可并存：跨网场景常以 Hub Team + `at_hub_wss_watch` 为主，P2P 仍可用于同网段低延迟派发。

### 仅校验计划、不落库

大模型生成工单板后，可先 **`at_mission_plan`**（只校验 JSON），通过再 **`at_mission_apply_plan`**。

其它 IDE / CLI 的安装步骤：**[HOST-SETUP.md](./HOST-SETUP.md)**。

---

## 17. 工单产物与 Hub Seed

跨网或大文件不宜走 P2P 正文时，可把产物登记为 **`sha256:` CID** 并镜像到 Hub：

1. 成员：`at_seed_publish_artifact({ filePath, missionId, workOrderId })`  
2. 在 `at_work_order_complete` 的 `summary` 或 `recordSpaceRef` 中写上返回的 **cid**  
3. Lead：`at_seed_locate({ cid })` → `at_seed_fetch({ cid })` 得到 **base64** 内容  

`mirrorPolicy: p2p_only` 时仅 `POST /v1/seeds` 登记，不上传 blob。详见 [MCP-TOOLS.md](./MCP-TOOLS.md)。

---

## 18. 后续能力与路线图

当前版本**不承诺**但已在设计或骨架中的能力包括：

| 方向 | 说明 |
|------|------|
| **Gossip 多播** | `AIMA_GOSSIP=1` 实验；默认仍为单播 + `mission_summary` fanout |
| **各 Host Executor SDK** | 替代手写 `AIMA_WORKER_EXEC` |
| **Jira 等集成** | 与 GitHub 收件箱同模式 |
| **统一错误码文档** | 已有 `[code]`，公开枚举待补 |

完整表格见 **[PRODUCT-ROADMAP.md](./PRODUCT-ROADMAP.md)**；实现缺口见 [GAP-ANALYSIS.md](./GAP-ANALYSIS.md)。

---

*手册随 `@aitama/mcp` 发行版更新；若与源码分支不一致，以你安装的 npm 版本行为为准。*