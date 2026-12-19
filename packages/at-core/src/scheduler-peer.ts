import type { SchedulerPeer } from "./scheduler.js";

/** 将网络层已归一化的节点快照转为调度输入 */
export function schedulerPeerFromSnapshot(
  snap: {
    peerId: string;
    displayName: string;
    roles: SchedulerPeer["roles"];
    tags: string[];
    teamIds: string[];
    online: boolean;
    maxConcurrent?: number;
    activeCount?: number;
    tokenRemaining?: number;
    acceptWorkOrders?: "manual" | "auto";
    reach?: "lan" | "internet";
    sameSubnet?: boolean;
    linkQuality?: number;
  },
): SchedulerPeer {
  return {
    peerId: snap.peerId,
    displayName: snap.displayName,
    roles: snap.roles,
    tags: snap.tags,
    teamIds: snap.teamIds,
    online: snap.online,
    maxConcurrent: snap.maxConcurrent ?? 1,
    activeCount: snap.activeCount ?? 0,
    tokenRemaining: snap.tokenRemaining ?? 100_000,
    acceptWorkOrders: snap.acceptWorkOrders ?? "manual",
    reach: snap.reach ?? "lan",
    sameSubnet: snap.sameSubnet ?? false,
    linkQuality: snap.linkQuality ?? 70,
  };
}