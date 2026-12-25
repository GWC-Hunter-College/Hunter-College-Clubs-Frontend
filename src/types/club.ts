import type { ApiClub, ApiClubDetail, ApiMyClub, Role } from "../api/types";

export type Club = {
  id: number;
  name: string;
  logo?: string;
  /** The viewer's role. Only on clubs from GET /me/clubs. */
  role?: Role;
  description: string;
  /** Topic keys in lowercase, such as "women in stem". The chips show them in capitals. */
  tags: string[];
  /** Not on clubs from GET /me/clubs. */
  memberCount?: number;
  verified: boolean;
  website?: string;
};

export const toClub = (club: ApiClub): Club => ({
  id: club.id,
  name: club.name,
  logo: club.thumbnailUrl,
  description: club.description ?? "",
  tags: club.tags,
  memberCount: club.memberCount,
  verified: club.verified,
});

export const toClubDetail = (club: ApiClubDetail): Club => ({ ...toClub(club), website: club.website_url ?? undefined });

export const toMyClub = (club: ApiMyClub): Club => ({
  id: club.id,
  name: club.name,
  logo: club.thumbnailUrl,
  role: club.role,
  description: "",
  tags: [],
  verified: club.verified,
});
