/** 统一 MCP / 服务错误码（Host 可解析 message 或 code） */
export type AimaErrorCode =
  | "mission_not_found"
  | "work_order_not_found"
  | "invalid_transition"
  | "network_not_started"
  | "handshake_lease_missing"
  | "handshake_lease_mismatch"
  | "lead_only"
  | "acceptance_failed"
  | "plan_invalid"
  | "dispatch_forbidden"
  | "cancel_forbidden"
  | "assignee_only"
  | "work_order_immutable"
  | "mission_state_invalid";

export class AimaError extends Error {
  readonly code: AimaErrorCode;

  constructor(code: AimaErrorCode, message: string) {
    super(message);
    this.name = "AimaError";
    this.code = code;
  }
}

export function isAimaError(err: unknown): err is AimaError {
  return err instanceof AimaError;
}