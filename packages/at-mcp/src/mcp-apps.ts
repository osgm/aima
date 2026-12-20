import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { AnyZodObject } from "zod";

export const CONFIG_UI_RESOURCE_URI = "ui://aima-at/config.html";
export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

const EMPTY_OBJECT_JSON_SCHEMA = { type: "object" as const };

type RegisteredToolInternal = {
  description?: string;
  inputSchema?: AnyZodObject;
  outputSchema?: AnyZodObject;
  annotations?: Record<string, unknown>;
  enabled: boolean;
};

export type ToolUiMeta = {
  ui: {
    resourceUri?: string;
    visibility?: Array<"model" | "app">;
  };
};

export function readConfigAppHtml(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const htmlPath = path.join(here, "..", "ui", "config-app.html");
  return fs.readFileSync(htmlPath, "utf8");
}

export function registerConfigAppResource(server: McpServer): void {
  server.resource(
    "aima-config-app",
    CONFIG_UI_RESOURCE_URI,
    {
      description: "AT 可视化配置页（MCP Apps）",
      mimeType: MCP_APP_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: true,
        },
      },
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: MCP_APP_MIME_TYPE,
          text: readConfigAppHtml(),
        },
      ],
    }),
  );
}

/**
 * SDK 1.12.0 的 tools/list 不会带出 `_meta`。
 * MCP Apps 宿主依赖 `_meta.ui.resourceUri` 才会渲染配置页。
 */
export function attachToolUiMeta(
  server: McpServer,
  metaByTool: Record<string, ToolUiMeta>,
): void {
  const registered = (
    server as unknown as { _registeredTools: Record<string, RegisteredToolInternal> }
  )._registeredTools;

  server.server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: Object.entries(registered)
      .filter(([, tool]) => tool.enabled)
      .map(([name, tool]) => {
        const toolDefinition: Record<string, unknown> = {
          name,
          description: tool.description,
          inputSchema: tool.inputSchema
            ? zodToJsonSchema(tool.inputSchema, { strictUnions: true })
            : EMPTY_OBJECT_JSON_SCHEMA,
          annotations: tool.annotations,
        };
        if (tool.outputSchema) {
          toolDefinition.outputSchema = zodToJsonSchema(tool.outputSchema, {
            strictUnions: true,
          });
        }
        const meta = metaByTool[name];
        if (meta) toolDefinition._meta = meta;
        return toolDefinition;
      }),
  }));
}
