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
  pickPeerForWorkOrderExcluding,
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
export { HandshakeService, evaluateDispatchHandshake } from "./handshake.js";
export {
  writeWorkOrderResultRecord,
  readWorkOrderResultRecord,
  defaultRecordSpaceRef,
} from "./record-space.js";
export {
  ensureMissionRecordLayout,
  syncRecordSpaceGit,
  commitRecordSpace,
} from "./record-space-git.js";
export { AimaError, isAimaError } from "./errors.js";
export {
  loadOrCreateAtIdentity,
  buildAtAuthCanonical,
  verifyAtAuthSignature,
  type AtIdentitySigner,
  type StoredAtIdentity,
} from "./peer-identity.js";
export {
  parseGithubWebhook,
  verifyGithubSignature,
  type GitHubWebhookResult,
} from "./integrations/github-webhook.js";
export {
  parseGitlabWebhook,
  verifyGitlabToken,
  type GitLabWebhookResult,
} from "./integrations/gitlab-webhook.js";
export type { AimaErrorCode } from "./errors.js";
export { depsSatisfied, hasCycle } from "./mission-service.js";
export {
  compareWorkOrdersForQueue,
  sortWorkOrdersForQueue,
  DEFAULT_WORK_ORDER_PRIORITY,
} from "./work-order-queue.js";

import path from "node:path";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";
import { TeamService } from "./team-service.js";
import { MemberPolicyService } from "./member-policy.js";
import { HandshakeService } from "./handshake.js";

export interface AimaContext {
  db: ReturnType<typeof openDatabase>;
  missions: MissionService;
  teams: TeamService;
  policy: MemberPolicyService;
  handshakes: HandshakeService;
  dataDir: string;
}

export function createAimaCore(options?: { dataDir?: string }): AimaContext {
  const dataDir =
    options?.dataDir ??
    path.join(process.cwd(), ".aima");
  const db = openDatabase(dataDir);
  const teams = new TeamService(db);
  const missions = new MissionService(db, dataDir, teams);
  const policy = new MemberPolicyService(db);
  missions.getOrCreateNodeProfile();
  policy.getPolicy();
  const handshakes = new HandshakeService();
  return { db, missions, teams, policy, handshakes, dataDir };
}