import {
  buildAtAuthCanonical,
  loadOrCreateAtIdentity,
  type AtIdentitySigner,
} from "@aitama/core";
import path from "node:path";

let cachedSigner: AtIdentitySigner | null | undefined;

function resolveSigner(): AtIdentitySigner | null {
  if (cachedSigner !== undefined) return cachedSigner;
  const dataDir = process.env.AIMA_DATA_DIR?.trim();
  if (!dataDir) {
    cachedSigner = null;
    return null;
  }
  try {
    cachedSigner = loadOrCreateAtIdentity(path.resolve(dataDir));
    return cachedSigner;
  } catch {
    cachedSigner = null;
    return null;
  }
}

export function hubAuthHeaders(
  method: string,
  urlPath: string,
  bodyUtf8: string,
  peerId?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = process.env.AIMA_HUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const signer = resolveSigner();
  const pid =
    peerId?.trim() ||
    process.env.AIMA_PEER_ID?.trim() ||
    process.env.AIMA_NODE_PEER_ID?.trim();
  if (signer && pid) {
    const timestampSec = Math.floor(Date.now() / 1000);
    const canonical = buildAtAuthCanonical(method, urlPath, timestampSec, bodyUtf8);
    headers["X-AT-Peer"] = pid;
    headers["X-AT-Timestamp"] = String(timestampSec);
    headers["X-AT-Sig"] = signer.signUtf8(canonical);
    if (process.env.AIMA_HUB_REGISTER_KEY === "1") {
      headers["X-AT-Public-Key"] = signer.publicKeyPem;
    }
  }
  return headers;
}

export async function hubFetch(
  hubUrl: string,
  urlPath: string,
  init: RequestInit & { peerId?: string } = {},
): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const bodyUtf8 =
    typeof init.body === "string"
      ? init.body
      : init.body
        ? String(init.body)
        : "";
  const base = hubUrl.replace(/\/$/, "");
  const headers = {
    ...hubAuthHeaders(method, urlPath, bodyUtf8, init.peerId),
    ...(init.headers as Record<string, string> | undefined),
  };
  return fetch(`${base}${urlPath}`, { ...init, headers });
}