# AT Hub — 互联网汇合服务（会话 + 种子 + NAT）

> **非必选。** 协议与客户端以 **无 Hub 可完整协同** 为默认；Hub 仅在你或团队 **自愿启用** `hubUrl` 时参与，用于跨网体验增强。  
> 在 **节点仍对等执行** 的前提下，可选的一台/一组 **Hub** 可协助：互联网组队、NAT/Relay 目录、Mission **会话备份与恢复**、制品 **种子缓存**。  
> Hub **不运行**大模型、**不持有** API Key；大 payload 仍 **P2P 优先**，Hub 只做可选镜像。

### 已实现（H1，仓库内）

| 组件 | 包 / 命令 | 能力 |
|------|-----------|------|
| Hub | `npm run dev:hub` · `@aitama/hub` | `GET /health`、`PUT /v1/presence`、`GET /v1/peers`、`POST /v1/relays/register`；可选 `AIMA_HUB_TOKEN` |
| Relay | `npm run dev:relay` · `@aitama/relay` | libp2p Circuit Relay v2；`AIMA_HUB_URL` 时自动向 Hub 登记 |
| 客户端 | MCP `AIMA_HUB_URL` + `AIMA_AUTO_JOIN_NETWORK` | 启动即登记 Hub；`at_hub_ping`；`shareableAddrs`（配合 `AIMA_PUBLIC_HOST`） |
| Mission 快照 | `PUT/GET /v1/missions/{id}` | Lead：`at_mission_hub_publish` 或 `AIMA_HUB_AUTO_PUBLISH`；成员：`at_mission_hub_fetch` / `at_mission_get({ hubFallback: true })` |
| NAT | `autoNAT` + `dcutr` | 配置 Hub 入网时客户端启用打洞（仍依赖 Relay 兜底） |
| 一键本机 | `npm run dev:stack` | 见 [README §跨网](../README.md) |

| H2（进行中） | `@aitama/hub` 0.0.2 | Team `POST /v1/teams` + `join`；Mission `PATCH` + etag；WSS `/v1/teams/{id}/signal`；Seed + `blobs`；GitHub Webhook 草案；Ed25519 可选 `AIMA_HUB_REQUIRE_SIG` |
| 客户端 | `@aitama/core` 0.0.7 | `at-identity.json` + `X-AT-*` 签名 |
| 种子 | `@aitama/seed` 0.0.1 | `publishWorkOrderArtifact`（sha256 CID + Hub mirror） |
| Gossip | `@aitama/network` | 主题常量 + `AIMA_GOSSIP=1` 占位桥 |

未实现：GossipSub 实装、IPFS 全节点、Hub 多副本 Redis、Jira Webhook、Relay token 签发。

---

## 一、设计原则

| 原则 | 说明 |
|------|------|
| **默认无 Hub** | `hubUrl` 为空即纯 P2P；MCP/组网不依赖任何中央服务 |
| P2P 优先 | 工单指派、进度、小消息走 libp2p；Hub 仅作可选副本与缓存 |
| 可随时摘掉 | 关闭 Hub 或停服后，节点用 Gossip + 本地库 + 成员做种继续；仅「Hub 独有条目」丢失 |
| 谁用谁担运维 | 官方 Hub 可设为 **便利选项**；不自建则零服务器负担 |
| 会话 ≠ 执行 | Hub 存 **元数据与索引**；执行在各 Member 本机 |
| 种子是缓存 | 内容寻址（CID）；Hub 可删；成员节点仍可 **做种** |
| 单体可运维 | v1 一个进程 + PostgreSQL/SQLite + 对象存储（或本地磁盘） |

---

## 二、逻辑架构

```mermaid
flowchart TB
  subgraph Internet["互联网"]
    subgraph Hub["AT Hub（你可运营）"]
      API[HTTP/gRPC API + WSS]
      SESS[Session Store 会话元数据]
      SEED[Seed Index + Blob Cache 种子]
      NATSVC[NAT Coordinator 地址与 Relay 目录]
    end
    N1[AT 节点 A]
    N2[AT 节点 B]
    RLY[可选 Relay 进程\n可与 Hub 同机]
  end

  N1 <-->|libp2p 直连 / 经 Relay| N2
  N1 --> API
  N2 --> API
  N1 -.->|register relay circuit| RLY
  N2 -.->|register relay circuit| RLY
  API --> SESS
  API --> SEED
  API --> NATSVC
```

**三个面对节点的能力：**

1. **Presence & NAT（入网）** — 登记可达地址、下发候选 peer / relay、Team 房间频道（WSS）。  
2. **Session（会话）** — Mission/工单板 **权威副本**（Lead 写入，成员只读或受权写）。  
3. **Seed（种子）** — 按 CID 登记制品；支持 upload / download / 谁在做种。

---

## 三、NAT 与连接策略（推荐落地顺序）

节点启动后 **并行** 尝试，成功后优先 **直连**：

