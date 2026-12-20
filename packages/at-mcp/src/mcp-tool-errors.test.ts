import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AimaError } from "@aitama/core";
import { rethrowForMcp, runTool } from "./mcp-tool-errors.js";

describe("mcp-tool-errors", () => {
  it("formats AimaError with code prefix", () => {
    assert.throws(
      () =>
        rethrowForMcp(new AimaError("lead_only", "Only Lead can dispatch")),
      (e: Error) => {
        assert.match(e.message, /^\[lead_only\]/);
        return true;
      },
    );
  });

  it("maps legacy message patterns", () => {
    assert.throws(
      () => rethrowForMcp(new Error("Network not started; call at_join_network")),
      (e: Error) => {
        assert.match(e.message, /^\[network_not_started\]/);
        return true;
      },
    );
  });

  it("runTool propagates formatted errors", async () => {
    await assert.rejects(
      () =>
        runTool(async () => {
          throw new AimaError("plan_invalid", "dependency cycle");
        }),
      (e: Error) => {
        assert.match(e.message, /^\[plan_invalid\]/);
        return true;
      },
    );
  });
});