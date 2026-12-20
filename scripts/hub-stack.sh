#!/usr/bin/env bash
# Hub + Relay 本机后台启动（Linux/macOS）。用法：./scripts/hub-stack.sh | ./scripts/hub-stack.sh stop
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="${ROOT}/.aima-hub-data"
PORT="${AIMA_HUB_PORT:-8787}"
PID_HUB="${DATA}/hub.pid"
PID_RELAY="${DATA}/relay.pid"

stop() {
  for f in "$PID_RELAY" "$PID_HUB"; do
  if [[ -f "$f" ]]; then
      kill "$(cat "$f")" 2>/dev/null || true
      rm -f "$f"
    fi
  done
  echo "stopped hub/relay"
}

if [[ "${1:-}" == "stop" ]]; then
  stop
  exit 0
fi

mkdir -p "$DATA"
cd "$ROOT"
npm run build --workspace=@aitama/hub
npm run build --workspace=@aitama/relay

stop || true

export AIMA_HUB_DATA_DIR="$DATA"
export AIMA_HUB_PORT="$PORT"
nohup node packages/at-hub/dist/index.js >"$DATA/hub.log" 2>&1 &
echo $! >"$PID_HUB"
sleep 1

export AIMA_HUB_URL="http://127.0.0.1:${PORT}"
nohup node packages/at-relay/dist/index.js >"$DATA/relay.log" 2>&1 &
echo $! >"$PID_RELAY"

cat <<EOF
Hub:   ${AIMA_HUB_URL}  (log: ${DATA}/hub.log)
Relay: log ${DATA}/relay.log
MCP env:
  AIMA_HUB_URL=${AIMA_HUB_URL}
  AIMA_AUTO_JOIN_NETWORK=true
Stop: ./scripts/hub-stack.sh stop
EOF