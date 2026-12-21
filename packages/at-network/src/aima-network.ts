import { createLibp2p, type Libp2p } from "libp2p";
import { tcp } from "@libp2p/tcp";
import { noise } from "@libp2p/noise";
import { yamux } from "@libp2p/yamux";
import { mdns } from "@libp2p/mdns";
import { circuitRelayTransport } from "@libp2p/circuit-relay-v2";
import { autoNAT } from "@libp2p/autonat";
import { dcutr } from "@libp2p/dcutr";
import { identify } from "@libp2p/identify";
import { peerIdFromString } from "@libp2p/peer-id";
import {
  generateKeyPair,
  privateKeyFromProtobuf,
  privateKeyToProtobuf,
} from "@libp2p/crypto/keys";
import type { PeerInfo, PrivateKey } from "@libp2p/interface";
import type { Stream } from "@libp2p/interface";
import { fromString, toString } from "uint8arrays";
import fs from "node:fs";
import path from "node:path";
import type { AimaContext } from "@aitama/core";
import {
  AIMA_PROTOCOL_ID,
  type AimaWireMessage,
  type CapabilityPayload,
  type MissionSummaryPayload,
  type PresencePayload,
  type RemotePeerView,
} from "./messages.js";
import {
  classifyPeerIp,
  extractIpv4FromMultiaddr,
  linkQualityScore,
  refineReachWithPeerHosts,
} from "./net-reach.js";
import { putHubPresence } from "./hub-client.js";
import { resolveAdvertisedLibp2pAddrs } from "./advertise.js";
import { gossipEnabledFromEnv } from "./gossip-env.js";
import {
  createGossipsubService,
  gossipPublish,
  setupGossipSubscriptions,
} from "./gossip-sub-runtime.js";
import { AIMA_GOSSIP_TOPICS } from "./gossip-topics.js";

export type MessageHandler = (msg: AimaWireMessage, fromPeerId: string) => void;

export type AimaNetworkStartOptions = {
  enableMdns?: boolean;
  /** AT Hub 根 URL，如 http://127.0.0.1:8787 */
  hubUrl?: string;
};

export class AimaNetwork {
  private libp2p: Libp2p | null = null;
  private readonly peers = new Map<string, RemotePeerView>();
  private handler: MessageHandler | null = null;
  private presenceProvider: (() => PresencePayload) | null = null;
  private capabilityProvider: (() => CapabilityPayload) | null = null;
  private gossipTimer: ReturnType<typeof setInterval> | null = null;
  private gossipTeardown: (() => Promise<void>) | null = null;
  private gossipSubEnabled = false;
  private hubTimer: ReturnType<typeof setInterval> | null = null;
  private hubUrl: string | undefined;
  private onPeerConnectHandler: ((peerId: string) => void | Promise<void>) | null =
    null;

  constructor(
    private readonly ctx: AimaContext,
    private readonly dataDir: string,
  ) {}

  isRunning(): boolean {
    return this.libp2p !== null;
  }

  getPeerId(): string | null {
    return this.libp2p?.peerId.toString() ?? null;
  }

  getListenAddresses(): string[] {
    if (!this.libp2p) return [];
    return this.libp2p.getMultiaddrs().map((a) => a.toString());
  }

  /** 可写入 Hub / 分享给队友的 libp2p 地址 */
  getShareableListenAddresses(): string[] {
    return resolveAdvertisedLibp2pAddrs(this.getListenAddresses());
  }

  onMessage(handler: MessageHandler): void {
    this.handler = handler;
  }

  setPresenceProvider(fn: () => PresencePayload): void {
    this.presenceProvider = fn;
  }

  setCapabilityProvider(fn: () => CapabilityPayload): void {
    this.capabilityProvider = fn;
  }

  /** 新建立 libp2p 连接后（用于 team 全量同步等） */
  setOnPeerConnect(fn: (peerId: string) => void | Promise<void>): void {
    this.onPeerConnectHandler = fn;
  }

