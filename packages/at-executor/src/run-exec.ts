import { spawn } from "node:child_process";

export interface WorkerExecEnv {
  missionId: string;
  workOrderId: string;
  title: string;
  kind: string;
  cwd?: string;
}

/**
 * 供 at-worker / 脚本复用：执行 AIMA_WORKER_EXEC 模板命令。
 */
export function runWorkerExecCommand(
  command: string,
  env: WorkerExecEnv,
): Promise<{ summary: string; succeeded: boolean }> {
  const childEnv = {
    ...process.env,
    AIMA_MISSION_ID: env.missionId,
    AIMA_WORK_ORDER_ID: env.workOrderId,
    AIMA_WORK_ORDER_TITLE: env.title,
    AIMA_WORK_ORDER_KIND: env.kind,
  };
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      shell: true,
      env: childEnv,
      cwd: env.cwd ?? process.cwd(),
    });
    let out = "";
    child.stdout?.on("data", (c: Buffer) => {
      out += c.toString();
    });
    child.stderr?.on("data", (c: Buffer) => {
      out += c.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({
        summary: out.trim().slice(0, 8000) || `exit ${code ?? "?"}`,
        succeeded: code === 0,
      });
    });
  });
}