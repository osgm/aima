export type HubWssEvent =
  | {
      type: "mission.updated";
      teamId: string;
      missionId: string;
      planVersion: number;
      etag: string;
    }
  | { type: "peer.joined"; teamId: string; peerId: string }
  | { type: "signal.ready"; teamId: string };