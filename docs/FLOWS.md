# AT 设计流程图

> 与 [DESIGN.md](./DESIGN.md) 配套；**M0 实线**为当前已实现路径，虚线为 M1+。

---

## 1. 系统上下文（M0 / M1）

```mermaid
flowchart LR
  User[开发者]
  Cursor[Cursor Agent]
  MCP[AT MCP Server]
  Core[at-core\nMission / 工单 / SQLite]
  User --> Cursor
  Cursor -->|stdio tools| MCP
  MCP --> Core
```

---

## 2. 总体协同流程（产品级）

```mermaid
flowchart TB
  subgraph Team["AI 团队（M1+ 多节点；M0 仅本机）"]
    Lead[Lead]
    M1[成员 A]
    M2[成员 B]
  end

  Start([用户：一件事]) --> MS[at_mission_start]
  MS --> Plan[Host LLM 拆工单 JSON]
  Plan --> AP[at_mission_apply_plan]
  AP --> Disp[at_mission_dispatch]
  Disp --> Loop{还有待执行\n且依赖满足?}
  Loop -->|是| Offer[Offer / 认领工单]
  Offer --> Exec[成员 Agent 执行]
  Exec --> Done[at_work_order_complete]
  Done --> Loop
  Loop -->|否| Int[integrating 合并]
  Int --> End([Mission done])

  Lead -.-> MS
  Lead -.-> Disp
  M1 -.-> Exec
  M2 -.-> Exec
```

---

## 3. Mission 状态机

```mermaid
stateDiagram-v2
  [*] --> planning: at_mission_start
  planning --> executing: apply_plan + dispatch
  executing --> executing: 工单完成 / 失败改派
  executing --> integrating: 所有工单 succeeded
  integrating --> done: Lead 确认验收
  planning --> cancelled: cancel
  executing --> cancelled: cancel
  integrating --> cancelled: cancel
  done --> [*]
  cancelled --> [*]
```

---

## 4. 工单状态机（core 强制）

```mermaid
stateDiagram-v2
  [*] --> planned
  planned --> offered: dispatch
  offered --> accepted: claim / 自动接单 M0
  accepted --> running: 开始执行
  running --> succeeded: complete ok
  running --> failed: complete fail
  failed --> offered: 改派 M1+
  planned --> cancelled
  offered --> cancelled
  accepted --> cancelled
  running --> cancelled
  succeeded --> [*]
  failed --> [*]
  cancelled --> [*]
```

---

## 5. M0 MCP 调用序列（开发验收）

```mermaid
sequenceDiagram
  participant U as 用户
  participant A as Cursor Agent
  participant M as at-mcp
  participant C as at-core

  U->>A: 描述 Mission 目标
  A->>M: at_mission_start(intent, acceptance)
  M->>C: create Mission
  M-->>A: missionId

  Note over A: LLM 输出 workOrders JSON
  A->>M: at_mission_apply_plan(missionId, workOrders)
  M->>C: 校验 DAG + 写入
  A->>M: at_mission_dispatch(missionId)
  M->>C: 就绪工单 → offered/accepted（本机）

  loop 直到无 ready 工单
    A->>M: at_work_order_next(missionId)
    M-->>A: 工单详情
    Note over A: 在仓库内实现
    A->>M: at_work_order_complete(id, summary, succeeded)
    M->>C: 更新 DAG 就绪集
  end

  A->>M: at_mission_get(missionId)
  M-->>A: 状态 integrating / done
```

---

## 5.1 派发前握手与结果记录（设计目标）

```mermaid
sequenceDiagram
  participant L as Lead
  participant M as 成员
  participant R as Git / 记录空间

  L->>M: dispatch_handshake
  M-->>L: canAccept + repoStatus
  L->>M: work_order_offer
  M->>R: commit 结果 result.json / 分支
  M->>L: work_order_result（commit 指针）
  L->>R: fetch / 读 results
  L->>L: integrating
```

详见 [DISPATCH-AND-RESULTS.md](./DISPATCH-AND-RESULTS.md)。

---

## 6. 模块依赖（代码）

```mermaid
flowchart TB
  subgraph packages
    MCP[packages/at-mcp]
    CORE[packages/at-core]
    NET[packages/at-network\nlibp2p mDNS]
    EXE[packages/at-executor\n占位 M1+]
  end
  MCP --> CORE
  MCP -.-> NET
  MCP -.-> EXE
  NET -.-> CORE
  EXE -.-> CORE
```

---

## 7. M1 组网流程（计划）

```mermaid
sequenceDiagram
  participant A as 节点 A Lead
  participant B as 节点 B 成员
  participant P2P as libp2p

  A->>P2P: mDNS / bootstrap 发现
  B->>P2P: 同 Team 连接
  A->>P2P: WorkOrderOffer
  B->>P2P: Accept
  B->>B: 本地 Agent 执行
  B->>P2P: Result + CID
  A->>A: integrating
```

---

## 8. 可选 Hub 数据流（计划）

```mermaid
flowchart LR
  N[AT 节点]
  P2P[libp2p 主路径]
  H[Hub 可选]
  N <-->|工单/进度| P2P
  N -->|异步镜像 Mission| H
  N -->|CID 可选上传| H
```