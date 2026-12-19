export * from "./types.js";
export { openDatabase } from "./db.js";
export { MissionService } from "./mission-service.js";

import path from "node:path";
import { openDatabase } from "./db.js";
import { MissionService } from "./mission-service.js";

export function createAimaCore(options?: { dataDir?: string }): {
  db: ReturnType<typeof openDatabase>;
  missions: MissionService;
  dataDir: string;
} {
  const dataDir =
    options?.dataDir ??
    path.join(process.cwd(), ".aima");
  const db = openDatabase(dataDir);
  const missions = new MissionService(db);
  missions.getOrCreateNodeProfile();
  return { db, missions, dataDir };
}