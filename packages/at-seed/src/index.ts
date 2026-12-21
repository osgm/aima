import crypto from "node:crypto";
import {
  getHubBlob,
  locateHubSeed,
  putHubBlob,
  registerHubSeed,
  type HubSeedLocateResult,
} from "@aitama/network";

export type SeedMirrorPolicy = "p2p_only" | "hub_mirror";

export function contentCidSha256(data: Buffer): string {
  const hex = crypto.createHash("sha256").update(data).digest("hex");
  return `sha256:${hex}`;
}

/** 登记种子并按策略可选镜像到 Hub。 */
export async function publishWorkOrderArtifact(options: {
  hubUrl: string;
  peerId: string;
  data: Buffer;
  missionId?: string;
  workOrderId?: string;
  policy?: SeedMirrorPolicy;
}): Promise<{ cid: string; mirrored: boolean }> {
  const cid = contentCidSha256(options.data);
  await registerHubSeed(options.hubUrl, {
    cid,
    size: options.data.length,
    peerId: options.peerId,
    missionId: options.missionId,
    workOrderId: options.workOrderId,
    kind: "artifact",
  });
  const policy = options.policy ?? "hub_mirror";
  let mirrored = false;
  if (policy === "hub_mirror") {
    await putHubBlob(options.hubUrl, cid, options.data);
    mirrored = true;
  }
  return { cid, mirrored };
}

/** 从 Hub 定位并拉取已镜像的工单产物（H2.3 闭环）。 */
export async function fetchWorkOrderArtifact(options: {
  hubUrl: string;
  cid: string;
}): Promise<{
  data: Buffer;
  locate: HubSeedLocateResult;
}> {
  const locate = await locateHubSeed(options.hubUrl, options.cid);
  if (!locate.hubHasBlob) {
    throw new Error(
      `[blob_not_on_hub] no mirrored blob for cid ${options.cid}`,
    );
  }
  const data = await getHubBlob(options.hubUrl, options.cid);
  return { data, locate };
}