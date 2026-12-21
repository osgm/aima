import fs from "node:fs";
import { locateHubSeed } from "@aitama/network";
import {
  fetchWorkOrderArtifact,
  publishWorkOrderArtifact,
  type SeedMirrorPolicy,
} from "@aitama/seed";

export function resolveHubUrl(
  hubUrl: string | undefined,
  fallback: string | undefined,
): string {
  const url = hubUrl?.trim() || fallback?.trim();
  if (!url) {
    throw new Error("hubUrl or AIMA_HUB_URL required");
  }
  return url;
}

export async function publishSeedFromFile(options: {
  hubUrl: string;
  peerId: string;
  filePath: string;
  missionId?: string;
  workOrderId?: string;
  mirrorPolicy?: SeedMirrorPolicy;
}): Promise<{ cid: string; mirrored: boolean; bytes: number }> {
  const data = fs.readFileSync(options.filePath);
  const out = await publishWorkOrderArtifact({
    hubUrl: options.hubUrl,
    peerId: options.peerId,
    data,
    missionId: options.missionId,
    workOrderId: options.workOrderId,
    policy: options.mirrorPolicy,
  });
  return { ...out, bytes: data.length };
}

export async function locateSeedOnHub(hubUrl: string, cid: string) {
  return locateHubSeed(hubUrl, cid);
}

export async function fetchSeedFromHub(hubUrl: string, cid: string) {
  const { data, locate } = await fetchWorkOrderArtifact({ hubUrl, cid });
  return {
    locate,
    bytes: data.length,
    base64: data.toString("base64"),
  };
}