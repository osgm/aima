export * from "./types.js";
export { openDatabase } from "./db.js";
export { MissionService } from "./mission-service.js";
export { TeamService } from "./team-service.js";
export type { Team, TeamMember } from "./team-service.js";
export { MemberPolicyService } from "./member-policy.js";
export type { MemberPolicy, AcceptMode } from "./member-policy.js";
export {
  planAutoDispatch,
  pickPeerForWorkOrder,
  scorePeerForWorkOrder,
  assertDispatchAllowed,
} from "./scheduler.js";
export type { SchedulerPeer, DispatchChoice, PeerReach } from "./scheduler.js";
export {
  DEFAULT_DISPATCH_NETWORK,
  resolveDispatchNetwork,
} from "./dispatch-options.js";
export type { DispatchNetworkOptions } from "./dispatch-options.js";
export { schedulerPeerFromSnapshot } from "./scheduler-peer.js";

import path from "node:path";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";
import { TeamService } from "./team-service.js";
import { MemberPolicyService } from "./member-policy.js";

export interface AimaContext {
  db: ReturnType<typeof openDatabase>;
  missions: MissionService;
  teams: TeamService;
  policy: MemberPolicyService;
  dataDir: string;
}

export function createAimaCore(options?: { dataDir?: string }): AimaContext {
  const dataDir =
    options?.dataDir ??
    path.join(process.cwd(), ".aima");
  const db = openDatabase(dataDir);
  const missions = new MissionService(db);
  const teams = new TeamService(db);
  const policy = new MemberPolicyService(db);
  missions.getOrCreateNodeProfile();
  policy.getPolicy();
  return { db, missions, teams, policy, dataDir };
}