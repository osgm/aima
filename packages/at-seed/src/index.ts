import crypto from "node:crypto";
import { putHubBlob, registerHubSeed } from "@aitama/network";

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