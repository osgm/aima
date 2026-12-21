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

export type PutPresenceBody = {
  peerId: string;
  teamIds?: string[];
  addrs?: { libp2p?: string[] };
  caps?: {
    displayName?: string;
    roles?: string[];
    maxConcurrent?: number;
  };
};

export type PutPresenceResponse = {
  self: { observedIp: string | null };
  peers: HubPeerPresence[];
  relays: HubRelayInfo[];
};

export type RegisterRelayBody = {
  peerId: string;
  multiaddr: string;
};

export type HubWorkOrderSummary = {
  id: string;
  title: string;
  status: string;
  assigneePeerId: string | null;
  kind: string;
};

/** Lead 可选向 Hub 登记 Mission 快照（会话发现，非权威状态机） */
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

export type PutMissionBody = HubMissionSnapshot;

export type HubTeamRecord = {
  teamId: string;
  inviteCode: string;
  leadPeerId: string;
  name: string;
  createdAt: string;
  members: { peerId: string; publicKeyPem: string; joinedAt: string }[];
};

export type CreateTeamBody = {
  leadPeerId: string;
  name?: string;
  publicKeyPem?: string;
};

export type JoinTeamBody = {
  inviteCode: string;
  peerId: string;
  publicKeyPem: string;
};

export type PatchMissionBody = Partial<
  Omit<HubMissionSnapshot, "missionId" | "etag">
> & { missionId?: string };

export type HubSeedRecord = {
  cid: string;
  size: number;
  kind: "patch" | "log" | "bundle" | "artifact";
  missionId?: string;
  workOrderId?: string;
  seeders: { peerId: string; until: string; source: "peer" | "hub" }[];
  updatedAt: string;
};

export type IntegrationInboxItem = {
  id: string;
  source: "github" | "gitlab";
  receivedAt: string;
  suggestedMission?: {
    intent: string;
    title: string;
    externalRef: string;
  };
};

export type RegisterSeedBody = {
  cid: string;
  size: number;
  kind?: HubSeedRecord["kind"];
  missionId?: string;
  workOrderId?: string;
  peerId: string;
  seedUntil?: string;
};