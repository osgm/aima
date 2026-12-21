import type { AimaContext } from "@aitama/core";
import {
  parseGithubWebhook,
  parseGitlabWebhook,
  verifyGithubSignature,
  verifyGitlabToken,
  type GitHubWebhookResult,
} from "@aitama/core";
import type { AimaNetwork } from "@aitama/network";
import {
  ackHubIntegrationInbox,
  pullHubIntegrationInbox,
} from "@aitama/network";
import {
  buildHubMissionSnapshot,
  publishMissionToHub,
} from "./hub-bridge.js";
import { startHubWssWatch } from "./hub-wss-manager.js";
import { fanoutMissionSummaryFromSnapshot } from "./mission-fanout.js";
import { loadRuntimeConfig } from "./runtime-config.js";

type IntegrationMissionSuggestion = Extract<
  GitHubWebhookResult,
  { handled: true }
>["suggestedMission"];

export function startMissionFromIntegrationSuggestion(
  ctx: AimaContext,
  suggestion: IntegrationMissionSuggestion,
  options?: {
    teamId?: string | null;
    hubTeamId?: string | null;
  },
) {
  const mission = ctx.missions.startMission({
    intent: suggestion.intent,
    title: suggestion.title,
    repoRef: suggestion.externalRef,
    teamId: options?.teamId ?? options?.hubTeamId ?? null,
  });
  return mission;
}

export async function ingestGithubWebhookBody(
  ctx: AimaContext,
  network: AimaNetwork | null,
  rawBody: string,
  options?: {
    signature?: string;
    secret?: string;
    teamId?: string;
    hubTeamId?: string;
    publishHub?: boolean;
    startWssWatch?: boolean;
  },
): Promise<
  | { started: false; reason: string }
  | { started: true; missionId: string; published?: boolean }
> {
  const secret =
    options?.secret?.trim() ?? process.env.AIMA_GITHUB_WEBHOOK_SECRET?.trim() ?? "";
  if (
    secret &&
    !verifyGithubSignature(secret, rawBody, options?.signature)
  ) {
    return { started: false, reason: "bad_signature" };
  }
  const parsed = parseGithubWebhook(rawBody);
  if (!parsed.handled) {
    return { started: false, reason: parsed.reason };
  }
  const mission = startMissionFromIntegrationSuggestion(
    ctx,
    parsed.suggestedMission,
    {
      teamId: options?.teamId,
      hubTeamId: options?.hubTeamId,
    },
  );
  let published = false;
  if (options?.publishHub !== false) {
    const pub = await publishMissionToHub(ctx, mission.id, network);
    published = pub.published;
    const snap = buildHubMissionSnapshot(ctx, mission.id);
    if (snap && network?.isRunning()) {
      await fanoutMissionSummaryFromSnapshot(network, snap);
    }
  }
  const hubTeamId =
    options?.hubTeamId?.trim() ||
    process.env.AIMA_HUB_WSS_TEAM_ID?.trim() ||
    loadRuntimeHubTeamId(ctx.dataDir);
  if (options?.startWssWatch !== false && hubTeamId) {
    const hubUrl =
      network?.getHubUrl() ?? process.env.AIMA_HUB_URL?.trim();
    if (hubUrl) {
      startHubWssWatch({ ctx, hubUrl, teamId: hubTeamId });
    }
  }
  return { started: true, missionId: mission.id, published };
}

export async function ingestGitlabWebhookBody(
  ctx: AimaContext,
  network: AimaNetwork | null,
  rawBody: string,
  options?: {
    token?: string;
    secret?: string;
    teamId?: string;
    hubTeamId?: string;
    publishHub?: boolean;
    startWssWatch?: boolean;
  },
): Promise<
  | { started: false; reason: string }
  | { started: true; missionId: string; published?: boolean }
> {
  const secret =
    options?.secret?.trim() ??
    process.env.AIMA_GITLAB_WEBHOOK_SECRET?.trim() ??
    "";
  const tokenHeader = options?.token?.trim();
  if (secret && !verifyGitlabToken(secret, tokenHeader)) {
    return { started: false, reason: "bad_token" };
  }
  const parsed = parseGitlabWebhook(rawBody);
  if (!parsed.handled) {
    return { started: false, reason: parsed.reason };
  }
  const mission = startMissionFromIntegrationSuggestion(
    ctx,
    parsed.suggestedMission,
    {
      teamId: options?.teamId,
      hubTeamId: options?.hubTeamId,
    },
  );
  let published = false;
  if (options?.publishHub !== false) {
    const pub = await publishMissionToHub(ctx, mission.id, network);
    published = pub.published;
    const snap = buildHubMissionSnapshot(ctx, mission.id);
    if (snap && network?.isRunning()) {
      await fanoutMissionSummaryFromSnapshot(network, snap);
    }
  }
  const hubTeamId =
    options?.hubTeamId?.trim() ||
    process.env.AIMA_HUB_WSS_TEAM_ID?.trim() ||
    loadRuntimeHubTeamId(ctx.dataDir);
  if (options?.startWssWatch !== false && hubTeamId) {
    const hubUrl =
      network?.getHubUrl() ?? process.env.AIMA_HUB_URL?.trim();
    if (hubUrl) {
      startHubWssWatch({ ctx, hubUrl, teamId: hubTeamId });
    }
  }
  return { started: true, missionId: mission.id, published };
}

/** @deprecated 使用 startMissionFromIntegrationSuggestion */
export const startMissionFromGithubSuggestion = startMissionFromIntegrationSuggestion;

function loadRuntimeHubTeamId(dataDir: string): string | undefined {
  return loadRuntimeConfig(dataDir).hubTeamId?.trim();
}

export async function pullIntegrationsAndStart(
  ctx: AimaContext,
  network: AimaNetwork | null,
  hubUrl?: string,
): Promise<{ started: string[]; skipped: string[] }> {
  const url =
    hubUrl ?? network?.getHubUrl() ?? process.env.AIMA_HUB_URL?.trim();
  if (!url) throw new Error("hubUrl required");
  const items = await pullHubIntegrationInbox(url, 20);
  const started: string[] = [];
  const skipped: string[] = [];
  const ackIds: string[] = [];
  for (const item of items) {
    if (
      (item.source !== "github" && item.source !== "gitlab") ||
      !item.suggestedMission
    ) {
      skipped.push(item.id);
      continue;
    }
    const mission = startMissionFromIntegrationSuggestion(ctx, item.suggestedMission, {
      hubTeamId: loadRuntimeHubTeamId(ctx.dataDir),
    });
    await publishMissionToHub(ctx, mission.id, network);
    const snap = buildHubMissionSnapshot(ctx, mission.id);
    if (snap && network?.isRunning()) {
      await fanoutMissionSummaryFromSnapshot(network, snap);
    }
    started.push(mission.id);
    ackIds.push(item.id);
  }
  if (ackIds.length) {
    await ackHubIntegrationInbox(url, ackIds);
  }
  return { started, skipped };
}