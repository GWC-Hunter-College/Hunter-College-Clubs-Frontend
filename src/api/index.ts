import { toClub, toClubDetail, toMyClub } from "../types/club";
import type { Club } from "../types/club";
import { toEvent, toEventDetail } from "../types/events";
import type { Event } from "../types/events";
import { putFile, request } from "./client";
import type {
  ApiClub,
  ApiClubDetail,
  ApiEvent,
  ApiEventDetail,
  ApiMyClub,
  EventChanges,
  EventListParams,
  NewClubBody,
  NewEventBody,
  UploadLink,
} from "./types";

export { ApiError, toApiError } from "./client";
export type { FieldError } from "./client";
export type * from "./types";

const MAX_LIMIT = 100;

function query(params: EventListParams) {
  const search = new URLSearchParams();
  // The API refuses empty parameters, so unset ones are left out.
  for (const [name, value] of Object.entries(params)) if (value !== undefined) search.set(name, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

/** Reads every page of a list. Pages have no total, so a page that isn't full is the last one. */
export async function everyPage<T>(load: (page: { limit: number; page: number }) => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; ; page++) {
    const items = await load({ limit: MAX_LIMIT, page });
    all.push(...items);
    if (items.length < MAX_LIMIT) return all;
  }
}

/**
 * Every call the site makes to the backend. `getToken` is asked for the access token at the
 * moment of each signed-in call, so a renewed token is picked up by itself.
 */
export function createApi(getToken: () => string | null) {
  const events = async (path: string, params: EventListParams, token?: string | null): Promise<Event[]> =>
    (await request<{ events: ApiEvent[] }>(`${path}${query(params)}`, { token })).events.map(toEvent);

  /** Asks for a link, sends the file there, and tells the API it has arrived. */
  const uploadImage = async <T>(linkPath: string, confirmPath: string, file: File, altText?: string): Promise<T> => {
    const about = { filename: file.name, mimetype: file.type };
    const { uploadUrl, imageId, objectKey } = await request<UploadLink>(linkPath, { method: "POST", body: about, token: getToken() });
    await putFile(uploadUrl, file);
    return request<T>(confirmPath, { method: "POST", body: { ...about, imageId, objectKey, ...(altText && { altText }) }, token: getToken() });
  };

  return {
    // Public
    listEvents: (params: EventListParams = {}) => events("/events", params),
    getEvent: async (eventId: string | number): Promise<Event> =>
      toEventDetail((await request<{ event: ApiEventDetail }>(`/events/${eventId}`)).event),
    /** Verified clubs only, which is what the API lists by default. */
    listClubs: async (): Promise<Club[]> => (await request<{ clubs: ApiClub[] }>("/clubs")).clubs.map(toClub),
    getClub: async (clubId: string | number): Promise<Club> =>
      toClubDetail((await request<{ club: ApiClubDetail }>(`/clubs/${clubId}`)).club),
    listClubEvents: (clubId: string | number, params: EventListParams = {}) => events(`/clubs/${clubId}/events`, params),

    // Signed in
    listMyClubs: async (): Promise<Club[]> =>
      (await request<{ clubs: ApiMyClub[] }>("/me/clubs", { token: getToken() })).clubs.map(toMyClub),
    listMyEvents: (params: EventListParams = {}) => events("/me/events", params, getToken()),
    joinClub: (clubId: number) =>
      request<{ clubId: number; joined: true }>(`/clubs/${clubId}/members/me`, { method: "POST", token: getToken() }),
    leaveClub: (clubId: number) =>
      request<{ clubId: number; left: true }>(`/clubs/${clubId}/members/me`, { method: "DELETE", token: getToken() }),
    createClub: (body: NewClubBody) => request<{ clubId: number }>("/clubs", { method: "POST", body, token: getToken() }),

    // For a club's e-board and owners
    /** Most recently changed first. Includes drafts the club co-hosts. */
    listClubDrafts: (clubId: string | number, params: Omit<EventListParams, "when"> = {}) =>
      events(`/clubs/${clubId}/events/drafts`, params, getToken()),
    createEvent: (clubId: string | number, body: NewEventBody) =>
      request<{ eventId: number }>(`/clubs/${clubId}/events`, { method: "POST", body, token: getToken() }),
    /** Like getEvent, but for the event's managers, so drafts too. */
    getManagedEvent: async (eventId: string | number): Promise<Event> =>
      toEventDetail((await request<{ event: ApiEventDetail }>(`/auth/events/${eventId}`, { token: getToken() })).event),
    updateEvent: async (eventId: string | number, body: EventChanges): Promise<Event> =>
      toEventDetail((await request<{ event: ApiEventDetail }>(`/auth/events/${eventId}`, { method: "PATCH", body, token: getToken() })).event),
    /** `clubId` is any one of the event's clubs. The alt text can only be set together with a flyer. */
    uploadFlyer: (clubId: number, eventId: number, file: File, altText?: string) =>
      uploadImage<{ eventId: number; thumbnailUrl: string }>(
        `/auth/events/${eventId}/thumbnails`,
        `/clubs/${clubId}/events/${eventId}/thumbnails/confirm`,
        file,
        altText,
      ),
    uploadLogo: (clubId: number, file: File) =>
      uploadImage<{ clubId: number; thumbnailUrl: string }>(`/clubs/${clubId}/thumbnails`, `/clubs/${clubId}/thumbnails/confirm`, file),
  };
}

export type Api = ReturnType<typeof createApi>;
