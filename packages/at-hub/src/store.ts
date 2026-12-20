import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  HubMissionSnapshot,
  HubPeerPresence,
  HubRelayInfo,
  HubSeedRecord,
  HubTeamRecord,
  IntegrationInboxItem,
  PatchMissionBody,
  PutPresenceBody,
} from "./types.js";

const PRESENCE_TTL_MS = 90_000;
const RELAYS_FILE = "relays.json";
const MISSIONS_FILE = "missions.json";
const TEAMS_FILE = "teams.json";
const PEER_KEYS_FILE = "peer-keys.json";
const SEEDS_FILE = "seeds.json";
const INTEGRATIONS_FILE = "integrations-inbox.json";

type PresenceEntry = {
  body: PutPresenceBody;
  observedIp: string | null;
  lastSeen: number;
};

function missionEtag(snapshot: HubMissionSnapshot): string {
  return `v${snapshot.planVersion}-${snapshot.updatedAt}`;
}

function randomInvite(): string {
  return crypto.randomBytes(6).toString("base64url");
}

export class HubStore {
  private readonly presences = new Map<string, PresenceEntry>();
  private readonly relays = new Map<string, HubRelayInfo>();
  private readonly missions = new Map<string, HubMissionSnapshot>();
  private readonly teams = new Map<string, HubTeamRecord>();
  private readonly peerKeys = new Map<string, string>();
  private readonly seeds = new Map<string, HubSeedRecord>();
  private readonly integrations: IntegrationInboxItem[] = [];
  private readonly dataDir: string | null;

  constructor(options?: { dataDir?: string }) {
    this.dataDir = options?.dataDir?.trim() || null;
    this.loadRelaysFromDisk();
    this.loadMissionsFromDisk();
    this.loadTeamsFromDisk();
    this.loadPeerKeysFromDisk();
    this.loadSeedsFromDisk();
    this.loadIntegrationsFromDisk();
    setInterval(() => this.gc(), 15_000).unref();
  }

  enqueueIntegration(
    item: Omit<IntegrationInboxItem, "id" | "receivedAt"> & {
      id?: string;
      receivedAt?: string;
    },
  ): IntegrationInboxItem {
    const rec: IntegrationInboxItem = {
      id: item.id ?? crypto.randomUUID(),
      source: item.source,
      receivedAt: item.receivedAt ?? new Date().toISOString(),
      suggestedMission: item.suggestedMission,
    };
    this.integrations.push(rec);
    if (this.integrations.length > 500) {
      this.integrations.splice(0, this.integrations.length - 500);
    }
    this.persistIntegrations();
    return rec;
  }

  listIntegrations(limit = 20): IntegrationInboxItem[] {
    return this.integrations.slice(-limit);
  }

  ackIntegrations(ids: string[]): number {
    const set = new Set(ids);
    const before = this.integrations.length;
    const next = this.integrations.filter((i) => !set.has(i.id));
    this.integrations.length = 0;
    this.integrations.push(...next);
    if (next.length !== before) this.persistIntegrations();
    return before - next.length;
  }

  private integrationsPath(): string | null {
    if (!this.dataDir) return null;
    return path.join(this.dataDir, INTEGRATIONS_FILE);
  }

