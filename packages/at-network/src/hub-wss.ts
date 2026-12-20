import type { HubWssEvent } from "./hub-types-wss.js";

export type HubWssHandler = (event: HubWssEvent) => void;

/** 订阅 Hub Team 信令通道（mission.updated 等）。 */
export function connectHubTeamSignal(
  wssUrl: string,
  handlers: { onEvent?: HubWssHandler; onError?: (err: unknown) => void },
): WebSocket {
  const token = process.env.AIMA_HUB_TOKEN?.trim();
  const url =
    token && !wssUrl.includes("token=")
      ? `${wssUrl}${wssUrl.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`
      : wssUrl;
  const ws = new WebSocket(url);
  ws.addEventListener("message", (ev) => {
    try {
      const data = JSON.parse(String(ev.data)) as HubWssEvent;
      handlers.onEvent?.(data);
    } catch {
      /* ignore */
    }
  });
  ws.addEventListener("error", (ev) => handlers.onError?.(ev));
  return ws;
}