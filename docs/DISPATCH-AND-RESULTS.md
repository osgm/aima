# 派发前握手、执行结果回传与记录空间

> 设计补充，与 [DESIGN.md](./DESIGN.md) 一致。**当前代码（M2.5）** 已实现握手、`dispatch_auto` 内 preflight、记录空间目录与可选 Git remote；本文仍作协议与目录约定 SOt。

---

## 一、动机

| 问题 | 对策 |
|------|------|
| 派发后成员无法执行（无仓库、Policy 拒绝、并发满、环境缺依赖） | **派发前先握手**，仅向「明确能接」的节点派单 |
| 执行结果仅靠 P2P 易丢、体积大、难合并 | **必回传结果元数据** + 正文进 **Git / 记录空间**，网络只传指针 |
| Lead 合并不一致 | 以 **同一 Mission 记录空间** 为权威产物线，P2P 作通知与加速 |

---

## 二、派发前握手（Preflight Handshake）

### 2.1 原则

1. **先握手，后指派**：Scheduler 的候选集 = 已通过握手的节点（对应该 Mission / 工单类型）。  
2. **握手是询问，不是派单**：不改变工单状态为 `offered`，直至正式 `WorkOrderOffer`。  
3. **可批量**：Lead 在一次 Mission 派发前，对「就绪工单 × 候选成员」做矩阵预检。  
4. **有时效**：`handshakeToken` / `expiresAt`（建议 2～5 分钟），过期需重握手。

### 2.2 报文（libp2p `/aima/1.0.0` 扩展）

**请求 `dispatch_handshake`**（Lead → 成员）：

```json
{
  "type": "dispatch_handshake",
  "payload": {
    "handshakeId": "uuid",
    "missionId": "uuid",
    "workOrderId": "wo-1",
    "kind": "code_edit",
    "assignedRole": "implementer",
    "requiredTags": ["typescript"],
    "estTokens": 8000,
    "repoRef": "https://github.com/org/app.git",
    "repoRefCommit": "abc123",
    "recordSpaceRef": "aima://missions/{missionId}",
    "expiresAt": "ISO-8601"
  }
}
```

**响应 `dispatch_handshake_ack`**（成员 → Lead）：

```json
{
  "type": "dispatch_handshake_ack",
  "payload": {
    "handshakeId": "uuid",
    "peerId": "12D3Koo...",
    "canAccept": true,
    "reason": "policy_ok, repo_ready, capacity_ok",
    "rejectCode": null,
    "activeCount": 1,
    "maxConcurrent": 2,
    "repoStatus": "cloned | shallow_ok | missing | insufficient",
    "recordSpaceReady": true
  }
}
```

`canAccept: false` 时 `rejectCode` 示例：`policy_manual`、`capacity_full`、`tags_mismatch`、`shell_denied`、`repo_missing`、`record_space_unavailable`。

### 2.3 与现有流程的关系

```mermaid
sequenceDiagram
  participant L as Lead
  participant M as 成员

  Note over L: 规划 DAG 完成
  L->>M: dispatch_handshake（每个 工单×候选）
  M-->>L: dispatch_handshake_ack
  Note over L: 仅 canAccept=true 进入调度
  L->>M: work_order_offer（正式派单）
  M-->>L: offer_response / 自动 accept
  M->>M: 执行
  M-->>L: work_order_result + 记录空间指针
```

### 2.4 MCP（规划）

| Tool | 说明 |
|------|------|
| `at_dispatch_handshake` | 对单个 `workOrderId` + `peerId` 握手 |
| `at_mission_preflight` | 对 Mission 就绪工单批量握手，返回矩阵 |
| `at_mission_dispatch_auto` | **实现后**：内部先 `preflight`，再 Offer（与局域网/互联网策略叠加） |

---

## 三、执行与结果回传

### 3.1 成员侧义务

1. 在 **`accepted` → `running`** 后按工单要求改仓库或产出制品。  
2. 结束前 **必须** 产生一条 **结果记录**（见第四节），并通知 Lead。  
3. 网络层发送 **`work_order_result`**（已有雏形），内容以 **指针为主**，大对象不走长消息。

**`work_order_result` 载荷（增强）**：

