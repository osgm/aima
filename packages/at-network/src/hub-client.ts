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

function hubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = process.env.AIMA_HUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchHubHealth(hubUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${hubBase(hubUrl)}/health`, {
      headers: hubHeaders(),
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
  updatedAt: string;
};

export async function putHubMission(
  hubUrl: string,
  snapshot: HubMissionSnapshot,
): Promise<void> {
  const id = encodeURIComponent(snapshot.missionId);
  const res = await fetch(`${hubBase(hubUrl)}/v1/missions/${id}`, {
    method: "PUT",
    headers: hubHeaders(),
    body: JSON.stringify(snapshot),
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
  const id = encodeURIComponent(missionId);
  const res = await fetch(`${hubBase(hubUrl)}/v1/missions/${id}`, {
    headers: hubHeaders(),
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
  const res = await fetch(`${hubBase(hubUrl)}/v1/presence${qs}`, {
    method: "PUT",
    headers: hubHeaders(),
    body: JSON.stringify({
      peerId: registration.peerId,
      teamIds: registration.teamIds,
      addrs: { libp2p: registration.libp2pAddrs },
      caps: { displayName: registration.displayName },
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`hub presence failed: ${res.status} ${text}`);
  }
  return (await res.json()) as PutPresenceResponse;
}