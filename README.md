# aima — AI码 艾玛（AT）

**协同开发 MCP**：把各开发者机器上的 AI Agent 编组成 **AI 团队**，合力完成一件开发事项（Mission）。

- **MCP 名称**：AI码 艾玛  
- **简称**：AT（Aima Team）  
- **当前阶段**：**M1** — Mission / 工单板 + **libp2p mDNS** 局域网组队与远程工单邀约。
- **许可**：GPL-2.0（见 [LICENSE](./LICENSE)）

## 源码

| GitHub | Gitee |
|--------|-------|
| [github.com/osgm/aima](https://github.com/osgm/aima) | [gitee.com/osgm/aima](https://gitee.com/osgm/aima) |

维护者推送与认证见 [docs/OPEN-SOURCE.md](./docs/OPEN-SOURCE.md)（与 [ada](https://github.com/osgm/ada) 相同 **osgm** 账号体系）。

## 文档

- [完整方案](./docs/DESIGN.md)
- [流程图](./docs/FLOWS.md)
- [借鉴清单](./docs/LESSONS.md)
- [可选 Hub](./docs/HUB-SERVER.md)
- [开源与双仓发布](./docs/OPEN-SOURCE.md)

## 本地开发（M0）

```bash
npm install
npm run build
```

在 Cursor 中复制 [`.cursor/mcp.json.example`](./.cursor/mcp.json.example) 为 `.cursor/mcp.json`（或合并进用户 MCP 配置），启用 **aima-at**。

### Agent 典型流程

**单机（M0）**

1. `at_mission_start` → `at_mission_apply_plan` → `at_mission_dispatch`  
2. `at_work_order_next` → 实现 → `at_work_order_complete` → `at_mission_integrate_done`  

**局域网小队（M1）**

1. 各端 `at_join_network` → Lead `at_team_create`，队友 `at_team_join`（inviteCode）  
2. Lead 按上单机流程规划；对远程工单 `at_work_order_offer`  
3. 队友 `at_work_order_inbox` → `at_work_order_accept` → 执行 → `at_work_order_complete`（自动回传 Lead）  

数据目录：项目下 `.aima/aima.db`（已 gitignore）。

## 路线图

见 [DESIGN.md §十二](./docs/DESIGN.md#十二分阶段实施路线) — 下一步 **M1** libp2p 局域网组队。