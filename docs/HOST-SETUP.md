# MCP 宿主安装指南

> 艾玛只要求：**stdio MCP + 能调用 tools**。下列为常见宿主配置要点；细节见 [USER-GUIDE.md](./USER-GUIDE.md)。

**包**：[`@aitama/mcp`](https://www.npmjs.com/package/@aitama/mcp)  
**MCP 服务名（建议）**：`aima-at`

---

## 通用前提

| 项 | 要求 |
|----|------|
| Node.js | ≥ 20 |
| 启动方式 | `npx -y @aitama/mcp@latest` 或 `node …/bin/run.mjs` |
| 数据目录 | 配置 **`cwd`** 到业务仓库根，或接受 MCP 启动目录下的 `.aima/` |
| 验证 | Agent 调用 `at_status` 应返回 JSON |

环境变量大全：[USER-GUIDE §4](./USER-GUIDE.md#4-数据目录与配置)、[MCP-TOOLS.md](./MCP-TOOLS.md)。

---

## Cursor

1. 在项目或用户目录创建 **`.cursor/mcp.json`**（若已有则合并 `mcpServers`）。
2. 复制示例：
   - Windows：[`config/mcp.npm.windows.example.json`](../config/mcp.npm.windows.example.json)
   - macOS / Linux：[`config/mcp.npm.example.json`](../config/mcp.npm.example.json)
3. 建议增加：

```json
"cwd": "D:/path/to/your/project"
```

4. **Cursor Settings → MCP** 中启用 `aima-at`，重启 Agent 或新开对话。
5. 可选：`npm run setup:agent-rules` 或 `at_member_bootstrap({ installCursorRules: true })`。
6. 支持 **MCP Apps** 时可调用 `at_config_open` 图形配置。

本仓库开发： [`.cursor/mcp.json.example`](../.cursor/mcp.json.example) 使用本地 `packages/at-mcp/bin/run.mjs`。

---

## Claude Desktop

1. 打开官方文档中的 **MCP server 配置**（通常为 `claude_desktop_config.json`）。
2. 在 `mcpServers` 中加入与 Cursor 相同的 `aima-at` 块（macOS/Linux 用 `npx` 示例即可）。
3. **完全退出** Claude Desktop 后重新打开，确认工具列表含 `at_status`。
4. Agent 规则：Claude 无 `.mdc` 等价物时，把 [aima-member.mdc](../config/agent-rules/aima-member.mdc) 内容拷入 **Project Instructions** 或自定义指令。

---

## Cline / Continue / 其他 stdio 宿主

1. 在插件的 MCP 配置 UI 或 JSON 中添加：
   - **Command**：`npx`（Windows 若失败用 `cmd`，参数 `/c`、`npx`、`-y`、`@aitama/mcp@latest`）
   - **Args**：见上
   - **Env**：按需 `AIMA_HUB_URL` 等
2. 将 **工作目录** 设为业务仓库根（字段名因插件而异）。
3. 在对话中明确要求使用 **aima-at** 工具（部分宿主需 @ 工具或启用 auto-approve）。

---

## 全局安装（可选）

```bash
npm i -g @aitama/mcp@latest
```

配置示例：

```json
{
  "command": "node",
  "args": ["C:/Users/you/AppData/Roaming/npm/node_modules/@aitama/mcp/bin/run.mjs"]
```

路径因 OS/npm 前缀而异；Windows 上部分宿主对 `npx` 更稳。

---

## 无人值守 Worker（非 MCP 宿主）

与 MCP **并行**，共享 `.aima/`：

```bash
npx -y --package=@aitama/mcp@latest at-worker
```

见 [AT-WORKER.md](./AT-WORKER.md)。

---

## 故障速查

| 现象 | 处理 |
|------|------|
| 工具列表无 `at_*` | 检查 MCP 是否启用、Node 版本、spawn 日志 |
| Windows `ENOENT` | 改用 `cmd /c npx` |
| `better-sqlite3` 安装失败 | 安装构建工具或使用预编译 Node 版本 |
| 数据写到错误目录 | 设置 `cwd` / `AIMA_DATA_DIR` |

---

## 下一步

- [用户使用手册](./USER-GUIDE.md)
- [产品路线图](./PRODUCT-ROADMAP.md)