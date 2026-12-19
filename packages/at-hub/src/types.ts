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
  updatedAt: string;
};

export type PutMissionBody = HubMissionSnapshot;