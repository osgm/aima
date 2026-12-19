import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Mission, WorkOrder } from "./types.js";
import { missionRoot } from "./record-space.js";

function git(args: string[], cwd: string): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function hasGitRepo(dir: string): boolean {
  return fs.existsSync(path.join(dir, ".git"));
}

/** 初始化 Mission 记录目录与本地 Git 仓 */
export function ensureMissionRecordLayout(
  dataDir: string,
  mission: Mission,
): string {
  const root = missionRoot(dataDir, mission.id);
  fs.mkdirSync(path.join(root, "results"), { recursive: true });
  fs.mkdirSync(path.join(root, "plan"), { recursive: true });
  fs.mkdirSync(path.join(root, "handshakes"), { recursive: true });
  const missionJson = path.join(root, "mission.json");
  if (!fs.existsSync(missionJson)) {
    fs.writeFileSync(
      missionJson,
      JSON.stringify(
        {
          id: mission.id,
          title: mission.title,
          intent: mission.intent,
          acceptance: mission.acceptance,
          leadPeerId: mission.leadPeerId,
          planVersion: mission.planVersion,
          repoRef: mission.repoRef,
          recordSpaceRef: mission.recordSpaceRef,
          updatedAt: mission.updatedAt,
        },
        null,
        2,
      ),
      "utf8",
    );
  }
  if (!hasGitRepo(root)) {
    try {
      git(["init"], root);
      git(["config", "user.email", "aima@local"], root);
      git(["config", "user.name", "aima"], root);
      git(["add", "-A"], root);
      git(["commit", "-m", "aima: init mission record space"], root);
    } catch {
      /* git 未安装时仍可用文件系统记录 */
    }
  }
  return root;
}

export function writePlanSnapshot(
  dataDir: string,
  mission: Mission,
  workOrders: WorkOrder[],
): void {
  ensureMissionRecordLayout(dataDir, mission);
  const root = missionRoot(dataDir, mission.id);
  const file = path.join(root, "plan", `v${mission.planVersion}`, "dag.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify(
      {
        missionId: mission.id,
        planVersion: mission.planVersion,
        workOrders,
        writtenAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );
  commitRecordSpace(dataDir, mission.id, `aima: plan v${mission.planVersion}`);
}

export function commitRecordSpace(
  dataDir: string,
  missionId: string,
  message: string,
): string | null {
  const root = missionRoot(dataDir, missionId);
  if (!hasGitRepo(root)) return null;
  try {
    git(["add", "-A"], root);
    const status = git(["status", "--porcelain"], root);
    if (!status) return git(["rev-parse", "HEAD"], root);
    git(["commit", "-m", message], root);
    return git(["rev-parse", "HEAD"], root);
  } catch {
    return null;
  }
}

export type RecordSpaceGitSyncResult = {
  pulled: boolean;
  pushed: boolean;
  commit: string | null;
  error?: string;
};

export function syncRecordSpaceGit(
  dataDir: string,
  mission: Mission,
): RecordSpaceGitSyncResult {
  const root = missionRoot(dataDir, mission.id);
  ensureMissionRecordLayout(dataDir, mission);
  const remote = mission.recordSpaceGitRemote?.trim();
  if (!remote || !hasGitRepo(root)) {
    return {
      pulled: false,
      pushed: false,
      commit: commitRecordSpace(dataDir, mission.id, "aima: sync noop"),
    };
  }
  try {
    try {
      git(["remote", "get-url", "origin"], root);
    } catch {
      git(["remote", "add", "origin", remote], root);
    }
    let pulled = false;
    let pushed = false;
    try {
      git(["pull", "--rebase", "origin", "main"], root);
      pulled = true;
    } catch {
      try {
        git(["pull", "--rebase", "origin", "master"], root);
        pulled = true;
      } catch {
        /* first push */
      }
    }
    try {
      git(["push", "-u", "origin", "HEAD:main"], root);
      pushed = true;
    } catch {
      try {
        git(["push", "-u", "origin", "HEAD:master"], root);
        pushed = true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return {
          pulled,
          pushed: false,
          commit: git(["rev-parse", "HEAD"], root),
          error: msg,
        };
      }
    }
    return {
      pulled,
      pushed,
      commit: git(["rev-parse", "HEAD"], root),
    };
  } catch (e) {
    return {
      pulled: false,
      pushed: false,
      commit: null,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}