```json
{
  "missionId": "uuid",
  "workOrderId": "wo-1",
  "fromPeerId": "12D3Koo...",
  "succeeded": true,
  "summary": "实现 mDNS 发现封装，单测通过",
  "branch": "aima/wo-1",
  "gitCommit": "def456",
  "recordSpaceRef": "aima://missions/{missionId}/results/wo-1",
  "artifactRefs": [
    { "kind": "patch", "cid": "bafy...", "path": "results/wo-1.patch" },
    { "kind": "log", "cid": "bafy...", "path": "results/wo-1.log" }
  ]
}
```

### 3.2 Lead 侧

1. 收到 `work_order_result` 后，按 `gitCommit` / `recordSpaceRef` **拉取或 fetch** 验证。  
2. 更新工单板状态；进入 `integrating` 时以 **记录空间 + 主仓库** 合并。  
3. 若 P2P 结果丢失：从 **记录空间** 按 `workOrderId` 拉取（避免「派发了但结果回不来」）。

---

## 四、Mission 记录空间（Git / 记录仓）

### 4.1 是什么

与 Mission 绑定的 **可版本化产物区**，与「各成员本机执行仓库」配合：

| 类型 | 说明 |
|------|------|
| **主仓库 `repoRef`** | 用户真实工程项目；成员在本地 clone，工单分支 `aima/{workOrderId}` 推送约定远端 |
| **Mission 记录仓** | 可选：同仓下的 **`aima/missions/{missionId}/`** 目录，或独立 **记录远程仓** /  bare repo |

记录仓存：**握手日志摘要、工单结果 JSON、补丁、构建日志、CID 索引** —— 不强制存全量源码（源码以 Git 分支为准）。

### 4.2 目录约定（示例）

```text
aima/missions/{missionId}/
  mission.json          # 元数据、验收项快照
  plan/v1/dag.json      # 工单板快照
  handshakes/{woId}.json
  results/{woId}/
    result.json         # 与 work_order_result 一致
    changes.patch
    agent.log
  integrate/
    merge-notes.md
```

### 4.3 为何能避免「结果回传失败」

| 通道 | 作用 |
|------|------|
| P2P `work_order_result` | **通知 + 指针**，低延迟 |
| Git push / fetch（团队 remote） | **权威、可重试**，合并友好 |
| CID 做种 / 可选 Hub | 大文件与离线补拉 |

成员完成时：**先写记录空间（commit/push）→ 再发 P2P 带 commit hash**。Lead 未收到消息仍可 `git fetch` / 读记录路径。

### 4.4 配置

`repoRef` 在 `at_mission_start`；可选 `recordSpaceRef`：

```json
{
  "recordSpace": {
    "mode": "git_subtree | git_remote | local_only",
    "remoteUrl": "https://gitee.com/org/aima-records.git",
    "branch": "mission/{missionId}"
  }
}
```

`local_only`：仅本机 `.aima/missions/{id}/`（单人团队 M0）；组队默认推向 **团队可见 remote** 或 Mission 专用分支。

---

## 五、派发策略（与局域网 / 互联网并列）

1. **Preflight**：候选成员 `canAccept=true`。  
2. **网络梯队**：同网段 → 局域网 →（可选）互联网按 `linkQuality`。  
3. **正式 Offer**：仅对握手通过者。  
4. **失败改派**：对新成员重新 **握手**，再 Offer（`workOrderId` 幂等不变）。

---

## 六、实现路线图（建议）

| 阶段 | 内容 |
|------|------|
| **M2.5** | `dispatch_handshake` / `ack` 协议；`at_mission_preflight`；`dispatch_auto` 内嵌预检 |
| **M2.6** | Mission 记录目录 + `result.json` 规范；`complete` 写本地记录空间 |
| **M3+** | Git push/pull 集成、与 `repoRef` 分支策略、Hub 仅存 CID 索引 |

---

## 七、实现状态（截至 v1.2）

| 能力 | 状态 |
|------|------|
| `dispatch_handshake` + `at_mission_preflight` | ✅ |
| `dispatch_auto` 内嵌 preflight、失败换候选人 | ✅ |
| `.aima/missions/{id}/` + `result.json` | ✅ |
| `recordSpaceGitRemote` + `at_mission_sync_record_space` | ✅ |
| P2P `work_order_result` + 记录空间指针 | ✅ |

仍可选增强：Hub 仅存 **CID 索引**、大规模离线补拉 — 见 [ROADMAP-PHASE-H2.md](./ROADMAP-PHASE-H2.md) H2.3 / H2.8。

边缘场景与规模化项见 [GAP-ANALYSIS.md](./GAP-ANALYSIS.md)。

---

*文档版本：v1.2*