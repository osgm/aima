# 阶段 H2 / M3 路线图

> **启动日期**：2026-12-20。在 H1（Presence + Mission 快照 + Relay 目录）之上，补齐互联网增强层与生态集成骨架。

## 里程碑

| 代号 | 范围 | 状态 |
|------|------|------|
| **H2.1** | Ed25519 `X-AT-*`、Hub Team/Mission 会话 CRUD、Mission `PATCH` + etag | ✅ |
| **H2.2** | Hub WSS + MCP `at_hub_wss_watch` / 成员 `syncFromHubSnapshot` | ✅ |
| **H2.3** | Seed 索引 + Hub blob `PUT/GET`、客户端 `@aitama/seed`、MCP `at_seed_*` | ✅ |
| **H2.4** | `mission_summary` P2P fanout + `AIMA_GOSSIP` 桥 | ✅ 单播 fanout + GossipSub（`AIMA_GOSSIP=1`） |
| **H2.5** | GitHub Webhook → Hub inbox → MCP 自动开 Mission | ✅ |
| **H2.6** | Executor Host 适配说明 + 接口（`docs/EXECUTOR-SDK.md`） | ✅ Cursor 指南；其它 Host 待补 |
| **H2.7** | MCP Registry 清单 `registry/mcp-server.json` | 📋 骨架 |
| **H2.8** | IPFS CID 互操作（仅 `sha256:` / `bafy` 指针规范，无节点嵌入） | 📋 草案 |

## 验收（H2 最小闭环）

1. 两节点：Lead `POST /v1/teams`，成员 `join` 并登记公钥。  
2. Lead `PUT` Mission → 成员 **WSS** 收到 `mission.updated`。  
3. 工单完成登记 `POST /v1/seeds`，对方 `GET locate` + `GET /v1/blobs/{cid}` 拉取。  
4. 开启 `AIMA_HUB_REQUIRE_SIG=1` 时，无签名请求 401。

## 依赖文档

- [HUB-SERVER.md](./HUB-SERVER.md) API 草案  
- [DESIGN.md](./DESIGN.md) §6 Gossip、§签名  
- [OSS-STANDARD.md](./OSS-STANDARD.md) Registry  

## 刻意后置

- Hub 多副本 + Redis WSS  
- Jira / GitLab Webhook  
- 各 Host 官方 SDK 二进制发布  
- 链上 / IPFS 全节点  