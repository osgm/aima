# Hub + Relay 一键部署

> 详细协议见 [HUB-SERVER.md](./HUB-SERVER.md)。Hub **可选**；不配则纯局域网 P2P。

## 选方式

| 场景 | 命令 |
|------|------|
| **Windows 本机开发** | 仓库根：`npm run dev:stack` 或 `.\scripts\dev-stack.ps1` |
| **Linux / macOS 本机** | `./scripts/hub-stack.sh` |
| **Docker（单机对外）** | 见下文 §Docker |

客户端 MCP `env`（Lead 与成员一致）：

```json
{
  "AIMA_HUB_URL": "http://你的主机:8787",
  "AIMA_AUTO_JOIN_NETWORK": "true",
  "AIMA_PUBLIC_HOST": "客户端公网或局域网 IP（跨 NAT 时必填）"
}
```

可选共享密钥：Hub 与所有客户端设相同 `AIMA_HUB_TOKEN`。

---

## Windows 本机（最快）

```powershell
cd aima
npm install
npm run dev:stack
```

脚本会 build Hub/Relay、启动 `http://127.0.0.1:8787`，并打印 MCP 环境变量示例。

验证：`curl http://127.0.0.1:8787/health` 或在 Agent 里 `at_hub_ping`。

---

## Linux / macOS

```bash
chmod +x scripts/hub-stack.sh
./scripts/hub-stack.sh
```

日志在 `.aima-hub-data/hub.log`、`.aima-hub-data/relay.log`。停止：`scripts/hub-stack.sh stop`。

---

## Docker

**前置**：在仓库根已执行：

```bash
npm ci
npm run build --workspace=@aitama/hub
npm run build --workspace=@aitama/relay
```

**启动**：

```bash
docker compose -f deploy/docker-compose.hub.yml up -d
```

- Hub：`http://localhost:8787/health`
- Relay：TCP `4001`（与 Hub 同 compose 网络内自动 `AIMA_HUB_URL=http://aima-hub:8787`）

**公网**：在 `deploy/docker-compose.hub.yml` 中为 relay 设置 `AIMA_RELAY_ADVERTISE_HOST`，各 MCP 节点设置 `AIMA_PUBLIC_HOST`；防火墙放行 **8787**（HTTP）与 **4001**（libp2p）。

**数据持久化**：Hub SQLite/状态在 Docker volume `hub-data`。

---

## 客户端 checklist

1. `at_join_network`（或 `AIMA_AUTO_JOIN_NETWORK=true` 启动 MCP）
2. `at_hub_ping`
3. `at_list_peers` — 互联网队友需 `enableInternet` / 派发参数与 Relay 就绪
4. Lead：`at_mission_hub_publish` 或 `AIMA_HUB_AUTO_PUBLISH=true`

---

## 故障

| 现象 | 处理 |
|------|------|
| MCP 起不来 Hub | 先 `curl /health`；Token 不一致会 401 |
| 能看到 Hub 无 peer | 两端都要 join；检查 `AIMA_PUBLIC_HOST` |
| Relay 未登记 | 看 relay 日志；Hub 须 healthy 后再起 relay |