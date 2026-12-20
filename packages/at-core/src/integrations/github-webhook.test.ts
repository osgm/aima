import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseGithubWebhook } from "./github-webhook.js";

describe("github-webhook", () => {
  it("parses issue opened payload", () => {
    const r = parseGithubWebhook(
      JSON.stringify({
        issue: { title: "Fix", html_url: "https://gh/i/1" },
        repository: { full_name: "a/b" },
      }),
    );
    assert.equal(r.handled, true);
    if (r.handled) {
      assert.match(r.suggestedMission.title, /GitHub/);
    }
  });
});