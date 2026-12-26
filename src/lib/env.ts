export function stripOuterQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

export function readCleanEnv(name: string, fallback = ""): string {
  const raw = process.env[name];
  if (typeof raw !== "string") {
    return fallback;
  }
  const cleaned = stripOuterQuotes(raw);
  return cleaned.length > 0 ? cleaned : fallback;
}
