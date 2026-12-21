import crypto from "node:crypto";

export type GitLabWebhookResult =
  | { handled: false; reason: string }
  | {
      handled: true;
      suggestedMission: {
        intent: string;
        title: string;
        externalRef: string;
      };
    };

/** GitLab Project Webhook 常用 `X-Gitlab-Token` 与 Hub 密钥比对。 */
export function verifyGitlabToken(
  secret: string,
  tokenHeader: string | undefined,
): boolean {
  if (!secret.trim()) return true;
  if (!tokenHeader?.trim()) return false;
  const expected = secret.trim();
  const got = tokenHeader.trim();
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "utf8"),
      Buffer.from(got, "utf8"),
    );
  } catch {
    return expected === got;
  }
}

export function parseGitlabWebhook(rawBody: string): GitLabWebhookResult {
  let payload: {
    object_kind?: string;
    object_attributes?: {
      title?: string;
      url?: string;
      action?: string;
      iid?: number;
    };
    project?: { path_with_namespace?: string };
  };
  try {
    payload = JSON.parse(rawBody) as typeof payload;
  } catch {
    return { handled: false, reason: "invalid_json" };
  }
  if (payload.object_kind !== "issue") {
    return { handled: false, reason: "not_issue_event" };
  }
  const action = payload.object_attributes?.action;
  if (action && action !== "open" && action !== "reopen") {
    return { handled: false, reason: `issue_action_${action}` };
  }
  const title = payload.object_attributes?.title;
  if (!title?.trim()) {
    return { handled: false, reason: "missing_title" };
  }
  const project = payload.project?.path_with_namespace ?? "gitlab";
  const url = payload.object_attributes?.url ?? "";
  const iid = payload.object_attributes?.iid;
  return {
    handled: true,
    suggestedMission: {
      title: `[GitLab] ${title}`,
      intent: `处理 GitLab Issue：${title}（${project}）\n${url}`,
      externalRef: url || `${project}#${iid ?? ""}`,
    },
  };
}