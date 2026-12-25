// src/types/clubs.ts
export type Club = {
  id: number;
  name: string;
  logo?: string;
  role?: "member" | "eboard" | "owner";
  description: string;
  tags: string[];
  memberCount?: number;
};

const normalizeRole = (v: unknown): Club["role"] => {
  const s = String(v ?? "").toLowerCase();
  return s === "member" || s === "eboard" || s === "owner" ? (s as Club["role"]) : undefined;
};

export const fromJsonClub = (input: unknown): Club | null => {
  if (!input || typeof input !== "object") return null;
  const v = input as Record<string, unknown>;

  const id = Number(v.id);
  const name = typeof v.name === "string" ? v.name : (typeof v.title === "string" ? v.title : "");

  if (!Number.isFinite(id) || !name) return null;

  const logo = [v.logo, v.thumbnailUrl, v.image].find((src): src is string => typeof src === "string");

  return {
    id,
    name,
    logo,
    role: normalizeRole(v.role),
    description: typeof v.description === "string" ? v.description : "",
    tags: Array.isArray(v.tags) ? v.tags.filter((t: unknown) => typeof t === "string") : [],
    memberCount: typeof v.memberCount === "number" ? v.memberCount : undefined,
  };
};

// Accepts: an array, or an envelope { clubs: [...] }
export const fromJsonClubs = (input: unknown): Club[] => {
  const envelope = (input as { clubs?: unknown } | null)?.clubs;
  const arr: unknown[] = Array.isArray(input) ? input : Array.isArray(envelope) ? envelope : [];
  return arr.map(fromJsonClub).filter((club): club is Club => club !== null);
};
