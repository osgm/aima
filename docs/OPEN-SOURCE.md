# 开源与双仓发布

与 [ada](https://github.com/osgm/ada) 同一组织与认证方式维护 **GitHub + Gitee** 镜像。

## 源码地址

| GitHub | Gitee（国内镜像） |
|--------|-------------------|
| https://github.com/osgm/aima | https://gitee.com/osgm/aima |

## 许可

本项目采用 **GNU General Public License v2.0**（[LICENSE](../LICENSE)）。分发或修改衍生作品须遵守 GPL-2.0。

## 认证（维护者）

与 ada 仓库一致，推荐：

| 平台 | 方式 | 说明 |
|------|------|------|
| **GitHub** | `gh auth login` 或 SSH `git@github.com` | 当前账号 **osgm**（`gh auth status` 查看） |
| **Gitee** | SSH `git@gitee.com` 或 HTTPS + 私人令牌 | Gitee → 设置 → SSH 公钥：**添加本机公钥**（`~/.ssh/id_ed25519.pub`）；首次还需 `ssh-keyscan gitee.com >> ~/.ssh/known_hosts` |
| **GitHub Actions** | `gh auth refresh -h github.com -s repo,workflow` | 若 push 拒绝更新 `.github/workflows/*`，需补 **workflow** scope 后重推 |

远程命名约定：

```text
origin  → git@github.com:osgm/aima.git
gitee   → git@gitee.com:osgm/aima.git
```

首次在 Gitee 建站：登录后 **新建仓库** `osgm/aima`，**不要**初始化 README（避免 push 冲突），再执行下方推送脚本。

## 推送（开发分支 dev）

```powershell
cd d:\dongguiming\Desktop\aima
npm run typecheck
git add -A
git commit -m "..."
npm run release:push
```

`npm run release:push` 等价于：

```powershell
git push -u origin dev
git push -u gitee dev
```

发版打 tag（可选，同步两仓）：

```powershell
git tag v0.0.1
git push origin v0.0.1
git push gitee v0.0.1
```

## 协作与质量

- 贡献流程：[CONTRIBUTING.md](../CONTRIBUTING.md)
- 开源清单：[OSS-STANDARD.md](./OSS-STANDARD.md)
- 实现缺口：[GAP-ANALYSIS.md](./GAP-ANALYSIS.md)

## CI

GitHub Actions：`.github/workflows/ci.yml` — `npm ci` → `npm run build` → `typecheck` → `test`。

Gitee 可在仓库 **流水线** 中配置相同命令（可选）。

## npm 发布（参照 [ada](https://github.com/osgm/ada)）

发布包（顺序固定）：`@aitama/core` → `@aitama/network` → `@aitama/mcp`（`0.0.1` 起，三包 **version 必须相同**）。

### 一次性：配置 GitHub Secret

与 **ada 仓库相同**：在 GitHub **osgm/aima** → Settings → Secrets and variables → Actions → 新建 **`NPM_TOKEN`**，值填与 **osgm/ada** 已配置的 `NPM_TOKEN` **同一条** automation/granular token（需具备 `@aitama` scope 的 publish 权限；**勿**把 token 写入仓库文件）。

### 本地预检（不发布）

```powershell
npm run aima:preflight
npm run aima:pack:dry-run
```

### 自动发布（推荐）

1.  bump 三包 `package.json` 的 `version`（保持一致）  
2. 提交并打 tag：`git tag v0.0.2` → `git push origin v0.0.2`  
3. Actions **Publish @aitama packages** 会跑 `aima:preflight`、dry-run pack，然后用 `NPM_TOKEN` 执行 `npm publish --provenance`

### 手动触发

Actions → **Publish @aitama packages** → Run workflow：`dry_run=false` 才会真发；默认 `dry_run=true` 仅预检。

### 本地手动发布（维护者）

```powershell
npm login   # 或使用 NODE_AUTH_TOKEN 环境变量
npm run aima:preflight
cd packages/at-core && npm publish --access public
cd ../at-network && npm publish --access public
cd ../at-mcp && npm publish --access public
```

Hub/Relay（`@aitama/hub`、`@aitama/relay`）当前 **未** 纳入 npm 发布；仍从源码 `npm run dev:hub` / `dev:relay` 部署。