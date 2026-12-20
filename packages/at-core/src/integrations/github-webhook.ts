import crypto from "node:crypto";

export type GitHubWebhookResult =
  | { handled: false; reason: string }
  | {
      handled: true;
      suggestedMission: {
        intent: string;
        title: string;
        externalRef: string;
      };
    };

export function verifyGithubSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
): boolean {
  if (!secret.trim()) return true;
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const got = signatureHeader.slice(7);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "utf8"),
      Buffer.from(got, "utf8"),
    );
  } catch {
    return false;
  }
}

export function parseGithubWebhook(rawBody: string): GitHubWebhookResult {
  let payload: {
    action?: string;
    issue?: { title?: string; html_url?: string; number?: number };
    repository?: { full_name?: string };
  };
  try {
    payload = JSON.parse(rawBody) as typeof payload;
  } catch {
    return { handled: false, reason: "invalid_json" };
  }
  if (!payload.issue?.title) {
    return { handled: false, reason: "not_issue_event" };
  }
  const repo = payload.repository?.full_name ?? "github";
  const title = payload.issue.title;
  const url = payload.issue.html_url ?? "";
  return {
    handled: true,
    suggestedMission: {
      title: `[GitHub] ${title}`,
      intent: `处理 GitHub Issue：${title}（${repo}）\n${url}`,
      externalRef: url || `${repo}#${payload.issue.number ?? ""}`,
    },
  };
}