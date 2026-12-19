import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { HubStore } from "./store.js";
import type {
  PutMissionBody,
  PutPresenceBody,
  PutPresenceResponse,
  RegisterRelayBody,
} from "./types.js";

function readJson<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? (JSON.parse(raw) as T) : ({} as T));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function clientIp(req: IncomingMessage): string | null {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0]?.trim() ?? null;
  }
  return req.socket.remoteAddress ?? null;
}

function isAuthorized(req: IncomingMessage, expectedToken: string | null): boolean {
  if (!expectedToken) return true;
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return false;
  return auth.slice(7).trim() === expectedToken;
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(body);
}

export function createHubServer(
  store: HubStore,
  options?: { authToken?: string | null },
): http.Server {
  const authToken = options?.authToken?.trim() || null;

  return http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      sendJson(res, 204, {});
      return;
    }

    const url = new URL(req.url ?? "/", "http://localhost");

    const needsAuth =
      url.pathname.startsWith("/v1/") && url.pathname !== "/v1/health";
    if (needsAuth && !isAuthorized(req, authToken)) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }

    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { ok: true, service: "aima-hub" });
      return;
    }

    if (req.method === "PUT" && url.pathname === "/v1/presence") {
      try {
        const body = await readJson<PutPresenceBody>(req);
        if (!body.peerId?.trim()) {
          sendJson(res, 400, { error: "peerId required" });
          return;
        }
        const ip = clientIp(req);
        store.upsertPresence(body, ip);
        const teamFilter = url.searchParams.get("teamId") ?? undefined;
        const response: PutPresenceResponse = {
          self: { observedIp: ip },
          peers: store.listPeers(body.peerId, teamFilter),
          relays: store.listRelays(),
        };
        sendJson(res, 200, response);
      } catch {
        sendJson(res, 400, { error: "invalid json" });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/v1/peers") {
      const exclude = url.searchParams.get("exclude") ?? undefined;
      const teamId = url.searchParams.get("teamId") ?? undefined;
      sendJson(res, 200, {
        peers: store.listPeers(exclude, teamId),
        relays: store.listRelays(),
      });
      return;
    }

    const missionMatch = url.pathname.match(/^\/v1\/missions\/([^/]+)$/);
    if (missionMatch) {
      const missionId = decodeURIComponent(missionMatch[1]!);
      if (req.method === "GET") {
        const snap = store.getMission(missionId);
        if (!snap) {
          sendJson(res, 404, { error: "mission_not_found" });
          return;
        }
        sendJson(res, 200, snap);
        return;
      }
      if (req.method === "PUT") {
        try {
          const body = await readJson<PutMissionBody>(req);
          if (!body.missionId?.trim() || body.missionId !== missionId) {
            sendJson(res, 400, { error: "missionId mismatch" });
            return;
          }
          store.upsertMission({
            ...body,
            missionId,
            updatedAt: body.updatedAt ?? new Date().toISOString(),
          });
          sendJson(res, 200, { saved: true });
        } catch {
          sendJson(res, 400, { error: "invalid json" });
        }
        return;
      }
    }

    if (req.method === "GET" && url.pathname === "/v1/missions") {
      sendJson(res, 200, { missions: store.listMissions() });
      return;
    }

    if (req.method === "POST" && url.pathname === "/v1/relays/register") {
      try {
        const body = await readJson<RegisterRelayBody>(req);
        if (!body.peerId?.trim() || !body.multiaddr?.trim()) {
          sendJson(res, 400, { error: "peerId and multiaddr required" });
          return;
        }
        store.registerRelay(body.peerId.trim(), body.multiaddr.trim());
        sendJson(res, 200, { registered: true, relays: store.listRelays() });
      } catch {
        sendJson(res, 400, { error: "invalid json" });
      }
      return;
    }

    sendJson(res, 404, { error: "not found" });
  });
}