import os from "node:os";

export type PeerReach = "lan" | "internet";

export interface ReachInfo {
  reach: PeerReach;
  sameSubnet: boolean;
  remoteIp: string | null;
  linkQuality: number;
}

export function extractIpv4FromMultiaddr(addr: string): string | null {
  const m = addr.match(/\/ip4\/(\d+\.\d+\.\d+\.\d+)/);
  return m?.[1] ?? null;
}

export function getHostLanIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const ni of list) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      ips.push(ni.address);
    }
  }
  return ips;
}

export function isPrivateIpv4(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4) return false;
  if (p[0] === 10) return true;
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
  if (p[0] === 192 && p[1] === 168) return true;
  if (p[0] === 127) return true;
  if (p[0] === 169 && p[1] === 254) return true;
  return false;
}

function maskBits(mask: string): number {
  return mask
    .split(".")
    .map(Number)
    .map((o) => o.toString(2).padStart(8, "0"))
    .join("")
    .replace(/0+$/, "").length;
}

export function sameIpv4Subnet(ipA: string, ipB: string): boolean {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const ni of list) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      const bits = maskBits(ni.netmask);
      const a = ipv4ToInt(ipA);
      const b = ipv4ToInt(ipB);
      const n = ipv4ToInt(ni.address);
      const m = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      if ((a & m) === (n & m) && (b & m) === (n & m)) return true;
    }
  }
  return false;
}

function ipv4ToInt(ip: string): number {
  return (
    ip.split(".").reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0
  );
}

/** 与任一本机 LAN 地址同网段 */
export function peerIpSameSubnetAsLocal(peerIp: string): boolean {
  for (const local of getHostLanIps()) {
    if (sameIpv4Subnet(local, peerIp)) return true;
  }
  return false;
}

export function classifyPeerIp(remoteIp: string | null): ReachInfo {
  if (!remoteIp) {
    return {
      reach: "lan",
      sameSubnet: true,
      remoteIp: null,
      linkQuality: 60,
    };
  }
  const reach: PeerReach = isPrivateIpv4(remoteIp) ? "lan" : "internet";
  const sameSubnet =
    reach === "lan" ? peerIpSameSubnetAsLocal(remoteIp) : false;
  return {
    reach,
    sameSubnet,
    remoteIp,
    linkQuality: linkQualityScore(reach, sameSubnet),
  };
}

export function linkQualityScore(
  reach: PeerReach,
  sameSubnet: boolean,
  rttMs?: number,
): number {
  let base =
    reach === "lan"
      ? sameSubnet
        ? 92
        : 75
      : 45;
  if (rttMs != null) {
    if (rttMs < 30) base += 8;
    else if (rttMs < 80) base += 4;
    else if (rttMs > 300) base -= 15;
    else if (rttMs > 150) base -= 8;
  }
  return Math.max(0, Math.min(100, base));
}

export function refineReachWithPeerHosts(
  info: ReachInfo,
  peerHostIps: string[] | undefined,
): ReachInfo {
  if (!peerHostIps?.length) return info;
  const localLan = getHostLanIps();
  let sameSubnet = false;
  let anyPrivate = false;
  for (const h of peerHostIps) {
    if (isPrivateIpv4(h)) anyPrivate = true;
    for (const local of localLan) {
      if (sameIpv4Subnet(local, h)) sameSubnet = true;
    }
  }
  const reach: PeerReach =
    info.reach === "internet" && !anyPrivate
      ? "internet"
      : anyPrivate || info.reach === "lan"
        ? "lan"
        : "internet";
  return {
    ...info,
    reach,
    sameSubnet: reach === "lan" ? sameSubnet || info.sameSubnet : false,
    linkQuality: linkQualityScore(
      reach,
      reach === "lan" ? sameSubnet || info.sameSubnet : false,
      undefined,
    ),
  };
}