```
1. 向 Hub 注册 presence（见下）
2. 拉取同 Team 成员地址 + 推荐 Relay 列表
3. libp2p: 直连 → AutoNAT 探测 → 打洞（DCUtR）→ Circuit Relay v2
4. 数据通道：小控制面可走 WSS（经 Hub）；大文件走 libp2p bitswap 式或 HTTPS 向 Hub / peer 拉 CID
```

### 3.1 Presence 注册（Hub API）

节点周期性 `PUT /v1/presence`（建议 30s 心跳，TTL 90s）：

```json
{
  "peerId": "12D3Koo...",
  "teamIds": ["team-uuid"],
  "addrs": {
    "libp2p": ["/ip4/x.x.x.x/tcp/4001/p2p/...", "/dns4/hub.example/p2p-circuit/p2p/..."],
    "natType": "full_cone | restricted | symmetric | unknown",
    "observedIp": "203.0.113.1",
    "supportsRelay": true
  },
  "caps": { "roles": ["implementer"], "maxConcurrent": 2 },
  "sig": "ed25519(...)"
}
```

Hub 返回：

```json
{
  "self": { "observedIp", "natHints": ["try_relay_first"] },
  "peers": [{ "peerId", "libp2pAddrs", "online": true }],
  "relays": [{ "peerId", "multiaddr", "load": 0.3 }],
  "wssUrl": "wss://hub.example/v1/teams/{teamId}/signal"
}
```

### 3.2 NAT 处理分工

| 机制 | 谁提供 | 作用 |
|------|--------|------|
| **观测地址** | Hub 看 HTTP 源 IP + 可选 STUN 式 UDP 探测 | 帮助节点写进 libp2p 公告 |
| **打洞** | libp2p DCUtR（节点间） | 能打通则直连，延迟最低 |
| **Relay** | Hub 同机或边缘 **Relay 进程**（libp2p circuit） | 对称 NAT / 失败兜底；Hub 只 **目录 + 鉴权**，流量经 Relay |
| **WSS 信令** | Hub | Mission 状态增量、工单 offer 副本；**不替代** P2P，只保证「连不上 peer 时 Mission 仍可读」 |

对称 NAT 比例高时：配置 **强制先 relay 再 upgrade 直连**（libp2p 支持连接升级）。

### 3.3 与纯 Rendezvous 的关系

原 DESIGN 中的轻量 Rendezvous **可合并进 Hub 的 Presence 模块**；不必两个服务。

---

## 四、会话管理（Session）

### 4.1 存什么、不存什么

| 存 Hub（会话层） | 不存 Hub |
|----------------|----------|
| Team / 成员关系、邀请码 | 仓库源码全文（仅 `repoRef` / bundle CID） |
| Mission 元数据、`acceptance`、状态机 | API Key、环境变量 |
| 工单板 DAG 快照（`planVersion`） | 大模型完整 prompt（可选摘要 hash） |
| 工单状态、assignee、时间线事件 | |
| 各工单 `resultCid` 指针 | |

### 4.2 权威性与冲突

- **Lead 写入权**：`mission.plan`、`workOrders` 结构变更仅 `leadPeerId` 签名提交。  
- **成员写入权**：仅更新 **指派给自己的工单** 状态与 `resultCid`。  
- **版本**：`planVersion` + `etag`；乐观锁，冲突返回 409 由 Lead 合并。  
- **离线**：成员可通过 Hub `GET /missions/{id}` 恢复看板；重连 libp2p 后继续执行。

### 4.3 实时同步

- **主路径**：libp2p 上 Mission 摘要 Gossip（低延迟）。  
- **备路径**：Hub **WSS** `team/{teamId}` 推送 `mission.updated`（互联网友好，穿 NAT 容易）。  
- 节点策略：`prefer_p2p`，超时 2s 未收到则读 Hub。

