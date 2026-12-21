export function gossipEnabledFromEnv(): boolean {
  const raw = process.env.AIMA_GOSSIP?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}