  private persistIntegrations(): void {
    const file = this.integrationsPath();
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify(this.integrations, null, 2),
      "utf8",
    );
  }

  private loadIntegrationsFromDisk(): void {
    const file = this.integrationsPath();
    if (!file || !fs.existsSync(file)) return;
    try {
      const raw = JSON.parse(
        fs.readFileSync(file, "utf8"),
      ) as IntegrationInboxItem[];
      this.integrations.push(...raw);
    } catch {
      /* ignore */
    }
  }

  registerPeerKey(peerId: string, publicKeyPem: string): void {
    this.peerKeys.set(peerId, publicKeyPem);
    this.persistPeerKeys();
  }

  getPeerPublicKey(peerId: string): string | null {
    return this.peerKeys.get(peerId) ?? null;
  }

  createTeam(
    leadPeerId: string,
    name?: string,
    publicKeyPem?: string,
  ): HubTeamRecord {
    const teamId = crypto.randomUUID();
    const inviteCode = randomInvite();
    const now = new Date().toISOString();
    const members: HubTeamRecord["members"] = [];
    if (publicKeyPem?.trim()) {
      this.registerPeerKey(leadPeerId, publicKeyPem.trim());
      members.push({
        peerId: leadPeerId,
        publicKeyPem: publicKeyPem.trim(),
        joinedAt: now,
      });
    }
    const team: HubTeamRecord = {
      teamId,
      inviteCode,
      leadPeerId,
      name: name?.trim() || "team",
      createdAt: now,
      members,
    };
    this.teams.set(teamId, team);
    this.persistTeams();
    return team;
  }

  joinTeam(
    inviteCode: string,
    peerId: string,
    publicKeyPem: string,
  ): HubTeamRecord | null {
    const code = inviteCode.trim();
    const team = [...this.teams.values()].find((t) => t.inviteCode === code);
    if (!team) return null;
    this.registerPeerKey(peerId, publicKeyPem.trim());
    if (!team.members.some((m) => m.peerId === peerId)) {
      team.members.push({
        peerId,
        publicKeyPem: publicKeyPem.trim(),
        joinedAt: new Date().toISOString(),
      });
      this.persistTeams();
    }
    return team;
  }

  getTeam(teamId: string): HubTeamRecord | null {
    return this.teams.get(teamId) ?? null;
  }

  listTeams(): HubTeamRecord[] {
    return [...this.teams.values()];
  }

  patchMission(
    missionId: string,
    patch: PatchMissionBody,
    ifMatch?: string,
  ): { ok: true; snapshot: HubMissionSnapshot } | { ok: false; reason: "not_found" | "conflict"; etag?: string } {
    const prev = this.missions.get(missionId);
    if (!prev) return { ok: false, reason: "not_found" };
    const etag = missionEtag(prev);
    if (ifMatch && ifMatch !== etag && ifMatch !== `"${etag}"`) {
      return { ok: false, reason: "conflict", etag };
    }
    const updatedAt = new Date().toISOString();
    const next: HubMissionSnapshot = {
      ...prev,
      ...patch,
      missionId,
      planVersion: patch.planVersion ?? prev.planVersion,
      updatedAt,
    };
    next.etag = missionEtag(next);
    this.missions.set(missionId, next);
    this.persistMissions();
    return { ok: true, snapshot: next };
  }

  registerSeed(body: {
    cid: string;
    size: number;
    kind?: HubSeedRecord["kind"];
    missionId?: string;
    workOrderId?: string;
    peerId: string;
    seedUntil?: string;
  }): HubSeedRecord {
    const cid = body.cid.trim();
    const until =
      body.seedUntil?.trim() ||
      new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
    const now = new Date().toISOString();
    let rec = this.seeds.get(cid);
    if (!rec) {
      rec = {
        cid,
        size: body.size,
        kind: body.kind ?? "artifact",
        missionId: body.missionId,
        workOrderId: body.workOrderId,
        seeders: [],
        updatedAt: now,
      };
    }
    rec.size = body.size;
    rec.updatedAt = now;
    rec.seeders = rec.seeders.filter((s) => s.peerId !== body.peerId);
    rec.seeders.push({
      peerId: body.peerId,
      until,
      source: "peer",
    });
    this.seeds.set(cid, rec);
    this.persistSeeds();
    return rec;
  }

  locateSeed(cid: string): {
    record: HubSeedRecord | null;
    hubHasBlob: boolean;
  } {
    const record = this.seeds.get(cid.trim()) ?? null;
    return { record, hubHasBlob: this.hasBlob(cid) };
  }

  putBlob(cid: string, data: Buffer): void {
    const dir = this.blobsDir();
    if (!dir) throw new Error("hub data dir required for blobs");
    const safe = cid.replace(/[^a-zA-Z0-9:_-]/g, "_");
    const file = path.join(dir, safe);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, data);
    const rec = this.seeds.get(cid);
    if (rec) {
      rec.seeders = rec.seeders.filter((s) => s.peerId !== "hub-cache");
      rec.seeders.push({
        peerId: "hub-cache",
        until: new Date(Date.now() + 72 * 3600_000).toISOString(),
        source: "hub",
      });
      rec.updatedAt = new Date().toISOString();
      this.persistSeeds();
    }
  }

  getBlob(cid: string): Buffer | null {
    const dir = this.blobsDir();
    if (!dir) return null;
    const safe = cid.replace(/[^a-zA-Z0-9:_-]/g, "_");
    const file = path.join(dir, safe);
    if (!fs.existsSync(file)) return null;
    return fs.readFileSync(file);
  }

  hasBlob(cid: string): boolean {
    return this.getBlob(cid) !== null;
  }

  private blobsDir(): string | null {
    if (!this.dataDir) return null;
    return path.join(this.dataDir, "blobs");
  }

  private teamsPath(): string | null {
    if (!this.dataDir) return null;
    return path.join(this.dataDir, TEAMS_FILE);
  }

  private persistTeams(): void {
    const file = this.teamsPath();
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(this.listTeams(), null, 2), "utf8");
  }

  private loadTeamsFromDisk(): void {
    const file = this.teamsPath();
    if (!file || !fs.existsSync(file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as HubTeamRecord[];
      for (const t of raw) {
        if (t.teamId) this.teams.set(t.teamId, t);
      }
    } catch {
      /* ignore */
    }
  }

  private peerKeysPath(): string | null {
    if (!this.dataDir) return null;
    return path.join(this.dataDir, PEER_KEYS_FILE);
  }

  private persistPeerKeys(): void {
    const file = this.peerKeysPath();
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const obj = Object.fromEntries(this.peerKeys);
    fs.writeFileSync(file, JSON.stringify(obj, null, 2), "utf8");
  }

  private loadPeerKeysFromDisk(): void {
    const file = this.peerKeysPath();
    if (!file || !fs.existsSync(file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<
        string,
        string
      >;
      for (const [peerId, pem] of Object.entries(raw)) {
        this.peerKeys.set(peerId, pem);
      }
    } catch {
      /* ignore */
    }
  }

  private seedsPath(): string | null {
    if (!this.dataDir) return null;
    return path.join(this.dataDir, SEEDS_FILE);
  }

  private persistSeeds(): void {
    const file = this.seedsPath();
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify([...this.seeds.values()], null, 2),
      "utf8",
    );
  }

  private loadSeedsFromDisk(): void {
    const file = this.seedsPath();
    if (!file || !fs.existsSync(file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as HubSeedRecord[];
      for (const s of raw) {
        if (s.cid) this.seeds.set(s.cid, s);
      }
    } catch {
      /* ignore */
    }
  }

  upsertPresence(body: PutPresenceBody, observedIp: string | null): void {
    this.presences.set(body.peerId, {
      body,
      observedIp,
      lastSeen: Date.now(),
    });
  }

  registerRelay(peerId: string, multiaddr: string): void {
    this.relays.set(peerId, { peerId, multiaddr, load: 0.1 });
    this.persistRelays();
  }

  seedRelay(peerId: string, multiaddr: string): void {
    if (!this.relays.has(peerId)) {
      this.registerRelay(peerId, multiaddr);
    }
  }

  private relaysPath(): string | null {
    if (!this.dataDir) return null;
    return path.join(this.dataDir, RELAYS_FILE);
  }

  private loadRelaysFromDisk(): void {
    const file = this.relaysPath();
    if (!file || !fs.existsSync(file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as HubRelayInfo[];
      for (const r of raw) {
        if (r.peerId && r.multiaddr) {
          this.relays.set(r.peerId, r);
        }
      }
    } catch {
      /* ignore corrupt file */
    }
  }

  private persistRelays(): void {
    const file = this.relaysPath();
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(this.listRelays(), null, 2), "utf8");
  }

  listRelays(): HubRelayInfo[] {
    return [...this.relays.values()];
  }

  upsertMission(snapshot: HubMissionSnapshot): void {
    const withEtag: HubMissionSnapshot = {
      ...snapshot,
      etag: missionEtag(snapshot),
    };
    this.missions.set(snapshot.missionId, withEtag);
    this.persistMissions();
  }

  private missionsPath(): string | null {
    if (!this.dataDir) return null;
    return path.join(this.dataDir, MISSIONS_FILE);
  }

  private loadMissionsFromDisk(): void {
    const file = this.missionsPath();
    if (!file || !fs.existsSync(file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as HubMissionSnapshot[];
      for (const m of raw) {
        if (m.missionId) {
          this.missions.set(m.missionId, m);
        }
      }
    } catch {
      /* ignore */
    }
  }

  private persistMissions(): void {
    const file = this.missionsPath();
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify(this.listMissions(), null, 2),
      "utf8",
    );
  }

  getMission(missionId: string): HubMissionSnapshot | null {
    return this.missions.get(missionId) ?? null;
  }

  listMissions(): HubMissionSnapshot[] {
    return [...this.missions.values()];
  }

  listPeers(excludePeerId?: string, teamId?: string): HubPeerPresence[] {
    const now = Date.now();
    const out: HubPeerPresence[] = [];
    for (const [peerId, entry] of this.presences) {
      if (now - entry.lastSeen > PRESENCE_TTL_MS) continue;
      if (excludePeerId && peerId === excludePeerId) continue;
      const teamIds = entry.body.teamIds ?? [];
      if (teamId && !teamIds.includes(teamId)) continue;
      out.push({
        peerId,
        teamIds,
        libp2pAddrs: entry.body.addrs?.libp2p ?? [],
        displayName: entry.body.caps?.displayName,
        online: true,
        observedIp: entry.observedIp ?? undefined,
        lastSeen: new Date(entry.lastSeen).toISOString(),
      });
    }
    return out;
  }

  private gc(): void {
    const now = Date.now();
    for (const [peerId, entry] of this.presences) {
      if (now - entry.lastSeen > PRESENCE_TTL_MS) {
        this.presences.delete(peerId);
      }
    }
  }
}