# 借鉴清单 — 成熟经验映射到 AT

> 来源：p2p-swarm、agichan、OpenAgentSwarm、Concord/Befall、agent-collab-mcp、OpenPond 等公开方案。  
> **采用**：写入 AT 设计与 M0 实现；**不采用**：链上注册、强制中心 Host、Tailscale、算力市场叙事。

---

## 一、产品与流程

| 借鉴自 | 做法 | AT 采纳 |
|--------|------|---------|
| **p2p-swarm** | 一事（Goal）→ 首 Agent 规划 → 并行工单 → 互审；本地 node + MCP 接 Claude | **Mission + 工单板**；Host Agent 规划后 `at_mission_apply_plan` |
| **p2p-swarm** |  signed event log，全员推导同一看板 | M1+ Gossip；M0 **SQLite 单源**，为双写 Hub/P2P 预留 |
| **agichan** | Manager 派单 / Worker CLAIM；**STATUS 由 Agent 文本判定**非 exit code | Lead 指派；`at_work_order_complete` 带 **summary + status** |
| **agichan** | 每任务 **git 分支** | 工单结果记录 `branch` / `patchRef`（M0 字段预留） |
| **OpenAgentSwarm** | 任务 **租约 lease**、提交、评审、状态机不可跳过 | 工单 `planned→…→succeeded`；后期 `review` 态 |
| **agent-collab-mcp** | SQLite + **角色状态机**（架构/构建/审查） | `assignedRole` + `kind`；core 层校验转移 |
| **Concord / Befall** | **认领再编辑**、交接、presence | M2+ `vs_lock` 类能力；M0 **先 claim 工单** 再让 Host 执行 |

---

## 二、技术栈

| 借鉴自 | 做法 | AT 采纳 |
|--------|------|---------|
| **p2p-swarm** | Hyperswarm：DHT + UDP 打洞 + Noise | **libp2p**：mDNS + DCUtR + Relay（M1+） |
| **OpenPond / SwarmMind** | libp2p GossipSub 能力公告 | `aima/capability/v1`、`aima/mission/summary/v1` |
| **OpenPond v3** | 打洞失败时用可靠中继（Iroh 哲学） | **Relay v2 兜底**；Hub 仅目录可选 |
| **Concord** | **local-first** MCP，单进程小服务 | `at-mcp` stdio + `~/.aima` 或项目内 `.aima` 数据目录 |

---

## 三、派发与结果（设计补充）

| 建议 | AT 采纳 |
|------|---------|
| 派发前先确认节点能接 | **`dispatch_handshake`**，调度仅使用 `canAccept` 节点（[DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md)） |
| 执行后必须回传结果 | **`work_order_result`** + 记录空间必填元数据 |
| Git / 记录仓避免结果传不回来 | Mission **记录空间** + 分支 push；P2P 只带 **commit / CID 指针** |

## 四、M0 实现边界（当前开发）

- **有**：Mission、工单 DAG、本地调度（Lead=本机）、MCP 全流程、SQLite。  
- **无**：libp2p、Hub、文件锁、各 Host 专用 SDK 的自动无人值守执行（M0–M2 由 **Host Agent 读工单后执行**）。
- **规划器**：不在 AT 内嵌 LLM；由 **上层 Agent** 生成 JSON 计划后调用 `at_mission_apply_plan`（与 p2p-swarm「Agent 自己规划」一致）。

---

## 五、刻意不做（计划外）

- Tailscale / 虚拟组网集成  
- 链上身份 / 代币 escrow（agichan、OpenPond）  
- 无 Relay 的纯公网（p2p-swarm 已知坑；AT M3 明确 Relay）  
- Befall 式**强制**云端 room（AT Hub 可选）