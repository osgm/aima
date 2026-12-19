/** 派发时的网络策略（Lead 侧） */
export interface DispatchNetworkOptions {
  /**
   * 是否允许把工单派给「互联网」可达节点。
   * 默认 false：仅局域网（含同网段优先）；true 时局域网无法满足再按 linkQuality 选广域节点。
   */
  enableInternet: boolean;
}

export const DEFAULT_DISPATCH_NETWORK: DispatchNetworkOptions = {
  enableInternet: false,
};

export function resolveDispatchNetwork(
  patch?: Partial<DispatchNetworkOptions>,
  policyDefault?: boolean,
): DispatchNetworkOptions {
  const enableInternet =
    patch?.enableInternet ??
    policyDefault ??
    DEFAULT_DISPATCH_NETWORK.enableInternet;
  return { enableInternet };
}