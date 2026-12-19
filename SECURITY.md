# 安全策略

## 支持的版本

| 版本 | 支持 |
|------|------|
| `dev` 分支最新提交 | ✅ 安全修复优先 |
| 已打 tag 的发布版 | ✅ 视情况 backport |
| 其它 fork / 旧提交 | ❌ 无保证 |

## 报告漏洞

**请勿**在公开 GitHub Issue 中描述可被利用的漏洞细节（尤其是远程未授权执行、密钥泄露链路）。

请通过以下方式私下报告：

1. GitHub **[Security Advisories](https://github.com/osgm/aima/security/advisories/new)**（推荐），或  
2. 在仓库 Issues 中选择「Security」类模板仅作联系入口（不写 PoC），或  
3. 维护者在 [README](./README.md) / 组织主页公布的联系方式。

请尽量包含：影响版本、组件（`at-mcp` / `at-network` / libp2p）、复现步骤、影响评估、建议修复思路。

我们力争在 **7 个工作日内** 确认收到；修复节奏取决于严重性与复杂度。

## 威胁模型（简要）

- AT 节点默认在**开发者本机**运行，可触发 **shell** 类工单（受 Member Policy 约束）。
- **API Key 不应**经 P2P 传输；若你发现 MCP 或网络层有密钥出站，请视为 **高危** 报告。
- `trustLan` 与 `trustedPeerIds` 影响谁可派 shell 类任务；配置错误属于用户风险，**协议级绕过**属于漏洞。

## 安全相关开发约定

- 新网络消息类型：文档化于 `packages/at-network/src/messages.ts` 与设计文档，避免隐式执行。
- 解析 JSON 线协议：考虑消息大小上限（待实现，见 GAP）。
- 依赖更新：关注 `better-sqlite3`、`libp2p`、`@modelcontextprotocol/sdk` 的安全公告。