  listPeers(): RemotePeerView[] {
    const self = this.getPeerId();
    return [...this.peers.values()].filter((p) => p.peerId !== self);
  }

  getPeer(peerId: string): RemotePeerView | undefined {
    return this.peers.get(peerId);
  }

  getHubUrl(): string | undefined {
    return this.hubUrl;
  }

  /** 立即向 Hub 同步 presence（如入队后刷新 teamIds） */
  async syncHubNow(): Promise<boolean> {
    return this.syncWithHub().catch(() => false);
  }

  async start(options?: AimaNetworkStartOptions): Promise<{
    peerId: string;
    listen: string[];
    hubUrl?: string;
    hubRegistered?: boolean;
    shareableAddrs?: string[];
  }> {
    if (this.libp2p) {
      throw new Error("Network already started");
    }

    const privateKey = await this.loadOrCreatePrivateKey();
    const enableMdns = options?.enableMdns ?? true;
    this.hubUrl = options?.hubUrl?.trim() || undefined;
    const useHub = Boolean(this.hubUrl);
    this.gossipSubEnabled = gossipEnabledFromEnv();

    const libp2p = await createLibp2p({
      privateKey,
      addresses: { listen: ["/ip4/0.0.0.0/tcp/0"] },
      transports: useHub ? [tcp(), circuitRelayTransport()] : [tcp()],
      connectionEncrypters: [noise()],
      streamMuxers: [yamux()],
      peerDiscovery: enableMdns ? [mdns()] : [],
      services: {
        identify: identify(),
        ...(this.gossipSubEnabled ? { pubsub: createGossipsubService() } : {}),
        ...(useHub
          ? {
              autoNAT: autoNAT(),
              dcutr: dcutr(),
            }
          : {}),
      },
    });

    await libp2p.handle(AIMA_PROTOCOL_ID, (stream, connection) => {
      const remote = connection.remotePeer.toString();
      void this.readLoop(stream, remote).catch(() => {});
    });

    libp2p.addEventListener("peer:connect", (evt) => {
      const remote = evt.detail.toString();
      this.refreshPeerReach(remote, "dial");
      this.mergePeer(remote, { connected: true, online: true });
      void this.sendPresenceTo(remote).catch(() => {});
      void this.sendCapabilityTo(remote).catch(() => {});
      void this.onPeerConnectHandler?.(remote);
    });

    libp2p.addEventListener("peer:discovery", (evt) => {
      const detail = evt.detail as PeerInfo;
      const remote = detail.id.toString();
      this.refreshPeerReach(remote, "mdns");
      this.mergePeer(remote, { connected: false });
      void this.dialDiscovered(detail).catch(() => {});
    });

    libp2p.addEventListener("peer:disconnect", (evt) => {
      const id = evt.detail.toString();
      const prev = this.peers.get(id);
      if (prev) {
        this.peers.set(id, {
          ...prev,
          online: false,
          connected: false,
          lastSeen: new Date().toISOString(),
        });
      }
    });

    this.libp2p = libp2p;

    const peerIdStr = libp2p.peerId.toString();
    this.ctx.missions.bindNetworkPeerId(peerIdStr);

    if (this.gossipSubEnabled) {
      this.gossipTeardown = await setupGossipSubscriptions(
        libp2p,
        (msg, fromPeerId) => {
          void this.handleGossipWireMessage(msg, fromPeerId);
        },
      );
    }

    this.gossipTimer = setInterval(() => {
      void this.gossipCapabilities().catch(() => {});
    }, 25_000);

    let hubRegistered = false;
    if (this.hubUrl) {
      hubRegistered = await this.syncWithHub().catch(() => false);
      this.hubTimer = setInterval(() => {
        void this.syncWithHub();
      }, 25_000);
    }

    return {
      peerId: peerIdStr,
      listen: this.getListenAddresses(),
      hubUrl: this.hubUrl,
      hubRegistered,
      shareableAddrs: this.getShareableListenAddresses(),
    };
  }

