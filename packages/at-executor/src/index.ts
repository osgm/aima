/** M1+: 本机 Cursor/CLI 执行适配 — M0 由 Host Agent 直接改仓库 */
/** 工单由 Host Agent 执行；M2+ 可接 Cursor SDK */
export const EXECUTOR_PHASE = "M1-host-agent" as const;