import type { AimaContext } from "@aitama/core";
import {
  connectHubTeamSignal,
  getHubMission,
  type HubWssEvent,
} from "@aitama/network";
import { hubSnapshotToSync } from "./hub-mission-sync.js";

type WatchEntry = {
  teamId: string;
  hubUrl: string;
  wssUrl: string;
  ws: WebSocket;
  lastEvents: HubWssEvent[];
};

const watches = new Map<string, WatchEntry>();

export function hubWssWatchStatus(): {
  active: { teamId: string; hubUrl: string; wssUrl: string }[];
  lastEvents: Record<string, HubWssEvent[]>;
} {
  return {
    active: [...watches.values()].map((w) => ({
      teamId: w.teamId,
      hubUrl: w.hubUrl,
      wssUrl: w.wssUrl,
    })),
    lastEvents: Object.fromEntries(
      [...watches.entries()].map(([k, v]) => [k, v.lastEvents.slice(-20)]),
    ),
  };
}

export function stopHubWssWatch(teamId?: string): { stopped: string[] } {
  const stopped: string[] = [];
  const keys = teamId ? [teamId.trim()] : [...watches.keys()];
  for (const id of keys) {
    const w = watches.get(id);
    if (!w) continue;
    w.ws.close();
    watches.delete(id);
    stopped.push(id);
  }
  return { stopped };
}

export function startHubWssWatch(options: {
  ctx: AimaContext;
  hubUrl: string;
  teamId: string;
  wssUrl?: string;
  syncToLocal?: boolean;
}): { teamId: string; wssUrl: string; already?: boolean } {
  const teamId = options.teamId.trim();
  if (watches.has(teamId)) {
    return {
      teamId,
      wssUrl: watches.get(teamId)!.wssUrl,
      already: true,
    };
  }
  const hubBase = options.hubUrl.replace(/\/$/, "");
  const wssUrl =
    options.wssUrl?.trim() ||
    `${hubBase.replace(/^http/, "ws")}/v1/teams/${encodeURIComponent(teamId)}/signal`;

  const ws = connectHubTeamSignal(wssUrl, {
    onEvent: (ev) => {
      const entry = watches.get(teamId);
      if (!entry) return;
      entry.lastEvents.push(ev);
      if (entry.lastEvents.length > 50) entry.lastEvents.shift();
      void handleHubWssEvent(options.ctx, options.hubUrl, ev, options.syncToLocal ?? true);
    },
    onError: (err) => {
      console.error(`[aima-at] hub wss error team=${teamId}`, err);
    },
  });

  watches.set(teamId, {
    teamId,
    hubUrl: options.hubUrl,
    wssUrl,
    ws,
    lastEvents: [],
  });
  return { teamId, wssUrl };
}

async function handleHubWssEvent(
  ctx: AimaContext,
  hubUrl: string,
  ev: HubWssEvent,
  syncToLocal: boolean,
): Promise<void> {
  if (ev.type !== "mission.updated") return;
  if (!syncToLocal) return;
  try {
    const snapshot = await getHubMission(hubUrl, ev.missionId);
    if (!snapshot) return;
    const result = ctx.missions.syncFromHubSnapshot(hubSnapshotToSync(snapshot));
    console.error(
      `[aima-at] hub wss synced mission=${ev.missionId} wos=${result.workOrdersSynced}`,
    );
  } catch (err) {
    console.error("[aima-at] hub wss sync failed", err);
  }
}

export function tryStartHubWssFromEnv(ctx: AimaContext): void {
  const teamId = process.env.AIMA_HUB_WSS_TEAM_ID?.trim();
  const hubUrl = process.env.AIMA_HUB_URL?.trim();
  if (!teamId || !hubUrl) return;
  startHubWssWatch({
    ctx,
    hubUrl,
    teamId,
    syncToLocal: process.env.AIMA_HUB_WSS_SYNC !== "0",
  });
  console.error(`[aima-at] hub wss watch started team=${teamId}`);
}