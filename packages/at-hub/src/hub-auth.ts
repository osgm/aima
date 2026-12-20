import type { IncomingMessage } from "node:http";
import {
  buildAtAuthCanonical,
  verifyAtAuthSignature,
} from "@aitama/core";
import type { HubStore } from "./store.js";

const MAX_CLOCK_SKEW_SEC = 300;

export type HubAuthOptions = {
  requireEd25519: boolean;
};

export function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** 校验 `X-AT-Peer` + `X-AT-Timestamp` + `X-AT-Sig`；未强制时可跳过。 */
export function verifyEd25519Request(
  store: HubStore,
  req: IncomingMessage,
  method: string,
  urlPath: string,
  bodyUtf8: string,
  options: HubAuthOptions,
): { ok: true; peerId: string } | { ok: false; status: number; error: string } {
  const peer = req.headers["x-at-peer"];
  const ts = req.headers["x-at-timestamp"];
  const sig = req.headers["x-at-sig"];
  if (!options.requireEd25519) {
    if (typeof peer === "string" && peer.trim()) {
      return { ok: true, peerId: peer.trim() };
    }
    return { ok: true, peerId: "" };
  }
  if (typeof peer !== "string" || !peer.trim()) {
    return { ok: false, status: 401, error: "missing_x_at_peer" };
  }
  if (typeof ts !== "string" || typeof sig !== "string") {
    return { ok: false, status: 401, error: "missing_signature_headers" };
  }
  const timestampSec = Number(ts);
  if (!Number.isFinite(timestampSec)) {
    return { ok: false, status: 401, error: "invalid_timestamp" };
  }
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestampSec) > MAX_CLOCK_SKEW_SEC) {
    return { ok: false, status: 401, error: "timestamp_skew" };
  }
  const pub = store.getPeerPublicKey(peer.trim());
  if (!pub) {
    return { ok: false, status: 403, error: "peer_not_registered" };
  }
  const canonical = buildAtAuthCanonical(method, urlPath, timestampSec, bodyUtf8);
  if (!verifyAtAuthSignature(pub, canonical, sig.trim())) {
    return { ok: false, status: 401, error: "bad_signature" };
  }
  return { ok: true, peerId: peer.trim() };
}