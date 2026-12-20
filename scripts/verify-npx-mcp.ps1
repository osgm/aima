# Verifies npx can run @aitama/mcp (typical User MCP config on Windows).
$ErrorActionPreference = "Stop"
$pkg = if ($args[0]) { $args[0] } else { "@aitama/mcp@latest" }
Write-Host "Testing npx -y $pkg via MCP stdio verify..."
$verify = Join-Path $PSScriptRoot "verify-mcp-stdio.mjs"

# Resolve npx-installed bin by running node on package main after npm pack install in temp.
$tmp = Join-Path $env:TEMP "aima-mcp-npx-verify"
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $tmp | Out-Null
Push-Location $tmp
try {
  npm install $pkg --omit=dev --no-audit --no-fund
  $entry = Join-Path $tmp "node_modules\@aitama\mcp\dist\index.js"
  if (-not (Test-Path $entry)) {
    throw "Missing $entry after npm install $pkg"
  }
  Pop-Location
  node $verify $entry
} catch {
  Pop-Location
  throw
}