# 本机启动 Hub + Relay（开发联调）。在仓库根目录执行：.\scripts\dev-stack.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

npm run build --workspace=@aitama/hub
npm run build --workspace=@aitama/relay

$dataDir = Join-Path $root ".aima-hub-data"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

$env:AIMA_HUB_DATA_DIR = $dataDir
$env:AIMA_HUB_PORT = if ($env:AIMA_HUB_PORT) { $env:AIMA_HUB_PORT } else { "8787" }

Write-Host "Starting aima-hub on port $env:AIMA_HUB_PORT ..."
Start-Process -NoNewWindow -FilePath "node" -ArgumentList @(
  (Join-Path $root "packages/at-hub/dist/index.js")
) -WorkingDirectory $root

Start-Sleep -Seconds 1
$env:AIMA_HUB_URL = "http://127.0.0.1:$env:AIMA_HUB_PORT"
Write-Host "Starting aima-relay (registers to $env:AIMA_HUB_URL) ..."
Start-Process -NoNewWindow -FilePath "node" -ArgumentList @(
  (Join-Path $root "packages/at-relay/dist/index.js")
) -WorkingDirectory $root

Write-Host @"
Hub:   $env:AIMA_HUB_URL
MCP env:
  AIMA_HUB_URL=$env:AIMA_HUB_URL
  AIMA_AUTO_JOIN_NETWORK=true
Optional shared token (hub + clients):
  AIMA_HUB_TOKEN=your-secret
"@