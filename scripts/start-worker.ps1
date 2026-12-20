# 成员 Worker（与 MCP 共用 .aima）。在业务项目根目录执行，或设置 AIMA_DATA_DIR / AIMA_PROJECT_ROOT。
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not $env:AIMA_DATA_DIR) {
  $env:AIMA_DATA_DIR = Join-Path (Get-Location) ".aima"
}
if (-not $env:AIMA_PROJECT_ROOT) {
  $env:AIMA_PROJECT_ROOT = (Get-Location).Path
}
if (-not $env:AIMA_WORKER_REQUIRE_EXEC) {
  $env:AIMA_WORKER_REQUIRE_EXEC = "true"
}
if (-not $env:AIMA_WORKER_JOIN_NETWORK) {
  $env:AIMA_WORKER_JOIN_NETWORK = "1"
}
node (Join-Path $root "packages\at-mcp\bin\worker.mjs")