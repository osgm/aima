import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseGitlabWebhook,
  verifyGitlabToken,
} from "./gitlab-webhook.js";

describe("gitlab-webhook", () => {
  it("parses issue hook", () => {
    const r = parseGitlabWebhook(
      JSON.stringify({
        object_kind: "issue",
        object_attributes: {
          title: "Bug",
          url: "https://gitlab.example/g/p/-/issues/1",
          action: "open",
          iid: 1,
        },
        project: { path_with_namespace: "g/p" },
      }),
    );
    assert.equal(r.handled, true);
    if (r.handled) {
      assert.match(r.suggestedMission.title, /GitLab/);
    }
  });

  it("verifies token", () => {
    assert.equal(verifyGitlabToken("sec", "sec"), true);
    assert.equal(verifyGitlabToken("sec", "wrong"), false);
    assert.equal(verifyGitlabToken("", "anything"), true);
  });
});