import type { ApiEvent, ApiEventDetail, ApiHost, EventStatus } from "../api/types";

/** A club as an event shows it. */
export type Host = { id: number; name: string; logo?: string };

export type Event = {
  id: number;
  title: string;
  /** Empty only on a draft that has none yet. */
  location: string;
  start: string; // ISO, UTC
  end: string; // ISO, UTC
  timezone: string; // IANA name
  status: EventStatus;
  description?: string;
  rsvpLink?: string;
  flyer?: string;
  altText?: string;
  /** Photos after the flyer. Only on an event loaded by itself: lists have just the count. */
  images: string[];
  imageCount: number;
  owner?: Host;
  associates: Host[];
};

const toHost = (host: ApiHost): Host => ({ id: host.id, name: host.name, logo: host.thumbnailUrl });

export const toEvent = (event: ApiEvent): Event => ({
  id: event.id,
  title: event.title,
  location: event.location ?? "",
  start: event.startDate,
  end: event.endDate,
  timezone: event.timezone,
  status: event.status,
  description: event.description ?? undefined,
  rsvpLink: event.rsvpLink ?? undefined,
  flyer: event.thumbnailUrl,
  altText: event.altText,
  images: [],
  imageCount: event.imageCount,
  owner: event.owners.owner ? toHost(event.owners.owner) : undefined,
  associates: event.owners.associates.map(toHost),
});

export const toEventDetail = (event: ApiEventDetail): Event => ({ ...toEvent(event), images: event.images });

/** Upcoming until it ends, the same rule as the API's `when=upcoming`. */
export const isUpcoming = (event: Pick<Event, "end">, now = new Date()) => new Date(event.end) > now;