  async stop(): Promise<void> {
    if (this.hubTimer) {
      clearInterval(this.hubTimer);
      this.hubTimer = null;
    }
    this.hubUrl = undefined;
    if (this.gossipTimer) {
      clearInterval(this.gossipTimer);
      this.gossipTimer = null;
    }
    await this.stopGossipSub();
    if (!this.libp2p) return;
    await this.libp2p.stop();
    this.libp2p = null;
    this.gossipSubEnabled = false;
  }

  isGossipSubActive(): boolean {
    return Boolean(
      this.gossipSubEnabled && this.libp2p?.services.pubsub,
    );
  }

  async stopGossipSub(): Promise<void> {
    if (this.gossipTeardown) {
      await this.gossipTeardown().catch(() => {});
      this.gossipTeardown = null;
    }
  }

  async publishGossipCapability(): Promise<void> {
    if (!this.libp2p || !this.capabilityProvider || !this.isGossipSubActive()) {
      return;
    }
    const msg: AimaWireMessage = {
      type: "capability",
      payload: this.capabilityProvider(),
    };
    await gossipPublish(this.libp2p, AIMA_GOSSIP_TOPICS.CAPABILITY, msg);
  }

  async publishGossipMissionSummary(
    payload: MissionSummaryPayload,
  ): Promise<void> {
    if (!this.libp2p || !this.isGossipSubActive()) {
      throw new Error("GossipSub not active");
    }
    const msg: AimaWireMessage = { type: "mission_summary", payload };
    await gossipPublish(this.libp2p, AIMA_GOSSIP_TOPICS.MISSION_SUMMARY, msg);
  }

  private handleGossipWireMessage(
    msg: AimaWireMessage,
    fromPeerId: string,
  ): void {
    if (msg.type === "capability") {
      this.mergePeer(fromPeerId, {
        peerId: msg.payload.peerId,
        maxConcurrent: msg.payload.maxConcurrent,
        activeCount: msg.payload.activeCount,
        tokenRemaining: msg.payload.tokenRemaining,
        acceptWorkOrders: msg.payload.acceptWorkOrders,
        online: true,
        lastSeen: new Date().toISOString(),
      });
    }
    this.handler?.(msg, fromPeerId);
  }

  /** 向已连接 peer 广播 Mission 摘要（Hub 发布后的 P2P 加速） */
  async fanoutMissionSummary(
    payload: MissionSummaryPayload,
  ): Promise<{ sent: number; failed: number }> {
    const msg: AimaWireMessage = { type: "mission_summary", payload };
    let sent = 0;
    let failed = 0;
    for (const p of this.listPeers()) {
      if (!p.connected || p.peerId === this.getPeerId()) continue;
      try {
        await this.send(p.peerId, msg);
        sent += 1;
      } catch {
        failed += 1;
      }
    }
    return { sent, failed };
  }

  async send(peerIdStr: string, message: AimaWireMessage): Promise<void> {
    if (!this.libp2p) throw new Error("Network not started");
    const t0 = Date.now();
    const stream = await this.libp2p.dialProtocol(peerIdFromString(peerIdStr), [
      AIMA_PROTOCOL_ID,
    ]);
    await this.writeMessage(stream, message);
    await stream.close();
    const rttMs = Date.now() - t0;
    const prev = this.peers.get(peerIdStr);
    const reach = prev?.reach ?? "lan";
    const sameSubnet = prev?.sameSubnet ?? false;
    this.mergePeer(peerIdStr, {
      lastRttMs: rttMs,
      linkQuality: linkQualityScore(reach, sameSubnet, rttMs),
    });
  }

  async sendPresenceTo(peerIdStr: string): Promise<void> {
    if (!this.presenceProvider) return;
    await this.send(peerIdStr, {
      type: "presence",
      payload: this.presenceProvider(),
    });
  }

  async sendCapabilityTo(peerIdStr: string): Promise<void> {
    if (!this.capabilityProvider) return;
    await this.send(peerIdStr, {
      type: "capability",
      payload: this.capabilityProvider(),
    });
  }

