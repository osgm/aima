/**
 * 将 libp2p 监听地址转为可分享给远端拨号的 multiaddr 列表。
 * 设置 AIMA_PUBLIC_HOST 时把内网/0.0.0.0 替换为公网或局域网入口 IP。
 */
export function resolveAdvertisedLibp2pAddrs(
  listen: string[],
  publicHost?: string,
): string[] {
  const host =
    publicHost?.trim() || process.env.AIMA_PUBLIC_HOST?.trim() || "";
  const out: string[] = [];
  for (const raw of listen) {
    let a = raw;
    if (host) {
      a = a.replace(
        /\/ip4\/(?:0\.0\.0\.0|127\.0\.0\.1|[\d.]+)\//,
        `/ip4/${host}/`,
      );
    }
    if (a.includes("/0.0.0.0/") || a.includes("/127.0.0.1/")) {
      continue;
    }
    out.push(a);
  }
  return out;
}