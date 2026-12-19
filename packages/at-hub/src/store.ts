import fs from "node:fs";
import path from "node:path";
import type {
  HubMissionSnapshot,
  HubPeerPresence,
  HubRelayInfo,
  PutPresenceBody,
} from "./types.js";

const PRESENCE_TTL_MS = 90_000;
const RELAYS_FILE = "relays.json";
const MISSIONS_FILE = "missions.json";

type PresenceEntry = {
  body: PutPresenceBody;
  observedIp: string | null;
  lastSeen: number;
};

export class HubStore {
  private readonly presences = new Map<string, PresenceEntry>();
  private readonly relays = new Map<string, HubRelayInfo>();
  private readonly missions = new Map<string, HubMissionSnapshot>();
  private readonly dataDir: string | null;

  constructor(options?: { dataDir?: string }) {
    this.dataDir = options?.dataDir?.trim() || null;
    this.loadRelaysFromDisk();
    this.loadMissionsFromDisk();
    setInterval(() => this.gc(), 15_000).unref();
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
    this.missions.set(snapshot.missionId, snapshot);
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