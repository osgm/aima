import fs from "node:fs";
import path from "node:path";
import type { WorkOrderResultPacket } from "./types.js";

export function missionRoot(dataDir: string, missionId: string): string {
  return path.join(dataDir, "missions", missionId);
}

export function resultFilePath(
  dataDir: string,
  missionId: string,
  workOrderId: string,
): string {
  return path.join(
    missionRoot(dataDir, missionId),
    "results",
    workOrderId,
    "result.json",
  );
}

export function defaultRecordSpaceRef(
  missionId: string,
  workOrderId: string,
): string {
  return `aima://missions/${missionId}/results/${workOrderId}`;
}

export function writeWorkOrderResultRecord(
  dataDir: string,
  packet: WorkOrderResultPacket & { writtenAt?: string },
): string {
  const filePath = resultFilePath(
    dataDir,
    packet.missionId,
    packet.workOrderId,
  );
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const body = {
    ...packet,
    writtenAt: packet.writtenAt ?? new Date().toISOString(),
  };
  fs.writeFileSync(filePath, JSON.stringify(body, null, 2), "utf8");
  return filePath;
}

export function readWorkOrderResultRecord(
  dataDir: string,
  missionId: string,
  workOrderId: string,
): (WorkOrderResultPacket & { writtenAt?: string }) | null {
  const filePath = resultFilePath(dataDir, missionId, workOrderId);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as WorkOrderResultPacket & {
    writtenAt?: string;
  };
}