### 4.4 核心 API（草案）

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/v1/teams` | 创建 Team，返回 `inviteCode` |
| POST | `/v1/teams/join` | 凭邀请 + peer 公钥入队 |
| POST | `/v1/missions` | Lead 创建 Mission |
| PATCH | `/v1/missions/{id}` | Lead 更新计划/状态 |
| GET | `/v1/missions/{id}` | 全员读工单板 |
| PATCH | `/v1/missions/{id}/work-orders/{woId}` | 成员更新工单状态、上报 resultCid |
| GET | `/v1/missions/{id}/events` | 审计时间线（SSE/WebSocket） |

鉴权：每节点 **长期 Ed25519**；Hub 存 `peerId → publicKey`；请求头 `X-AT-Peer` + `X-AT-Sig`。

---

## 五、种子管理（Seed）

### 5.1 模型

- 制品切块 → **CID**（如 `bafy...` 或 `sha256:`）；与 DESIGN「做种」一致。  
- **SeedRecord**（Hub 索引）：谁持有、TTL、大小、关联 `missionId`/`workOrderId`。

```json
{
  "cid": "bafy...",
  "size": 1048576,
  "kind": "patch | log | bundle | artifact",
  "missionId": "...",
  "workOrderId": "wo-1",
  "seeders": [
    { "peerId": "12D3...", "until": "2026-12-20T00:00:00Z", "source": "peer" },
    { "peerId": "hub-cache", "until": "...", "source": "hub" }
  ],
  "policy": { "minSeeders": 1, "hubCacheTtlHours": 72 }
}
```

### 5.2 数据流

1. 成员完成工单 → 本地生成制品 → **可选** `POST /v1/seeds` 登记 CID + 元数据。  
2. **上传策略**（可配置）：  
   - `p2p_only`：只登记，不传到 Hub；他人向 peer 拉。  
   - `hub_mirror`：同时 `PUT /v1/blobs/{cid}`，Hub 作 **缓存种子**（团队小文件、补丁推荐）。  
   - `hub_required`：超过 P2P 失败重试次数后强制 mirror（审计/合规）。  
3. 下载：`GET /v1/seeds/{cid}/locate` → 返回 peer 列表 + 是否有 `hub-cache` → 客户端 **并行多源**拉取（BT 思想，不必 BT 协议）。

### 5.3 Hub 存储

| 组件 | 建议 |
|------|------|
| 索引 | PostgreSQL / SQLite 表 `seeds`, `seeders`, `blobs` |
| _blob_ | 本地磁盘或 S3 兼容；按 CID 去重；全局配额 + 按 Team 配额 |
| 清理 | TTL 任务 + LRU；Mission `done` 后保留 `retentionDays` |

### 5.4 API（草案）

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/v1/seeds` | 登记 CID、关联工单、宣告本节点做种截止时刻 |
| PUT | `/v1/blobs/{cid}` | 上传块（支持 Content-Range 续传） |
| GET | `/v1/seeds/{cid}/locate` | 种子者 + Hub 是否命中 |
| GET | `/v1/blobs/{cid}` | 从 Hub 拉取 |
| DELETE | `/v1/seeds/{cid}` | Lead/管理员撤销（合规） |

---

## 六、部署方案

### 6.1 最小生产（单机）

```
hub.example.com
├── at-hub        # API + WSS + Presence（:443）
├── at-relay      # libp2p circuit（:4001 TCP + :4002 QUIC 可选）
├── postgres      # 或 sqlite（<50 人团队）
└── blob volume   # /data/blobs
```

- **TLS 必须**（WSS + HTTPS）。  
- Relay 与 Hub **同机房**，降低 RTT。

### 6.2 横向扩展（后期）

| 层 | 扩展 |
|----|------|
| API | 无状态多副本 + Redis 发布 WSS |
| Presence | Redis TTL + 分片 team 频道 |
| Blob | S3；CDN 只读 |
| Relay | 多区域边缘 Relay，Hub 只做 **目录与 token** |

### 6.3 节点配置片段

```json
{
  "network": {
    "hubUrl": "https://hub.example.com",
    "wssUrl": "wss://hub.example.com",
    "enableRelay": true,
    "relayFallback": "after_direct_fail",
    "seedPolicy": "hub_mirror"
  }
}
```

---

## 七、安全

| 项 | 措施 |
|----|------|
| 传输 | TLS 1.3；WSS |
| 身份 | Ed25519 peer 身份；Team 邀请码 + 可选管理员审批入队 |
| 授权 | RBAC：Lead / member；工单级写权限 |
| Blob | 可按 Team 加密后再上传（Hub 只见密文 CID） |
| 滥用 | 上传限速、单 Team 容量、Invite 轮换 |
| Relay | 仅对已入队 peer 签发短期 **relay reservation token** |

---

## 八、与 AT 客户端分工（落地清单）

| 客户端模块 | 行为 |
|------------|------|
| `at-network` | 启动注册 Presence；消费 relays；libp2p 打洞/relay |
| `at-core` | Mission 写 Hub + Gossip 双写；冲突以 Hub etag 为准（可配置） |
| `at-seed` | 完成工单 → register seed；按 policy mirror blob |
| MCP | `at_join_network` 增参 `hubUrl`；`at_mission_get` 可走 Hub 恢复 |

---

## 九、实施阶段建议

| 阶段 | Hub 范围 | 验收 |
|------|----------|------|
| H1 | Presence + Team/Mission CRUD + WSS 推送 | 两客户端跨网看到同一工单板 |
| H2 | libp2p Relay 目录 + 同机 Relay | 对称 NAT 下可互通 |
| H3 | Seed 索引 + Hub blob mirror | 工单补丁离线可拉 |
| H4 | 多 Relay、配额、加密 blob | 小规模生产 |

---

## 十、开放选择（需你拍板）

1. **会话权威**：默认 Hub 权威 vs P2P 权威（建议：**Hub 权威 + P2P 加速**）。  
2. **大文件**：补丁 <1MB 走 Hub；更大 **仅 P2P + 分片**（Hub 只索引）。  
3. **官方 Hub vs 自建**：协议同一套；客户端只换 `hubUrl`。

---

*文档版本：v0.1 — 对应 DESIGN.md v0.2 的互联网增强层。*