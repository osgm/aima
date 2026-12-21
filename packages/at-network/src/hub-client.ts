import { hubAuthHeaders, hubFetch } from "./hub-fetch.js";

export type HubRelayInfo = {
  peerId: string;
  multiaddr: string;
  load?: number;
};

export type HubPeerPresence = {
  peerId: string;
  teamIds: string[];
  libp2pAddrs: string[];
  displayName?: string;
  online: boolean;
  observedIp?: string;
  lastSeen: string;
};

export type HubPresenceRegistration = {
  peerId: string;
  teamIds: string[];
  libp2pAddrs: string[];
  displayName?: string;
};

export type PutPresenceResponse = {
  self: { observedIp: string | null };
  peers: HubPeerPresence[];
  relays: HubRelayInfo[];
};

function hubBase(hubUrl: string): string {
  return hubUrl.replace(/\/$/, "");
}

function hubHeaders(
  method: string,
  path: string,
  bodyUtf8: string,
): Record<string, string> {
  return hubAuthHeaders(method, path, bodyUtf8);
}

export async function fetchHubHealth(hubUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${hubBase(hubUrl)}/health`, {
      headers: hubAuthHeaders("GET", "/health", ""),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type HubWorkOrderSummary = {
  id: string;
  title: string;
  status: string;
  assigneePeerId: string | null;
  kind: string;
};

export type HubMissionSnapshot = {
  missionId: string;
  leadPeerId: string;
  title: string;
  intent: string;
  planVersion: number;
  state: string;
  recordSpaceRef?: string | null;
  repoRef?: string | null;
  acceptance?: string[];
  workOrders?: HubWorkOrderSummary[];
  teamId?: string | null;
  updatedAt: string;
  etag?: string;
};

export async function putHubMission(
  hubUrl: string,
  snapshot: HubMissionSnapshot,
): Promise<void> {
  const path = `/v1/missions/${encodeURIComponent(snapshot.missionId)}`;
  const body = JSON.stringify(snapshot);
  const res = await hubFetch(hubUrl, path, {
    method: "PUT",
    headers: hubHeaders("PUT", path, body),
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`hub mission failed: ${res.status} ${text}`);
  }
}

export async function getHubMission(
  hubUrl: string,
  missionId: string,
): Promise<HubMissionSnapshot | null> {
  const path = `/v1/missions/${encodeURIComponent(missionId)}`;
  const res = await hubFetch(hubUrl, path, {
    headers: hubHeaders("GET", path, ""),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`hub mission get failed: ${res.status} ${text}`);
  }
  return (await res.json()) as HubMissionSnapshot;
}

export async function putHubPresence(
  hubUrl: string,
  registration: HubPresenceRegistration,
  teamId?: string,
): Promise<PutPresenceResponse> {
  const qs = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  const path = `/v1/presence${qs}`;
  const body = JSON.stringify({
    peerId: registration.peerId,
    teamIds: registration.teamIds,
    addrs: { libp2p: registration.libp2pAddrs },
    caps: { displayName: registration.displayName },
  });
  const res = await hubFetch(hubUrl, path, {
    method: "PUT",
    headers: hubHeaders("PUT", path, body),
    body,
    peerId: registration.peerId,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`hub presence failed: ${res.status} ${text}`);
  }
  return (await res.json()) as PutPresenceResponse;
}

export async function joinHubTeam(
  hubUrl: string,
  body: { inviteCode: string; peerId: string; publicKeyPem: string },
): Promise<{
  teamId: string;
  inviteCode: string;
  wssUrl: string;
}> {
  const path = "/v1/teams/join";
  const raw = JSON.stringify(body);
  const res = await hubFetch(hubUrl, path, {
    method: "POST",
    headers: hubHeaders("POST", path, raw),
    body: raw,
    peerId: body.peerId,
  });
  if (!res.ok) {
    throw new Error(`hub join team: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as {
    teamId: string;
    inviteCode: string;
    wssUrl: string;
  };
}

