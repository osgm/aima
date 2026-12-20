import type { AimaNetwork } from "@aitama/network";

export function p2pE2eSkipped(): boolean {
  const v = process.env.AIMA_SKIP_P2P_E2E?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export function p2pE2eTimeoutMs(): number {
  const raw = process.env.AIMA_P2P_E2E_TIMEOUT_MS?.trim();
  const n = raw ? Number(raw) : NaN;
  if (Number.isFinite(n) && n > 0) return n;
  return 30_000;
}

export async function waitFor(
  label: string,
  fn: () => boolean,
  ms: number,
  step = 200,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, step));
  }
  throw new Error(`timeout: ${label} (${ms}ms)`);
}

/** mDNS 优先；超时后对 member 监听地址做本机直拨（CI 更稳）。 */
export async function ensureLeadConnectedToMember(
  leadNet: AimaNetwork,
  memberNet: AimaNetwork,
  memberPeerId: string,
  timeoutMs = p2pE2eTimeoutMs(),
): Promise<"mdns" | "dial"> {
  const connected = () =>
    leadNet
      .listPeers()
      .some((p) => p.peerId === memberPeerId && p.connected);

  try {
    await waitFor("mDNS peer connection", connected, timeoutMs);
    return "mdns";
  } catch {
    const addrs = memberNet.getListenAddresses();
    if (!addrs.length) {
      throw new Error(
        `mDNS failed and member has no listen addresses (peers=${JSON.stringify(leadNet.listPeers())})`,
      );
    }
    await leadNet.connectToPeerListen(memberPeerId, addrs);
    await waitFor("direct dial peer connection", connected, 15_000);
    return "dial";
  }
}