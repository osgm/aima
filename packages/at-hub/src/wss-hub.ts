import type { WebSocket } from "ws";

export type HubWssEvent =
  | {
      type: "mission.updated";
      teamId: string;
      missionId: string;
      planVersion: number;
      etag: string;
    }
  | { type: "peer.joined"; teamId: string; peerId: string };

export class HubWssHub {
  private readonly rooms = new Map<string, Set<WebSocket>>();

  attach(teamId: string, ws: WebSocket): void {
    const id = teamId.trim();
    let set = this.rooms.get(id);
    if (!set) {
      set = new Set();
      this.rooms.set(id, set);
    }
    set.add(ws);
    ws.on("close", () => {
      set!.delete(ws);
      if (set!.size === 0) this.rooms.delete(id);
    });
  }

  broadcast(teamId: string, event: HubWssEvent): void {
    const set = this.rooms.get(teamId.trim());
    if (!set?.size) return;
    const payload = JSON.stringify(event);
    for (const ws of set) {
      if (ws.readyState === ws.OPEN) {
        ws.send(payload);
      }
    }
  }

  wssUrl(base: string, teamId: string): string {
    const b = base.replace(/\/$/, "").replace(/^http/, "ws");
    return `${b}/v1/teams/${encodeURIComponent(teamId)}/signal`;
  }
}