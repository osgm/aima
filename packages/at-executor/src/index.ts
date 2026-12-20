/** M1+: 按 MCP Host 的执行入口适配（CLI / 官方 SDK 等）— M0 由 Host Agent 直接改仓库 */
export { runWorkerExecCommand, type WorkerExecEnv } from "./run-exec.js";
export const EXECUTOR_PHASE = "M1-host-agent" as const;