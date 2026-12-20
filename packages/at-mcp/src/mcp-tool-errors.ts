import { AimaError, isAimaError } from "@aitama/core";

const MESSAGE_CODE: [RegExp, AimaError["code"]][] = [
  [/Network not started/i, "network_not_started"],
  [/Only Lead can/i, "lead_only"],
  [/Only assignee can/i, "assignee_only"],
  [/Only Lead or assignee can cancel/i, "cancel_forbidden"],
  [/Mission not found/i, "mission_not_found"],
  [/Work order not found/i, "work_order_not_found"],
  [/Invalid transition/i, "invalid_transition"],
  [/Incremental plan|dependency cycle|Unknown dependency/i, "plan_invalid"],
  [/dispatch_forbidden|dispatch forbidden/i, "dispatch_forbidden"],
  [/Cannot complete from status/i, "invalid_transition"],
  [/work order is not running/i, "invalid_transition"],
  [/work order is immutable/i, "work_order_immutable"],
  [/mission state|Cannot cancel mission/i, "mission_state_invalid"],
  [/handshake lease/i, "handshake_lease_missing"],
  [/lease mismatch/i, "handshake_lease_mismatch"],
  [/acceptance failed/i, "acceptance_failed"],
];

/** 将服务层错误格式化为 MCP 工具可见的 `[code] message`。 */
export function rethrowForMcp(err: unknown): never {
  if (isAimaError(err)) {
    throw new Error(`[${err.code}] ${err.message}`);
  }
  const msg = err instanceof Error ? err.message : String(err);
  for (const [re, code] of MESSAGE_CODE) {
    if (re.test(msg)) {
      throw new Error(`[${code}] ${msg}`);
    }
  }
  throw err instanceof Error ? err : new Error(msg);
}

export function runTool<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((e) => {
    rethrowForMcp(e);
  });
}