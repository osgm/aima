# 成员 / Lead Agent 规则模板

让人「天天开 aima」靠的是 **Host 里 Agent 的稳定习惯**，不是靠多造 MCP 工具。把下面模板拷进所用 MCP Host 的规则目录即可。

| 角色 | 模板文件 | 建议位置（Cursor 示例） |
|------|----------|-------------------------|
| **成员** | [`config/agent-rules/aima-member.mdc`](../config/agent-rules/aima-member.mdc) | 项目 `.cursor/rules/aima-member.mdc` |
| **Lead** | [`config/agent-rules/aima-lead.mdc`](../config/agent-rules/aima-lead.mdc) | 项目 `.cursor/rules/aima-lead.mdc` |

## 一分钟启用（Cursor）

```bash
npm run setup:agent-rules
# 或：node scripts/install-agent-rules.mjs D:\your\project
```

或在 Agent 里调用 MCP：**`at_member_bootstrap({ mode: "member", installCursorRules: true })`**（可选 `projectDir` 指向业务仓库根）。

成员机首条消息：**「按 aima-member 规则，检查 inbox 并执行工单。」**

## 与 at-worker 分工

| 方式 | 适用 |
|------|------|
| **Host Agent + 成员规则** | 人在 IDE、希望 Agent 按对话执行 |
| **`at-worker` + auto policy** | 关 IDE 仍接单；复杂步骤用 `AIMA_WORKER_EXEC` |

两者可并存：Worker 负责 `accept`/`next`，Host Agent 负责 `AIMA_WORKER_EXEC` 调用的实现。

## Lead 侧

牵头人复制 `aima-lead.mdc`，并告知队员安装 **成员** 模板 — 否则会出现「派发成功但无人 next」。