  /** 向 Hub 登记 presence，并尝试连接返回的 relay / peers */
  private async syncWithHub(): Promise<boolean> {
    if (!this.libp2p || !this.hubUrl || !this.presenceProvider) return false;
    const presence = this.presenceProvider();
    const response = await putHubPresence(this.hubUrl, {
      peerId: presence.peerId,
      teamIds: presence.teamIds,
      libp2pAddrs: this.getShareableListenAddresses(),
      displayName: presence.displayName,
    });
    for (const relay of response.relays) {
      try {
        await this.dialMultiaddrString(relay.multiaddr);
      } catch {
        try {
          await this.libp2p.dial(peerIdFromString(relay.peerId));
        } catch {
          /* relay may already be connected */
        }
      }
    }
    const self = this.getPeerId();
    for (const peer of response.peers) {
      if (peer.peerId === self) continue;
      this.mergePeer(peer.peerId, {
        peerId: peer.peerId,
        displayName: peer.displayName ?? "unknown",
        roles: [],
        tags: [],
        teamIds: peer.teamIds,
        online: true,
        connected: false,
        discoveredVia: "hub",
        reach: "internet",
        lastSeen: peer.lastSeen,
      });
      try {
        await this.libp2p.dial(peerIdFromString(peer.peerId));
        this.mergePeer(peer.peerId, { connected: true, online: true });
      } catch {
        for (const addr of peer.libp2pAddrs) {
          try {
            await this.dialMultiaddrString(addr);
            this.mergePeer(peer.peerId, { connected: true, online: true });
            break;
          } catch {
            /* try next addr */
          }
        }
      }
    }
    return true;
  }

  private async dialDiscovered(peer: PeerInfo): Promise<void> {
    if (!this.libp2p) return;
    const id = peer.id;
    if (this.libp2p.getConnections(id).length > 0) {
      this.mergePeer(id.toString(), { connected: true });
      return;
    }
    if (!peer.multiaddrs?.length) return;
    for (const ma of peer.multiaddrs) {
      try {
        await this.dialMultiaddrString(ma.toString());
        this.mergePeer(id.toString(), { connected: true, online: true });
        return;
      } catch {
        /* try next multiaddr */
      }
    }
  }

  /** 主动拨号（联调 / E2E） */
  async connectToPeerListen(
    peerId: string,
    listenAddrs: string[],
  ): Promise<void> {
    if (!this.libp2p) throw new Error("Network not started");
    const candidates = listenAddrs.flatMap((raw) => {
      const withoutP2p = raw.split("/p2p/")[0] ?? raw;
      const locals = [
        withoutP2p,
        withoutP2p.replace("/ip4/0.0.0.0/", "/ip4/127.0.0.1/"),
      ];
      return locals.map((base) =>
        base.includes("/p2p/") ? base : `${base}/p2p/${peerId}`,
      );
    });
    for (const full of candidates) {
      try {
        await this.libp2p.dial(full as never);
        return;
      } catch {
        /* try next */
      }
    }
    throw new Error("Failed to dial peer");
  }

  /** @deprecated 优先 `connectToPeerListen`（避免 multiaddr 包版本分叉） */
  async connectToMultiaddr(addr: string): Promise<void> {
    await this.dialMultiaddrString(addr);
  }

  /** libp2p 与 workspace 内 @multiformats/multiaddr 版本分叉时拨号 */
  private async dialMultiaddrString(addr: string): Promise<void> {
    if (!this.libp2p) throw new Error("Network not started");
    await this.libp2p.dial(addr as never);
  }

  async gossipCapabilities(): Promise<void> {
    if (!this.libp2p || !this.capabilityProvider) return;
    if (this.isGossipSubActive()) {
      await this.publishGossipCapability();
      return;
    }
    const peers = this.listPeers();
    for (const p of peers) {
      if (!p.online) continue;
      await this.sendCapabilityTo(p.peerId);
    }
  }

  private static readonly MAX_LINE_BYTES = 256 * 1024;

