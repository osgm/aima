import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { WebSocketServer } from "ws";
import { HubStore } from "./store.js";
import type {
  CreateTeamBody,
  JoinTeamBody,
  PatchMissionBody,
  PutMissionBody,
  PutPresenceBody,
  PutPresenceResponse,
  RegisterRelayBody,
  RegisterSeedBody,
} from "./types.js";
import { HubWssHub } from "./wss-hub.js";
import { readRawBody, verifyEd25519Request } from "./hub-auth.js";
import {
  parseGithubWebhook,
  verifyGithubSignature,
} from "./webhooks-github.js";
import {
  parseGitlabWebhook,
  verifyGitlabToken,
} from "./webhooks-gitlab.js";

export type HubServerOptions = {
  authToken?: string | null;
  /** 为 true 时写操作须带有效 Ed25519 签名 */
  requireEd25519?: boolean;
  wssHub?: HubWssHub;
  /** 写入 presence 响应的 wss 根，如 http://127.0.0.1:8787 */
  publicHttpBase?: string;
};

function clientIp(req: IncomingMessage): string | null {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0]?.trim() ?? null;
  }
  return req.socket.remoteAddress ?? null;
}

function isBearerAuthorized(
  req: IncomingMessage,
  expectedToken: string | null,
): boolean {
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
    "Access-Control-Allow-Methods": "GET, PUT, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-AT-Peer, X-AT-Timestamp, X-AT-Sig, If-Match",
  });
  res.end(body);
}

function sendBytes(
  res: ServerResponse,
  status: number,
  data: Buffer,
  contentType: string,
): void {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": data.length,
  });
  res.end(data);
}

