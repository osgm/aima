# AI码 艾玛（AT）— 协同开发 MCP：把多个 AI 端组织成一支团队

> **项目名**：aima  
> **MCP 插件名称**：AI码 艾玛  
> **英文简称**：AT（Aima Team / Aima Tasks）  
> **定位**：**协同开发** —— 像真人小组共同做完一件事，把各开发者机器上的 **AI Agent 端**编组为同一支 **AI 团队**，分工协作、共享目标与进展。

---

## 一、产品定位与 AI 团队模型

### 1.1 要解决什么问题

单人 + 单 Agent 面对大需求时，规划、实现、审查、联调挤在一端，上下文爆满、角色混杂。AT 把**已经连上的各个 AI 端**（任意 **MCP 宿主**上的 Agent：IDE 插件、桌面客户端、CLI、自研编排器等）组织成**有编制、有分工、有统一目标**的虚拟小组，用协同开发的方式**合力交付一件确定的开发事项**。

**核心隐喻**：不是「把机器当矿池挖闲算力」，而是**「项目组 + 多个 AI 成员」**在同一张任务板（Mission）上协作。

### 1.2 AI 团队是什么

| 概念 | 说明 |
|------|------|
| **Mission（事项）** | 团队当前要做的**一件事**：一句意图 + 仓库/范围 + 验收标准，全流程唯一主轴 |
| **Team（编组）** | 若干 AT 节点通过组网组成的**固定或临时小队**，有名称、成员列表、信任边界 |
| **Member（成员）** | 每个节点 = 一名 **AI 开发成员**：背后是本机 Agent + 模型 + 工程环境，对外展示**角色与专长** |
| **Lead（牵头）** | 发起 Mission 的节点；负责组织规划、拆分工单、合并产出（类似 Tech Lead / PM） |
| **Work Order（工单）** | 规划拆解后的子任务，带依赖与指派，对应「谁来做哪一块」 |

```mermaid
flowchart LR
  subgraph Mission["同一 Mission：完成一件开发事项"]
    Intent[共同目标 / 验收]
    Board[工单板 DAG]
  end

  subgraph Team["AI 团队"]
    L[Lead 节点\n规划 · 合并]
    M1[成员 A\n前端 / Vue]
    M2[成员 B\n后端 / API]
    M3[成员 C\n审查 / 测试]
  end

  Intent --> L
  L --> Board
  Board --> M1
  Board --> M2
  Board --> M3
  M1 --> L
  M2 --> L
  M3 --> L
```

### 1.3 成员角色（逻辑角色，可叠加在节点上）

规划器可为工单标注**团队角色**，调度时优先匹配成员自我声明的 `roles` / `tags`：

| 角色 | 典型职责 | 对应子任务 `kind` |
|------|----------|-------------------|
| `architect` | 方案、边界、拆模块 | `llm_only` |
| `implementer` | 改代码、实现功能 | `code_edit` |
| `reviewer` | Code review、风险点 | `review` |
| `qa` | 跑测试、构建验证 | `shell`（受限） |
| `integrator` | 合并分支、解决冲突 | `code_edit` + 协调 |

同一物理节点可承担多角色；**一人公司**场景下 Lead 本机也可独占多角色，但协议上仍按团队工单拆分，便于日后扩展为多人。

### 1.4 协同开发原则

1. **一事一 Mission**：团队任意时刻以明确 Mission 为中心，避免多目标抢同一成员。  
2. **先共识再分工**：Lead 侧大模型先出**计划与 DAG**，再把工单**指派**给合适成员（自动或人工确认）。  
3. **共享进展，不共享密钥**：成员只见任务所需最小上下文；API Key / Token 仅本机使用。  
4. **对等组网**：每个 AT 节点既可牵头也可支援，**长期在线的成员**如同值班队友。  
5. **资源是能力而非产品主语**：闲置算力与 Token 额度是成员的**可供团队调用的能力**，用于支撑分工，而不是「纯算力市场」。

### 1.5 设计目标