  private async readLoop(stream: Stream, remotePeerId: string): Promise<void> {
    let buffer = "";
    for await (const chunk of stream) {
      const buf =
        typeof chunk === "object" && chunk !== null && "subarray" in chunk
          ? (chunk as Uint8Array).subarray()
          : new Uint8Array(chunk as ArrayLike<number>);
      buffer += toString(buf);
      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        if (line.length > AimaNetwork.MAX_LINE_BYTES) {
          continue;
        }
        const msg = JSON.parse(line) as AimaWireMessage;
        if (msg.type === "presence") {
          const base = classifyPeerIp(
            this.peers.get(remotePeerId)?.remoteIp ?? null,
          );
          const refined = refineReachWithPeerHosts(
            base,
            msg.payload.hostIps,
          );
          this.mergePeer(remotePeerId, {
            ...msg.payload,
            online: true,
            lastSeen: new Date().toISOString(),
            reach: refined.reach,
            sameSubnet: refined.sameSubnet,
            remoteIp: refined.remoteIp,
            linkQuality: refined.linkQuality,
          });
        }
        if (msg.type === "capability") {
          this.mergePeer(remotePeerId, {
            peerId: msg.payload.peerId,
            maxConcurrent: msg.payload.maxConcurrent,
            activeCount: msg.payload.activeCount,
            tokenRemaining: msg.payload.tokenRemaining,
            acceptWorkOrders: msg.payload.acceptWorkOrders,
            online: true,
            lastSeen: new Date().toISOString(),
          });
        }
        this.handler?.(msg, remotePeerId);
      }
    }
  }

  private async writeMessage(
    stream: Stream,
    message: AimaWireMessage,
  ): Promise<void> {
    const line = `${JSON.stringify(message)}\n`;
    stream.send(fromString(line));
    while (stream.writableNeedsDrain) {
      await new Promise<void>((resolve) => {
        stream.addEventListener("drain", () => resolve(), { once: true });
      });
    }
  }

  private refreshPeerReach(
    peerId: string,
    discoveredVia: "mdns" | "dial",
  ): void {
    if (!this.libp2p) return;
    const conns = this.libp2p.getConnections(peerIdFromString(peerId));
    let ip: string | null = null;
    if (conns.length > 0) {
      ip = extractIpv4FromMultiaddr(conns[0].remoteAddr.toString());
    }
    let info = classifyPeerIp(ip);
    if (discoveredVia === "mdns" && info.reach === "lan") {
      info = {
        ...info,
        linkQuality: Math.min(
          100,
          linkQualityScore("lan", info.sameSubnet) + 4,
        ),
      };
    }
    this.mergePeer(peerId, {
      reach: info.reach,
      sameSubnet: info.sameSubnet,
      remoteIp: info.remoteIp,
      linkQuality: info.linkQuality,
      discoveredVia,
      online: true,
      lastSeen: new Date().toISOString(),
    });
  }

  private mergePeer(
    peerId: string,
    patch: Partial<RemotePeerView> & { peerId?: string },
  ): void {
    const prev = this.peers.get(peerId);
    const base: RemotePeerView = prev ?? {
      peerId,
      displayName: "unknown",
      roles: [],
      tags: [],
      teamIds: [],
      online: true,
      lastSeen: new Date().toISOString(),
    };
    this.peers.set(peerId, {
      ...base,
      ...patch,
      peerId: patch.peerId ?? base.peerId,
    });
  }

  private async loadOrCreatePrivateKey(): Promise<PrivateKey> {
    const keyPath = path.join(this.dataDir, "libp2p.key.json");
    if (fs.existsSync(keyPath)) {
      const raw = JSON.parse(fs.readFileSync(keyPath, "utf8")) as {
        privKey: string;
      };
      return privateKeyFromProtobuf(fromString(raw.privKey, "base64"));
    }
    const key = await generateKeyPair("Ed25519");
    const priv = privateKeyToProtobuf(key);
    fs.writeFileSync(
      keyPath,
      JSON.stringify({
        privKey: Buffer.from(priv).toString("base64"),
      }),
      "utf8",
    );
    return key;
  }
}