export function createHubServer(
  store: HubStore,
  options?: HubServerOptions,
): http.Server {
  const authToken = options?.authToken?.trim() || null;
  const requireEd25519 = options?.requireEd25519 ?? false;
  const wssHub = options?.wssHub ?? new HubWssHub();
  const publicHttpBase =
    options?.publicHttpBase?.trim() || "http://127.0.0.1:8787";
  const wss = new WebSocketServer({ noServer: true });

  const server = http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      sendJson(res, 204, {});
      return;
    }

    const url = new URL(req.url ?? "/", "http://localhost");
    const pathname = url.pathname;

    const needsBearer =
      pathname.startsWith("/v1/") && pathname !== "/v1/health";
    if (needsBearer && !isBearerAuthorized(req, authToken)) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }

    if (req.method === "GET" && pathname === "/health") {
      sendJson(res, 200, { ok: true, service: "aima-hub", phase: "H2" });
      return;
    }

    if (req.method === "PUT" && pathname === "/v1/presence") {
      try {
        const raw = await readRawBody(req);
        const auth = verifyEd25519Request(
          store,
          req,
          "PUT",
          pathname,
          raw,
          { requireEd25519 },
        );
        if (!auth.ok) {
          sendJson(res, auth.status, { error: auth.error });
          return;
        }
        const body = (raw ? JSON.parse(raw) : {}) as PutPresenceBody;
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
        if (teamFilter && wssHub) {
          (response as PutPresenceResponse & { wssUrl?: string }).wssUrl =
            wssHub.wssUrl(publicHttpBase, teamFilter);
        }
        sendJson(res, 200, response);
      } catch {
        sendJson(res, 400, { error: "invalid json" });
      }
      return;
    }

    if (req.method === "GET" && pathname === "/v1/peers") {
      const exclude = url.searchParams.get("exclude") ?? undefined;
      const teamId = url.searchParams.get("teamId") ?? undefined;
      sendJson(res, 200, {
        peers: store.listPeers(exclude, teamId),
        relays: store.listRelays(),
      });
      return;
    }

    if (req.method === "POST" && pathname === "/v1/teams") {
      try {
        const raw = await readRawBody(req);
        const body = JSON.parse(raw || "{}") as CreateTeamBody;
        if (!body.leadPeerId?.trim()) {
          sendJson(res, 400, { error: "leadPeerId required" });
          return;
        }
        const team = store.createTeam(
          body.leadPeerId.trim(),
          body.name,
          body.publicKeyPem,
        );
        sendJson(res, 201, {
          ...team,
          wssUrl: wssHub.wssUrl(publicHttpBase, team.teamId),
        });
      } catch {
        sendJson(res, 400, { error: "invalid json" });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/v1/teams/join") {
      try {
        const raw = await readRawBody(req);
        const body = JSON.parse(raw || "{}") as JoinTeamBody;
        if (
          !body.inviteCode?.trim() ||
          !body.peerId?.trim() ||
          !body.publicKeyPem?.trim()
        ) {
          sendJson(res, 400, { error: "inviteCode, peerId, publicKeyPem" });
          return;
        }
        const team = store.joinTeam(
          body.inviteCode,
          body.peerId.trim(),
          body.publicKeyPem.trim(),
        );
        if (!team) {
          sendJson(res, 404, { error: "invalid_invite" });
          return;
        }
        wssHub.broadcast(team.teamId, {
          type: "peer.joined",
          teamId: team.teamId,
          peerId: body.peerId.trim(),
        });
        sendJson(res, 200, {
          ...team,
          wssUrl: wssHub.wssUrl(publicHttpBase, team.teamId),
        });
      } catch {
        sendJson(res, 400, { error: "invalid json" });
      }
      return;
    }

    const missionMatch = pathname.match(/^\/v1\/missions\/([^/]+)$/);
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
          const raw = await readRawBody(req);
          const body = JSON.parse(raw || "{}") as PutMissionBody;
          if (!body.missionId?.trim() || body.missionId !== missionId) {
            sendJson(res, 400, { error: "missionId mismatch" });
            return;
          }
          store.upsertMission({
            ...body,
            missionId,
            updatedAt: body.updatedAt ?? new Date().toISOString(),
          });
          const snap = store.getMission(missionId);
          if (snap?.teamId) {
            wssHub.broadcast(snap.teamId, {
              type: "mission.updated",
              teamId: snap.teamId,
              missionId,
              planVersion: snap.planVersion,
              etag: snap.etag ?? "",
            });
          }
          sendJson(res, 200, { saved: true, etag: snap?.etag });
        } catch {
          sendJson(res, 400, { error: "invalid json" });
        }
        return;
      }
      if (req.method === "PATCH") {
        try {
          const raw = await readRawBody(req);
          const ifMatch = req.headers["if-match"];
          const body = JSON.parse(raw || "{}") as PatchMissionBody;
          const result = store.patchMission(
            missionId,
            body,
            typeof ifMatch === "string" ? ifMatch : undefined,
          );
          if (!result.ok) {
            if (result.reason === "not_found") {
              sendJson(res, 404, { error: "mission_not_found" });
              return;
            }
            sendJson(res, 409, {
              error: "etag_conflict",
              etag: result.etag,
            });
            return;
          }
          const snap = result.snapshot;
          if (snap.teamId) {
            wssHub.broadcast(snap.teamId, {
              type: "mission.updated",
              teamId: snap.teamId,
              missionId,
              planVersion: snap.planVersion,
              etag: snap.etag ?? "",
            });
          }
          sendJson(res, 200, snap);
        } catch {
          sendJson(res, 400, { error: "invalid json" });
        }
        return;
      }
    }

    if (req.method === "GET" && pathname === "/v1/missions") {
      sendJson(res, 200, { missions: store.listMissions() });
      return;
    }

    if (req.method === "POST" && pathname === "/v1/seeds") {
      try {
        const raw = await readRawBody(req);
        const body = JSON.parse(raw || "{}") as RegisterSeedBody;
        if (!body.cid?.trim() || !body.peerId?.trim() || !body.size) {
          sendJson(res, 400, { error: "cid, peerId, size required" });
          return;
        }
        const rec = store.registerSeed(body);
        sendJson(res, 200, { seed: rec });
      } catch {
        sendJson(res, 400, { error: "invalid json" });
      }
      return;
    }

    const locateMatch = pathname.match(/^\/v1\/seeds\/([^/]+)\/locate$/);
    if (req.method === "GET" && locateMatch) {
      const cid = decodeURIComponent(locateMatch[1]!);
      sendJson(res, 200, store.locateSeed(cid));
      return;
    }

    const blobMatch = pathname.match(/^\/v1\/blobs\/([^/]+)$/);
    if (blobMatch) {
      const cid = decodeURIComponent(blobMatch[1]!);
      if (req.method === "PUT") {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(chunk as Buffer);
          }
          const data = Buffer.concat(chunks);
          store.putBlob(cid, data);
          sendJson(res, 200, { stored: true, cid, bytes: data.length });
        } catch (e) {
          sendJson(res, 500, {
            error: "blob_store_failed",
            message: e instanceof Error ? e.message : String(e),
          });
        }
        return;
      }
      if (req.method === "GET") {
        const data = store.getBlob(cid);
        if (!data) {
          sendJson(res, 404, { error: "blob_not_found" });
          return;
        }
        sendBytes(res, 200, data, "application/octet-stream");
        return;
      }
    }

    if (req.method === "POST" && pathname === "/v1/webhooks/github") {
      const raw = await readRawBody(req);
      const secret = process.env.AIMA_GITHUB_WEBHOOK_SECRET?.trim() ?? "";
      const sig = req.headers["x-hub-signature-256"];
      if (!verifyGithubSignature(secret, raw, typeof sig === "string" ? sig : undefined)) {
        sendJson(res, 401, { error: "bad_github_signature" });
        return;
      }
      const result = parseGithubWebhook(raw);
      if (result.handled) {
        store.enqueueIntegration({
          source: "github",
          suggestedMission: result.suggestedMission,
        });
      }
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "POST" && pathname === "/v1/webhooks/gitlab") {
      const raw = await readRawBody(req);
      const secret = process.env.AIMA_GITLAB_WEBHOOK_SECRET?.trim() ?? "";
      const token = req.headers["x-gitlab-token"];
      if (!verifyGitlabToken(secret, typeof token === "string" ? token : undefined)) {
        sendJson(res, 401, { error: "bad_gitlab_token" });
        return;
      }
      const result = parseGitlabWebhook(raw);
      if (result.handled) {
        store.enqueueIntegration({
          source: "gitlab",
          suggestedMission: result.suggestedMission,
        });
      }
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "GET" && pathname === "/v1/integrations/inbox") {
      const limit = Number(url.searchParams.get("limit") ?? "20");
      sendJson(res, 200, {
        items: store.listIntegrations(
          Number.isFinite(limit) ? Math.min(100, limit) : 20,
        ),
      });
      return;
    }

    if (req.method === "POST" && pathname === "/v1/integrations/inbox/ack") {
      try {
        const raw = await readRawBody(req);
        const body = JSON.parse(raw || "{}") as { ids?: string[] };
        const removed = store.ackIntegrations(body.ids ?? []);
        sendJson(res, 200, { acked: removed });
      } catch {
        sendJson(res, 400, { error: "invalid json" });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/v1/relays/register") {
      try {
        const body = JSON.parse(await readRawBody(req) || "{}") as RegisterRelayBody;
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

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const m = url.pathname.match(/^\/v1\/teams\/([^/]+)\/signal$/);
    if (!m) {
      socket.destroy();
      return;
    }
    if (!isBearerAuthorized(req, authToken)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const teamId = decodeURIComponent(m[1]!);
      wssHub.attach(teamId, ws);
      ws.send(
        JSON.stringify({
          type: "signal.ready",
          teamId,
        }),
      );
    });
  });

  return server;
}