| 目标 | 含义 |
|------|------|
| AI 团队编组 | 发现队友节点、加入/创建 Team、维护名册与角色专长 |
| 协同一事 | Mission + 工单板；全员围绕**同一交付物**推进 |
| 双态成员 | 每节点既是**Lead 候选**（可牵头规划）也是**执行成员**（可接工单） |
| 规划先行 | Agent → 大模型**先拆团队计划** → 再**指派**到可接工单的成员 |
| 成员能力 | 登记角色标签、并发、本机 Token 预算（团队内可见摘要） |
| 网络 | 局域网组队零配置 + 互联网远程队友同一套 Team 语义 |
| MCP | Host 内工具即「建队、开 Mission、看板、指派、合并结果」 |
| **宿主无关** | **不绑定 Cursor**；凡实现 [Model Context Protocol](https://modelcontextprotocol.io)（stdio/SSE 等）且能调用工具的 **Host + Agent**，均可作为 AT 节点 |

### 1.6 MCP 宿主与执行模型（设计边界）

| 层级 | 职责 | 与具体产品的关系 |
|------|------|-------------------|
| **AT MCP（本仓库）** | Mission/工单状态机、编组、P2P 派发、记录空间、可选 Hub | **协议与数据面**；只要求 Host 能调 MCP 工具 |
| **MCP Host** | 加载 `@aitama/mcp`，把工具暴露给上层 Agent（Cursor、Claude Desktop、Cline、Zed、自研服务等） | **接入层**；各 Host 自有 `mcp.json` / 配置路径，仓库示例以 Cursor 路径为**一种**参考 |
| **Host Agent（执行者）** | 读工单、改仓库、跑命令、写 `complete` 摘要 | **执行面**；由用户选用的模型与自动化策略决定，AT 不内嵌 LLM、不强制某一家 IDE |
| **Executor 插件（远期）** | `at-executor`：按 Host 适配 unattended 触发（SDK/Webhook） | **可选**；按 Host 分别集成，非首版前提 |

**设计目的（更正）**：做 **跨宿主、跨厂商** 的「协同开发任务总线」——让多个**人 + 各自选的 AI 工具链**在同一张 Mission 上分工，而不是做「Cursor 增强包」或「远程遥控某一家的 Agent」。

---

## 二、通信方式选型

### 2.1 推荐方案

**libp2p 混合网（主）+ 可选轻量 Rendezvous（辅）**

```
                    ┌─────────────────┐
                    │ Rendezvous (可选)│  仅：入网登记、NAT 辅助、公网 bootstrap
                    │  不自持任务正文   │
                    └────────┬────────┘
                             │ register / pick relays
     ┌───────────────────────┼───────────────────────┐
     │                       │                       │
  Node A (AT)            Node B (AT)              Node C (AT)
  Lead / 成员             成员                      成员
     │◄──── libp2p 长连接 streams / GossipSub ─────►│
     │    团队成员公告、Mission 摘要、工单指派      │
     └──── 局域网: mDNS 发现 ────┘
```

### 2.2 方案对比

| 方案 | 长连接 | P2P/种子感 | 局域网 | 互联网 NAT | 实施难度 | 适合 AT |
|------|--------|------------|--------|------------|----------|---------|
| **libp2p**（推荐） | ✅ 多路 stream 常驻 | ✅ GossipSub 广播能力/任务摘要；内容可「就近拉取」类似做种 | ✅ mDNS | ✅ Relay v2 + 打洞 | 中（生态成熟） | **首选** |
| WebRTC DataChannel | ✅ | ✅ 纯 P2P | 需信令 | 需 TURN | 中高 | 可作「大 payload 通道」叠加在 libp2p 上，不必首版就上 |
| 纯中心化 MQ（MQTT/NATS） | ✅ | ❌ 非 P2P | ✅ | ✅ | 低 | 违背「队员对等、团队去中心」；仅适合 v0 验证 |
| Tailscale/Headscale 等虚拟组网 | ✅ | 网状 IP | ✅ | ✅ | 低（用户自备） | **计划外**：第三方 VPN，AT **不集成、不文档化主线**；用户若自用可当作「伪局域网」，与 AT 无耦合 |
| 真 BitTorrent | 偏文件 | ✅ | 需 tracker/DHT | ✅ | 高（任务不是静态文件） | 只借鉴：**分片、多源拉取、做种**语义，不直接套 BT 协议 |

### 2.3 选型说明

- **为何不单独选「纯 P2P 无辅助」**：互联网首连成功率依赖 bootstrap；一个可自托管、可关断的 **Rendezvous**（HTTP/WebSocket + peer 列表）提高实施性，且**任务正文与 Token 仍尽量点对点**。
- **语言栈（实施性）**：
  - **Node.js**：`@libp2p/*` + MCP SDK，与主流 MCP Host 部署方式一致，首版最快。
  - **Rust**：`rust-libp2p`，适合后续高性能执行器；MCP 可用 sidecar。
  - **首版建议**：单进程 **Node AT = MCP Server + libp2p Swarm**。

### 2.4 当前计划边界（不纳入实现）

- **Tailscale / Headscale / 其他商业或自建 VPN**：视为用户环境选项，**不在 roadmap**，不提供专用配置、适配与测试；跨网以 **libp2p（bootstrap、Rendezvous、Relay、打洞）** 与 **可选 Hub** 为准。
- 若用户已处在虚拟局域网，可**偶然**获得与 mDNS 类似的组网效果，属环境副作用，**不作为 AT 能力承诺**。

---

## 三、逻辑架构

每个 AT 节点进程内部分层：

```mermaid
flowchart TB
  subgraph Host["MCP Host\n任意兼容客户端"]
    Agent[Agent / LLM]
  end

  subgraph AT["AT MCP Server (团队一员)"]
    MCP[MCP Tools Layer]
    Team[Team Registry Mission 与名册]
    Planner[Planner 团队计划与 DAG]
    Scheduler[Scheduler 工单指派]
    Exec[Local Executor 成员执行]
    Net[libp2p Network Layer]
    Store[Local Task Store SQLite]
    Policy[Member Policy 入队与接单]
  end

  Agent --> MCP
  MCP --> Team
  Team --> Planner
  Planner --> Scheduler
  Scheduler --> Exec
  Scheduler --> Net
  Net <--> Peer[队友 AT 节点]
  Policy --> Scheduler
  Store --> Team
```

| 模块 | 职责 |
|------|------|
| MCP Tools Layer | Host 入口：建队、开 Mission、查工单板、合并交付 |
| Team Registry | **Team / Mission / 成员名册**；当前 Mission 生命周期 |
| Planner | Lead 侧：大模型输出**团队计划**与 **DAG 工单**（角色、依赖、验收片段） |
| Scheduler | 把工单**指派**给成员节点（offer/accept），尊重 DAG 与成员 Policy |
| Network | 团队层 Gossip（成员在线、Mission 摘要）；工单正文点对点 stream |
| Local Executor | **成员**本机执行工单（Shell、补丁、调用 LLM 等） |
| Member Policy | 是否加入 Mission、自动/手动接单、并发与 Token 预算、信任队友 |
| Local Task Store | Mission、工单、合并结果、日志、CID 索引 |

---

## 四、核心数据模型

### 4.1 团队与 Mission

```json
{
  "teamId": "team-uuid",
  "name": "aima-core-squad",
  "members": [
    {
      "peerId": "12D3Koo...",
      "displayName": "alice",
      "roles": ["implementer", "reviewer"],
      "status": "online | away | busy"
    }
  ],
  "activeMissionId": "mission-uuid",
  "trust": { "mode": "pinned", "peerIds": ["..."] }
}
```

```json
{
  "missionId": "mission-uuid",
  "teamId": "team-uuid",
  "title": "实现 AT 局域网组队",
  "intent": "用户 / Lead 描述的完整目标",
  "acceptance": ["mDNS 可发现", "MCP 可列出队友"],
  "leadPeerId": "12D3Koo...",
  "repoRef": "git-url-or-bundle-cid",
  "state": "planning | executing | integrating | done | cancelled"
}
```

### 4.2 成员能力公告（Gossip）

周期性广播：**队友名册外的能力快照**，供 Lead 指派工单：

```json
{
  "peerId": "12D3Koo...",
  "displayName": "dev-alice",
  "teamIds": ["team-uuid"],
  "roles": ["implementer"],
  "tags": ["typescript", "vue", "gpt-4o"],
  "capacity": {
    "maxConcurrent": 2,
    "idleCpuPercent": 40,
    "gpu": false
  },
  "quotas": {
    "tokenBudgetPerHour": 50000,
    "tokenRemaining": 32000,
    "shareEnabled": true
  },
  "network": { "lan": true, "relay": false },
  "signature": "..."
}
```

### 4.3 工单板（Mission DAG）

```json
{
  "missionId": "mission-uuid",
  "planVersion": 1,
  "workOrders": [
    {
      "workOrderId": "wo-1",
      "title": "封装 mDNS 发现",
      "kind": "code_edit | shell | llm_only | review",
      "assignedRole": "implementer",
      "assigneePeerId": null,
      "deps": [],
      "requiredTags": ["typescript"],
      "estTokens": 8000,
      "payloadRef": "cid-or-inline-small",
      "status": "planned | offered | accepted | running | succeeded | failed"
    }
  ],
  "leadPeerId": "12D3Koo...",
  "policy": { "allowReassign": true, "requireLeadMerge": true }
}
```

### 4.4 子任务类型（`kind`）

| kind | 说明 |
|------|------|
| `code_edit` | 在指定仓库上下文内改代码 |
| `shell` | 受限命令（白名单） |
| `llm_only` | 纯推理/文档，无仓库写权限 |
| `review` | 只读审查、建议补丁 |

### 4.5 工单状态机

```
planned → offered → accepted → running → succeeded | failed | cancelled
```

失败时：Lead 可将同一 `workOrderId` **改派**给其他成员（幂等键不变）；必要时多成员竞标式 offer（后期）。

### 4.6 Mission 状态机

```
planning → executing → integrating → done
              ↘ cancelled
```

`integrating`：Lead 合并各工单产出、跑集成验证、统一回报 Host。

---

## 五、端到端流程（团队协同一事）

1. **组队**：各开发者启动 AT，局域网/互联网发现彼此，`at_team_join` 进入同一 **Team**（或 Lead `at_team_create` 邀请）。
2. **开 Mission**：用户在 **Host 里与 Agent 对话**描述「我们要做的事」；Agent 调用 `at_mission_start(intent, acceptance, repoRef)`，本机成为 **Lead**。
3. **团队计划**：Lead 的 Planner（LLM）输出 **Mission DAG**（工单 + 角色 + 依赖 + 验收片段）；可通过 MCP 让人类确认计划。
4. **派发前握手（建议，详见 [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md)）**：对候选成员发 **`dispatch_handshake`**，确认 `canAccept`（Policy、并发、仓库/记录空间就绪）；**仅握手通过者**进入调度与正式派单，避免「派出去无法执行」。
5. **指派**：Scheduler 按角色/标签/负载/网络梯队为每条就绪工单选择成员（本机可兼多工单，但受并发限制）。
6. **协作执行**：对成员发 **WorkOrderOffer**；成员确认后基于 **`repoRef` + Mission 记录空间** 执行；进度 **Progress**，结束必 **Result**（摘要 + `gitCommit` / `recordSpaceRef` / CID 指针）。
7. **结果回传与记录**：P2P 传**结果通知**；**权威产物**写入 **Git 仓库或 Mission 记录仓**（push/fetch），避免大结果仅靠链路、丢失难合并。
8. **合并集成**：Lead 从记录空间 + 主仓分支合并，进入 `integrating`；未达 `acceptance` 则增量规划。
9. **交付**：Mission `done`；可选工单结果 **做种** 复查。

```mermaid
sequenceDiagram
  participant U as User
  participant A as Agent
  participant L as Lead AT
  participant M as 成员 AT

  U->>A: 团队要做的一件事
  A->>L: at_mission_start
  L->>L: LLM 团队计划 / DAG
  L->>M: dispatch_handshake（预检）
  M-->>L: handshake_ack canAccept
  L->>M: WorkOrderOffer
  M->>M: 成员 Agent 执行
  M->>M: 写入记录空间 / git push
  M->>L: work_order_result（指针）
  L->>L: fetch 记录空间 + integrating
  L->>A: Mission 交付
  A->>U: 协同结果
```

---

## 六、网络层细节

### 6.1 发现与连接

| 场景 | 机制 |
|------|------|
| 局域网 | libp2p **mDNS**，零配置发现同网段 AT |
| 互联网 | Bootstrap 列表 + **Rendezvous**（或可选 **Hub** Presence）；**Circuit Relay v2** 打洞与兜底 |

### 6.2 Gossip 主题（建议）

| Topic | 内容 |
|-------|------|
| `aima/team/v1` | Team 名册变更、成员上下线（不含仓库内容） |
| `aima/capability/v1` | 成员角色、标签、配额摘要（不含密钥） |
| `aima/mission/summary/v1` | Mission ID、状态、工单 hash（正文走点对点 stream） |

### 6.3 「种子」语义

- 子任务 **Result** 带内容寻址 ID（CID/hash），完成节点保留 payload **TTL**（如 24h）。
- 其他节点可按 CID **拉取**（重试、多副本），类似做种。
- 不涉及完整 BitTorrent 协议；借鉴分片与多源思想即可。

### 6.4 libp2p 协议 ID（草案）

| Protocol | 用途 |
|----------|------|
| `/aima/task/1.0.0` | 握手、Offer、Result 等 JSON 行（含 `dispatch_handshake`） |
| `/aima/task/progress/1.0.0` | 进度与心跳 |
| `/aima/task/payload/1.0.0` | 上下文与结果块传输（大块优先 Git/CID） |
| `/aima/identity/1.0.0` | 可选：交换信任/签名公钥 |

---

## 七、MCP 工具设计（草案）

### 7.1 团队与组网

| Tool | 说明 |
|------|------|
| `at_status` | 本节点 peerId、所属 Team、当前 Mission 角色（Lead/成员）、并发与配额 |
| `at_join_network` | bootstrap / rendezvous、导出 multiaddr |
| `at_team_create` | 创建 Team，生成邀请凭证 |
| `at_team_join` | 加入 Team |
| `at_team_roster` | 成员名册、在线状态、角色与标签 |
| `at_set_member_policy` | 入队策略：自动/手动接单、信任队友、Token 预算、`shell` 等 |

### 7.2 Mission 与工单

| Tool | 说明 |
|------|------|
| `at_mission_start` | 开启新 Mission（通常本机为 Lead） |
| `at_mission_get` | Mission 状态、验收项、工单板摘要 |
| `at_mission_plan` | 仅生成/更新团队计划 DAG（不指派） |
| `at_mission_dispatch` | 按 DAG 向成员指派工单 |
| `at_mission_plan_and_dispatch` | 计划 + 指派（Agent 常用） |
| `at_work_order_get` | 单工单详情与日志 |
| `at_mission_cancel` | 取消 Mission 或未执行工单 |
| `at_mission_handoff` | 可选：移交 Lead 给其他成员 |
| `at_dispatch_handshake` | （规划）派发前对单工单+成员握手 |
| `at_mission_preflight` | （规划）批量握手矩阵，供 `dispatch_auto` 使用 |

**Resources（可选）**：`aima://missions/{missionId}` 供 Host 订阅 Mission 看板摘要。

---

## 八、安全与信任

| 风险 | 对策 |
|------|------|
| 恶意节点执行危险命令 | `shell` 白名单；默认禁止未信任 peer 的 `shell` |
| Token 与 API Key 泄露 | **永不**经 Gossip 传输；仅本机 Executor 调本机 Key |
| 中间人 | peer 长期身份 Ed25519；Offer/Result 签名 |
| 供应链/仓库泄露 | 派发最小文件集；敏感路径黑名单；可选仅 `llm_only` 对外 |
| 配额耗尽 | Policy 硬上限 + 用户可见 `tokenRemaining` |
| 滥用算力 | 手动接单模式；按 peer 信任等级分级 |

**信任模型（建议分级）**：

1. `self` — 仅本机  
2. `lan` — 局域网自动信任（可关）  
3. `pinned` — 显式添加的 peer 公钥  
4. `open` — 互联网公开接单（默认关闭）

---

## 九、Planner 与调度策略

### 9.1 团队规划原则

- 工单粒度：**一名成员能独立交付、可代码审查、依赖清晰**。
- 每条工单带 `assignedRole` + `requiredTags`，与成员 `roles` / `tags` 匹配。
- 标准流水线：`architect` 方案 → 多路 `implementer` 并行 → `reviewer` / `qa` → Lead `integrating`。

### 9.2 指派优先级（建议）

**网络梯队（已实现于 `at_mission_dispatch_auto`）**

1. **局域网同网段**（`sameSubnet` + 私网 IP）  
2. **局域网其他网段**（私网但非同子网）  
3. **互联网**（仅当 `enableInternet: true` 或策略 `enableInternetDispatch`）；同梯队内按 `linkQuality`（RTT 等）再按角色/标签/负载  

默认 **`enableInternet: false`**，避免无意把工单派到广域节点。

**队内打分**

1. 角色匹配 + 标签匹配  
2. 队友信任等级（Team 内 pinned > lan）  
3. 负载与 `tokenRemaining` 是否覆盖 `estTokens`  
4. Lead 本机兜底（团队仅一人时自动本地闭环）

### 9.3 失败与重试

- 超时或 `failed`：Lead **改派**下一成员（保留 `workOrderId` 幂等键）。  
- 部分成功：DAG 只重开工单失败节点及其下游。

---

## 十、配置项（`aima.config.json` 草案）

```json
{
  "displayName": "alice-laptop",
  "roles": ["implementer", "reviewer"],
  "tags": ["typescript", "vue"],
  "defaultTeamId": null,
  "network": {
    "enableMdns": true,
    "bootstrap": [],
    "rendezvousUrl": null,
    "enableRelay": true
  },
  "memberPolicy": {
    "joinMissions": "manual",
    "acceptWorkOrders": "manual",
    "maxConcurrent": 2,
    "tokenBudgetPerHour": 100000,
    "trustedPeerIds": [],
    "allowShellFromUntrusted": false
  },
  "planner": {
    "provider": "mcp-host",
    "model": null
  },
  "seed": {
    "resultTtlHours": 24
  }
}
```

---

## 十一、仓库结构（规划）

```
aima/
├── docs/
│   ├── DESIGN.md
│   ├── DISPATCH-AND-RESULTS.md  # 握手、结果回传、记录空间
│   ├── GAP-ANALYSIS.md          # 实现缺口
│   ├── OSS-STANDARD.md        # 开源成熟度
│   ├── MCP-TOOLS.md           # MCP 工具参考
│   ├── FLOWS.md
│   ├── LESSONS.md
│   └── HUB-SERVER.md
├── packages/
│   ├── at-mcp/            # MCP Server 入口（M0 可用）
│   ├── at-core/           # DAG、调度、SQLite
│   ├── at-network/        # libp2p mDNS / offer 协议
│   └── at-executor/       # 执行适配（占位，Host Agent 执行）
├── .cursor/mcp.json.example
└── README.md
```

---

## 十二、分阶段实施路线

| 阶段 | 范围 | 验收 |
|------|------|------|
| **M0** | 单机「一人团队」：`at_mission_*` + 本机工单闭环（无 P2P） | 同一 Mission 内多工单本地协同 |
| **M1** | 局域网组队：mDNS + `at_team_*` + 手动工单 offer/accept | 两台电脑同一 Mission 分工 |
| **M2** | 成员 Gossip + 按角色自动指派 + Member Policy + 局域网优先派发 | 小队自动协作完成一件事 |
| **M2.5** | 派发前握手 + Mission 记录空间 + 结果 Git/指针回传 | 派发可执行；结果可拉取合并 |
| **M3** | Rendezvous + Relay，远程队友入网 | 跨网 Mission（先 `llm_only` / review） |
| **M4** | 做种 TTL、CID、Mission 审计日志 | 改派、复查、交付可复现 |
| **M5** | Rust executor sidecar、性能与沙箱隔离 | 大型 Mission、重 shell 工单 |

---

## 十三、互联网 Hub（**完全可选**，非产品前提）

**AT 不依赖 Hub。** 局域网 mDNS、节点互连、Lead 持会话、成员做种，即可协同；跨网用 **bootstrap、Rendezvous/Relay、队友做种**，**均不必**有 Hub（Hub 见上，亦为可选）。

仅当你（或用户）**主动配置** `hubUrl` 时，才启用 **[AT Hub 方案](./HUB-SERVER.md)** 作为体验增强：NAT/Relay 目录、Mission 远程只读恢复、种子镜像。**执行始终在节点 P2P**；Hub 宕机不应阻断已组网团队的核心协作（实现上需双写本地 + 可选 Hub）。

---

## 十四、开放问题（后续迭代）

- 仓库同步：git bundle vs sparse checkout vs IPFS（体积与延迟权衡）  
- 各 Host 专用 Executor 适配（Cursor SDK、CLI、自定义 Webhook 等）：按宿主能力与许可分别集成  
- 双 Lead / Mission 移交时的工单锁与所有权  
- 成员贡献度量：用于团队内可见「谁做了哪块」（非结算也可先做展示）  
- 虚拟组网（Tailscale 等）：**维持计划外**，除非日后单独立项  

---

## 十五、术语表

| 术语 | 说明 |
|------|------|
| AT | AI码 艾玛；Aima Team — 协同开发 MCP |
| Team | AI 团队编组，多名成员节点 |
| Mission | 团队共同完成的**一件事**，含验收标准 |
| Lead | 牵头成员：规划、指派、合并交付 |
| Work Order | 工单，Mission 下的分工单元 |
| DAG | 工单依赖图 |
| Offer / Accept | Lead 指派与成员接单握手 |
| Gossip | 成员能力、Mission 摘要的 epidemic 广播 |
| Rendezvous | 轻量入网服务，不存储 Mission 正文 |
| 做种 | 工单完成后短时保留结果，供队友按 CID 拉取复查 |

---

*文档版本：v0.2 — 产品定位调整为「协同开发 / AI 团队」；技术选型与 v0.1 兼容。*