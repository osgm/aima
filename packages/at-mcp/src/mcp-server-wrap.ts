import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { runTool } from "./mcp-tool-errors.js";

/** 为全部 MCP tool 处理器套一层 `runTool` / `[code]` 错误格式。 */
export function installMcpToolErrorHandling(server: McpServer): void {
  const register = server.tool.bind(server);
  server.tool = ((...args: unknown[]) => {
    let handlerIndex = -1;
    for (let i = args.length - 1; i >= 0; i--) {
      if (typeof args[i] === "function") {
        handlerIndex = i;
        break;
      }
    }
    if (handlerIndex < 0) {
      return register(...(args as Parameters<typeof register>));
    }
    const handler = args[handlerIndex] as (
      ...handlerArgs: unknown[]
    ) => Promise<unknown>;
    const wrapped = (...handlerArgs: unknown[]) =>
      runTool(() => handler(...handlerArgs));
    const next = [...args];
    next[handlerIndex] = wrapped;
    return register(...(next as Parameters<typeof register>));
  }) as typeof server.tool;
}