export async function createHubTeam(
  hubUrl: string,
  body: { leadPeerId: string; name?: string; publicKeyPem?: string },
): Promise<{
  teamId: string;
  inviteCode: string;
  wssUrl: string;
}> {
  const path = "/v1/teams";
  const raw = JSON.stringify(body);
  const res = await hubFetch(hubUrl, path, {
    method: "POST",
    headers: hubHeaders("POST", path, raw),
    body: raw,
    peerId: body.leadPeerId,
  });
  if (!res.ok) {
    throw new Error(`hub create team: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as {
    teamId: string;
    inviteCode: string;
    wssUrl: string;
  };
}

export async function registerHubSeed(
  hubUrl: string,
  body: {
    cid: string;
    size: number;
    peerId: string;
    missionId?: string;
    workOrderId?: string;
    kind?: string;
  },
): Promise<void> {
  const path = "/v1/seeds";
  const raw = JSON.stringify(body);
  const res = await hubFetch(hubUrl, path, {
    method: "POST",
    headers: hubHeaders("POST", path, raw),
    body: raw,
    peerId: body.peerId,
  });
  if (!res.ok) {
    throw new Error(`hub seed register: ${res.status} ${await res.text()}`);
  }
}

export type HubIntegrationInboxItem = {
  id: string;
  source: string;
  receivedAt: string;
  suggestedMission?: {
    intent: string;
    title: string;
    externalRef: string;
  };
};

export async function pullHubIntegrationInbox(
  hubUrl: string,
  limit = 20,
): Promise<HubIntegrationInboxItem[]> {
  const path = `/v1/integrations/inbox?limit=${encodeURIComponent(String(limit))}`;
  const res = await hubFetch(hubUrl, path, {
    headers: hubHeaders("GET", path, ""),
  });
  if (!res.ok) {
    throw new Error(`hub integration inbox: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { items: HubIntegrationInboxItem[] };
  return data.items ?? [];
}

export async function ackHubIntegrationInbox(
  hubUrl: string,
  ids: string[],
): Promise<void> {
  const path = "/v1/integrations/inbox/ack";
  const raw = JSON.stringify({ ids });
  const res = await hubFetch(hubUrl, path, {
    method: "POST",
    headers: hubHeaders("POST", path, raw),
    body: raw,
  });
  if (!res.ok) {
    throw new Error(`hub integration ack: ${res.status} ${await res.text()}`);
  }
}

export async function putHubBlob(
  hubUrl: string,
  cid: string,
  data: Buffer,
): Promise<void> {
  const path = `/v1/blobs/${encodeURIComponent(cid)}`;
  const res = await hubFetch(hubUrl, path, {
    method: "PUT",
    headers: {
      ...hubAuthHeaders("PUT", path, ""),
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(data),
  });
  if (!res.ok) {
    throw new Error(`hub blob put: ${res.status} ${await res.text()}`);
  }
}

export type HubSeedLocateResult = {
  record: {
    cid: string;
    size: number;
    seeders: Array<{
      peerId: string;
      until?: string;
      source?: string;
    }>;
    missionId?: string;
    workOrderId?: string;
    kind?: string;
    updatedAt?: string;
  } | null;
  hubHasBlob: boolean;
};

export async function locateHubSeed(
  hubUrl: string,
  cid: string,
): Promise<HubSeedLocateResult> {
  const path = `/v1/seeds/${encodeURIComponent(cid.trim())}/locate`;
  const res = await hubFetch(hubUrl, path, {
    headers: hubHeaders("GET", path, ""),
  });
  if (!res.ok) {
    throw new Error(`hub seed locate: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as HubSeedLocateResult;
}

export async function getHubBlob(hubUrl: string, cid: string): Promise<Buffer> {
  const path = `/v1/blobs/${encodeURIComponent(cid.trim())}`;
  const res = await hubFetch(hubUrl, path, {
    headers: hubAuthHeaders("GET", path, ""),
  });
  if (!res.ok) {
    throw new Error(`hub blob get: ${res.status} ${await res.text()}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}