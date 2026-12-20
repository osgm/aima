#!/usr/bin/env node
/** 示例 AIMA_WORKER_EXEC：仅回显工单 id，用于验证 Worker 环 */
const wo = process.env.AIMA_WORK_ORDER_ID ?? "?";
const mid = process.env.AIMA_MISSION_ID ?? "?";
console.log(`stub executed mission=${mid} workOrder=${wo}`);
process.exit(0);