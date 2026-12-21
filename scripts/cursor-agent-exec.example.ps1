# 示例：at-worker 每单工单调用一次。请替换为真实 Cursor Agent / 自研 CLI。
# 环境变量：AIMA_MISSION_ID, AIMA_WORK_ORDER_ID, AIMA_WORK_ORDER_TITLE, AIMA_WORK_ORDER_KIND

$ErrorActionPreference = "Stop"
$mission = $env:AIMA_MISSION_ID
$wo = $env:AIMA_WORK_ORDER_ID
$title = $env:AIMA_WORK_ORDER_TITLE
$kind = $env:AIMA_WORK_ORDER_KIND

Write-Host "[aima-exec] mission=$mission wo=$wo kind=$kind title=$title"

# TODO: 在此启动你的 Agent，例如：
#   cursor agent --prompt "按 aima-member 规则完成工单 $wo: $title"
# 完成后应调用 MCP at_work_order_complete；本示例仅占位成功退出。

exit 0