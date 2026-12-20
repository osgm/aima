import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "./db.js";
import { TeamService } from "./team-service.js";
import { MissionService } from "./mission-service.js";
import { AimaError } from "./errors.js";

function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aima-team-test-"));
  return { db: openDatabase(dir), dir };
}

describe("TeamService designated Lead", () => {
  it("allows any member to dispatch when mode off", () => {
    const { db } = tempDb();
    const teams = new TeamService(db);
    const team = teams.createTeam("t", { creatorPeerId: "p1" });
    teams.joinTeam(team.id, "p1", "a");
    teams.joinTeam(team.id, "p2", "b");
    assert.equal(teams.canPeerDispatch(team.id, "p2"), true);
  });

  it("restricts dispatch to listed leads when mode on", () => {
    const { db } = tempDb();
    const teams = new TeamService(db);
    const team = teams.createTeam("t", {
      designatedLeadMode: true,
      creatorPeerId: "p1",
    });
    teams.joinTeam(team.id, "p1", "lead");
    teams.joinTeam(team.id, "p2", "mem");
    assert.equal(teams.canPeerDispatch(team.id, "p1"), true);
    assert.equal(teams.canPeerDispatch(team.id, "p2"), false);
    teams.setDispatchPolicy(team.id, "p1", {
      designatedLeadMode: true,
      leadPeerIds: ["p1", "p2"],
    });
    assert.equal(teams.canPeerDispatch(team.id, "p2"), true);
  });

  it("startMission respects team dispatch policy", () => {
    const { db, dir } = tempDb();
    const teams = new TeamService(db);
    const missions = new MissionService(db, dir, teams);
    const node = missions.getOrCreateNodeProfile("mem");
    missions.bindNetworkPeerId("p2", "mem");
    const team = teams.createTeam("t", {
      designatedLeadMode: true,
      creatorPeerId: "p1",
    });
    teams.joinTeam(team.id, "p2", "mem");

    assert.throws(
      () =>
        missions.startMission({
          intent: "x",
          teamId: team.id,
        }),
      (e) => e instanceof AimaError && e.code === "dispatch_forbidden",
    );
  });
});