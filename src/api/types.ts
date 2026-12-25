// The JSON the backend sends and takes, exactly as its Go structs define it
// (api/internal/ in the Event-Management-System repo). The rest of the app uses the
// friendlier shapes in src/types/, so only src/api/ and the mock should import these.

export type EventStatus = "draft" | "posted" | "cancelled";
export type Role = "member" | "eboard" | "owner";

export type ApiHost = { id: number; name: string; thumbnailUrl?: string };

export type ApiEvent = {
  id: number;
  authorId: string | null;
  thumbnailId?: string;
  thumbnailUrl?: string;
  altText?: string;
  title: string;
  /** Null only on drafts. */
  location: string | null;
  rsvpLink: string | null;
  status: EventStatus;
  /** UTC, such as "2026-09-15T21:00:00Z". */
  startDate: string;
  endDate: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
  description: string | null;
  /** Photos, without the flyer. */
  imageCount: number;
  owners: { owner: ApiHost | null; associates: ApiHost[] };
};

/** One event on its own also has links to its photos. */
export type ApiEventDetail = ApiEvent & { images: string[] };

export type ApiClub = {
  id: number;
  name: string;
  thumbnailUrl?: string;
  description: string | null;
  tags: string[];
  memberCount: number;
  verified: boolean;
};

export type ApiClubDetail = ApiClub & { website_url: string | null };

/** GET /me/clubs leaves out the description, topics and member count. */
export type ApiMyClub = { id: number; name: string; thumbnailUrl?: string; verified: boolean; role: Role };

export type EventListParams = {
  when?: "upcoming" | "past";
  /** 1 to 100. The API's default is 50. */
  limit?: number;
  /** Starts at 0. */
  page?: number;
};

/** The body of POST /clubs/{clubId}/events. Dates need an offset, such as a trailing Z. */
export type NewEventBody = {
  event: {
    title: string;
    location?: string | null;
    rsvpLink?: string | null;
    startDate: string;
    endDate: string;
    timezone?: string;
  };
  description?: string | null;
  /** The API's default is "draft". */
  status?: "draft" | "posted";
};

/** The body of PATCH /auth/events/{eventId}. Fields that are left out stay as they are. */
export type EventChanges = {
  event?: Partial<NewEventBody["event"]>;
  description?: string | null;
  /** A draft can be posted, a posted event cancelled, and a cancelled one posted again. */
  status?: EventStatus;
};

/** What the API answers when asked for a link to upload an image. The link works for a minute. */
export type UploadLink = { uploadUrl: string; imageId: string; objectKey: string };

export type NewClubBody = {
  club: { name: string; description?: string | null };
  /** Up to three topic keys, in lowercase. */
  tags?: string[];
};
