# aima — AI码 艾玛（AT）

**协同开发 MCP**：把各开发者机器上的 AI Agent 编组成 **AI 团队**，合力完成一件开发事项（Mission）。

- **MCP 名称**：AI码 艾玛  
- **简称**：AT（Aima Team）  
- **当前阶段**：**M0** — 单机 Mission / 工单板 / SQLite，无 P2P。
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

1. `at_mission_start` — 创建 Mission  
2. 由 Host LLM 生成 `workOrders` JSON → `at_mission_apply_plan` 或 `at_mission_plan_and_dispatch`  
3. `at_work_order_next` → 在仓库内实现 → `at_work_order_complete`  
4. 全部成功后 `at_mission_get` 为 `integrating` → `at_mission_integrate_done`  

数据目录：项目下 `.aima/aima.db`（已 gitignore）。

## 路线图

见 [DESIGN.md §十二](./docs/DESIGN.md#十二分阶段实施路线) — 下一步 **M1** libp2p 局域网组队。