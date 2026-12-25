import { delay, http, HttpResponse } from 'msw';
import type { DefaultBodyType, HttpResponseResolver, PathParams } from 'msw';
import type { ApiClub, ApiEvent, ApiEventDetail, ApiHost, ApiMyClub, EventStatus, FieldError } from '../api';
import { apiTime } from './data';
import type { loadDesignData, MockClub, MockEvent } from './data';
import { getSignedIn, memberships, MOCK_ACCESS_TOKEN } from './state';

// The backend's endpoints, rebuilt from its Go code: the same answers, rules, order and error
// messages. When the backend changes, change this to match. Its source is api/internal/ in
// https://github.com/GWC-Hunter-College/Event-Management-System.

const BASE = '/__design_api';
/** Stands in for the storage bucket that files are uploaded to. */
const STORAGE = '/__design_storage';
export const STUDENT_ID = 'design-demo-user';
const TOPICS = ['technology', 'arts', 'community', 'women in stem', 'career', 'sports'];
const MAX_LINE = 255;
const MAX_TEXT = 16_383;
const MAX_ALT_TEXT = 1000;
const ENDINGS: Record<string, string> = { 'image/gif': '.gif', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

// IDs for club/event creation start well above the seeded fixture range.
let nextEventId = 1000;
let nextClubId = 1000;

/** A refusal, which becomes the backend's error JSON. */
class Refusal extends Error {
  readonly status: number;
  readonly fields?: FieldError[];
  constructor(status: number, message: string, fields?: FieldError[]) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const errorJson = (status: number, error: string, errors?: FieldError[]) =>
  HttpResponse.json({ error, ...(errors && { errors }) }, { status });

type Info = Parameters<HttpResponseResolver<PathParams, DefaultBodyType>>[0];

const route = (answer: (info: Info) => unknown): HttpResponseResolver => async (info) => {
  try {
    return HttpResponse.json((await answer(info)) as DefaultBodyType);
  } catch (error) {
    if (error instanceof Refusal) return errorJson(error.status, error.message, error.fields);
    console.error('Mock API fault', error);
    return errorJson(500, 'Internal server error');
  }
};

const signedIn = (answer: (info: Info) => unknown) => route((info) => {
  if (!getSignedIn() || info.request.headers.get('Authorization') !== `Bearer ${MOCK_ACCESS_TOKEN}`) {
    throw new Refusal(401, 'Missing or invalid token');
  }
  return answer(info);
});

function readId(info: Info, name: string) {
  const text = String(info.params[name]);
  const id = Number(text);
  if (!/^\+?\d+$/.test(text) || id < 1 || id > 2_147_483_647) throw new Refusal(400, `${name} must be a positive integer`);
  return id;
}

// ---- Request bodies ----

/** Collects what's wrong with a body. Only a field's first problem counts. */
class Problems {
  private readonly found: FieldError[] = [];
  check(ok: boolean, field: string, message: string) {
    if (!ok && !this.found.some((known) => known.field === field)) this.found.push({ field, message });
  }
  throwIfAny() {
    if (this.found.length > 0) throw new Refusal(400, 'Validation failed', this.found);
  }
}

type Body = Record<string, unknown>;

async function readBody(info: Info): Promise<Body> {
  const body = await info.request.json().catch(() => undefined);
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Refusal(400, 'The body must be a JSON object');
  return body as Body;
}

const inner = (body: Body, name: string) => (body[name] ?? {}) as Body;

/** Text as the backend reads it: undefined if it wasn't sent, null if it's blank. */
function readText(from: Body, key: string, field: string, limit: number, problems: Problems): string | null | undefined {
  const value = from[key];
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    problems.check(false, field, 'has the wrong type');
    return undefined;
  }
  const text = value.trim();
  problems.check([...text].length <= limit, field, `must be at most ${limit} characters`);
  return text || null;
}

function checkLink(link: string | null | undefined, field: string, problems: Problems) {
  if (link) problems.check(/^https?:\/\/[^/?#]+/i.test(link), field, 'must be a link that starts with http:// or https://');
}

type Editable = Pick<MockEvent, 'location' | 'rsvpLink' | 'description' | 'status' | 'startDate' | 'endDate' | 'timezone'> & { title: string | null };

/** Puts the fields that were sent into an event and checks the result, like body.apply in the backend. */
function applyEventBody(body: Body, before: Editable, problems: Problems): Editable {
  const after = { ...before };
  const event = inner(body, 'event');
  const text = (key: 'title' | 'location' | 'rsvpLink') => {
    const value = readText(event, key, `event.${key}`, MAX_LINE, problems);
    if (value !== undefined) after[key] = value;
  };
  text('title');
  text('location');
  text('rsvpLink');
  const description = readText(body, 'description', 'description', MAX_TEXT, problems);
  if (description !== undefined) after.description = description;
  if (event.rsvpLink !== undefined) checkLink(after.rsvpLink, 'event.rsvpLink', problems);

  for (const key of ['startDate', 'endDate'] as const) {
    if (event[key] === undefined) continue;
    const value = String(event[key]);
    const valid = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value) && !Number.isNaN(Date.parse(value));
    problems.check(valid, `event.${key}`, 'must be a timestamp with an offset, such as 2026-10-01T13:00:00Z');
    after[key] = valid ? apiTime(new Date(value)) : '';
  }
  if (event.timezone !== undefined) {
    after.timezone = String(event.timezone);
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: after.timezone });
    } catch {
      problems.check(false, 'event.timezone', 'must be an IANA time zone, such as America/New_York');
    }
  }
  if (body.status !== undefined) after.status = body.status as EventStatus;

  problems.check(after.title !== null, 'event.title', 'is required');
  problems.check(after.location !== null || after.status === 'draft', 'event.location', 'is required, except for a draft');
  problems.check(after.startDate !== '', 'event.startDate', 'is required');
  problems.check(after.endDate !== '', 'event.endDate', 'is required');
  if (event.startDate !== undefined || event.endDate !== undefined) {
    problems.check(after.endDate > after.startDate, 'event.endDate', 'must be after startDate');
  }
  return after;
}

// ---- Images ----

/** What's been uploaded, by object key, and the images that have been confirmed. */
const files = new Map<string, Blob>();
const savedImages = new Set<string>();
const logoIds = new Map<number, string>();

/** Checks the part that asking for a link and confirming have in common. */
function readFile(body: Body, problems: Problems) {
  const filename = readText(body, 'filename', 'filename', MAX_LINE, problems);
  problems.check(Boolean(filename), 'filename', 'is required');
  const ending = ENDINGS[String(body.mimetype)];
  problems.check(Boolean(ending), 'mimetype', 'must be image/gif, image/jpeg, image/png or image/webp');
  return ending;
}

async function uploadLink(info: Info, folder: string) {
  const problems = new Problems();
  const ending = readFile(await readBody(info), problems);
  problems.throwIfAny();
  const imageId = crypto.randomUUID();
  const objectKey = `${folder}${imageId}${ending}`;
  return { uploadUrl: `${location.origin}${STORAGE}/${objectKey}`, imageId, objectKey };
}

async function confirmUpload(info: Info, folder: string) {
  const body = await readBody(info);
  const problems = new Problems();
  const ending = readFile(body, problems);
  const altText = readText(body, 'altText', 'altText', MAX_ALT_TEXT, problems) ?? null;
  const id = String(body.imageId ?? '');
  const key = String(body.objectKey ?? '');
  problems.check(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id), 'imageId', 'must be the one that came with the upload link');
  problems.check(key === `${folder}${id}${ending}`, 'objectKey', 'must be the one that came with the upload link');
  problems.throwIfAny();
  const file = files.get(key);
  problems.check(file !== undefined, 'objectKey', 'has no file yet, so upload it first');
  problems.throwIfAny();
  return {
    id,
    altText,
    /** Gives the address of the image, which has to be new unless it's the current one. */
    save() {
      if (savedImages.has(id)) throw new Refusal(409, 'This upload was saved before, and has been replaced since. Upload the file again.');
      savedImages.add(id);
      return URL.createObjectURL(file!);
    },
  };
}

// ---- Lists ----

function paging(query: URLSearchParams) {
  const limit = query.has('limit') ? Number(query.get('limit') || NaN) : 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Refusal(400, 'Invalid limit. Must be between 1 and 100.');
  const page = query.has('page') ? Number(query.get('page') || NaN) : 0;
  if (!Number.isInteger(page) || page < 0) throw new Refusal(400, 'Invalid page number. Must be a non-negative integer.');
  return <T>(items: T[]) => items.slice(page * limit, (page + 1) * limit);
}

function verifiedOnly(query: URLSearchParams) {
  const verified = query.get('verified') ?? 'true';
  if (verified !== 'true' && verified !== 'all') throw new Refusal(400, 'Invalid verified. Use true or all.');
  return verified === 'true';
}

/** Posted and cancelled events, filtered, sorted and paged by the query. */
function publicEvents(events: MockEvent[], query: URLSearchParams) {
  const when = query.get('when');
  if (when !== null && when !== 'upcoming' && when !== 'past') throw new Refusal(400, 'Invalid when. Use upcoming or past.');
  // The site doesn't use the date range, so the mock doesn't pretend to support it.
  if (query.has('startDate') || query.has('endDate')) throw new Error('The mock has no date range filter yet');
  const cut = paging(query);
  const now = apiTime(new Date());
  return cut(events
    .filter((event) => event.status !== 'draft')
    .filter((event) => when === null || (when === 'upcoming') === (event.endDate > now))
    .sort((a, b) => (a.startDate.localeCompare(b.startDate) || a.id - b.id) * (when === 'past' ? -1 : 1)));
}

export function createHandlers({ clubs, events }: Awaited<ReturnType<typeof loadDesignData>>) {
  // ---- What the database rows look like as JSON ----

  const host = (id: number): ApiHost[] => clubs.filter((club) => club.id === id)
    .map(({ name, logo }) => ({ id, name, ...(logo && { thumbnailUrl: logo }) }));

  const eventJson = (event: MockEvent): ApiEvent => ({
    id: event.id, authorId: event.authorId,
    ...(event.flyer && { thumbnailId: event.flyer.id, thumbnailUrl: event.flyer.url, ...(event.flyer.altText && { altText: event.flyer.altText }) }),
    title: event.title, location: event.location, rsvpLink: event.rsvpLink, status: event.status,
    startDate: event.startDate, endDate: event.endDate, timezone: event.timezone,
    createdAt: event.createdAt, updatedAt: event.updatedAt,
    description: event.description, imageCount: event.photos.length,
    owners: { owner: host(event.ownerId)[0] ?? null, associates: [...event.associateIds].sort((a, b) => a - b).flatMap(host) },
  });
  const eventDetail = (event: MockEvent): ApiEventDetail => ({ ...eventJson(event), images: event.photos });
  const eventList = (list: MockEvent[]) => ({ message: `Successfully fetched ${list.length} events`, events: list.map(eventJson) });

  const clubJson = ({ id, name, logo, description, tags, memberCount, verified }: MockClub): ApiClub =>
    ({ id, name, ...(logo && { thumbnailUrl: logo }), description, tags, memberCount, verified });

  // ---- Who may do what ----

  const requireClub = (id: number) => {
    const club = clubs.find((item) => item.id === id);
    if (!club) throw new Refusal(404, `Club with id ${id} not found`);
    return club;
  };
  const manages = (clubId: number) => ['eboard', 'owner'].includes(memberships.get(clubId) ?? '');
  const requireClubManager = (id: number) => {
    const club = requireClub(id);
    if (!manages(id)) throw new Refusal(403, "Only the club's e-board and owners can do this");
    return club;
  };
  const clubsOf = (event: MockEvent) => [event.ownerId, ...event.associateIds];
  const requireEventManager = (id: number) => {
    const event = events.find((item) => item.id === id);
    if (!event) throw new Refusal(404, `No events found with eventId ${id}`);
    if (!clubsOf(event).some(manages)) throw new Refusal(403, "Only the e-board and owners of the event's clubs can do this");
    return event;
  };

  return [
    // Pretend failures, for checking how a page copes: see "Failures on purpose" in docs/design-mode.md.
    http.all(/\/__design_(api|storage)\//, async ({ request }) => {
      const { pathname } = new URL(request.url);
      const rules = JSON.parse(sessionStorage.getItem('design:api') ?? '{}') as Record<string, number | 'hang' | object>;
      const rule = rules[pathname.startsWith(STORAGE) ? 'PUT storage' : `${request.method} ${pathname.slice(BASE.length)}`];
      if (rule === undefined) return undefined;
      if (rule === 'hang') await delay('infinite');
      if (rule === 0) return HttpResponse.error();
      if (typeof rule === 'number') return errorJson(rule, rule >= 500 ? 'Internal server error' : rule === 401 ? 'Missing or invalid token' : 'Refused on purpose');
      return HttpResponse.json(rule as DefaultBodyType);
    }),

    // ---- Public ----

    http.get(`${BASE}/events`, route(({ request }) => {
      const query = new URL(request.url).searchParams;
      const verified = verifiedOnly(query);
      return eventList(publicEvents(events.filter((event) => !verified || clubs.find((club) => club.id === event.ownerId)?.verified), query));
    })),
    http.get(`${BASE}/events/:eventId`, route((info) => {
      const id = readId(info, 'eventId');
      const event = events.find((item) => item.id === id && item.status !== 'draft');
      if (!event) throw new Refusal(404, `No events found with eventId ${id}`);
      return { message: `Successfully fetched event ${id}`, event: eventDetail(event) };
    })),
    http.get(`${BASE}/clubs`, route(({ request }) => {
      const verified = verifiedOnly(new URL(request.url).searchParams);
      const list = clubs.filter((club) => !verified || club.verified).sort((a, b) => a.name.localeCompare(b.name));
      return { message: `Successfully fetched ${list.length} clubs`, clubs: list.map(clubJson) };
    })),
    http.get(`${BASE}/clubs/:clubId`, route((info) => {
      const club = requireClub(readId(info, 'clubId'));
      return { message: `Successfully fetched club ${club.id}`, club: { ...clubJson(club), website_url: club.websiteUrl } };
    })),
    http.get(`${BASE}/clubs/:clubId/events`, route((info) => {
      const { id } = requireClub(readId(info, 'clubId'));
      return eventList(publicEvents(events.filter((event) => clubsOf(event).includes(id)), new URL(info.request.url).searchParams));
    })),

    // ---- Signed in ----

    http.get(`${BASE}/me/clubs`, signedIn(() => ({
      message: `Successfully fetched student ${STUDENT_ID}`,
      clubs: clubs.filter((club) => memberships.has(club.id)).sort((a, b) => a.name.localeCompare(b.name))
        .map(({ id, name, logo, verified }): ApiMyClub => ({ id, name, ...(logo && { thumbnailUrl: logo }), verified, role: memberships.get(id)! })),
    }))),
    http.get(`${BASE}/me/events`, signedIn(({ request }) =>
      eventList(publicEvents(events.filter((event) => clubsOf(event).some((id) => memberships.has(id))), new URL(request.url).searchParams)))),
    http.post(`${BASE}/clubs/:clubId/members/me`, signedIn((info) => {
      const club = requireClub(readId(info, 'clubId'));
      if (memberships.has(club.id)) throw new Refusal(409, "You're already a member of this club");
      memberships.set(club.id, 'member');
      club.memberCount++;
      return { message: 'Successfully joined club', clubId: club.id, joined: true };
    })),
    http.delete(`${BASE}/clubs/:clubId/members/me`, signedIn((info) => {
      const id = readId(info, 'clubId');
      const club = clubs.find((item) => item.id === id);
      if (!club || !memberships.has(id)) throw new Refusal(404, `You aren't a member of a club with id ${id}`);
      if (memberships.get(id) === 'owner') throw new Refusal(403, "You're the club's last owner, so you can't leave");
      memberships.delete(id);
      club.memberCount--;
      return { message: 'Successfully left club', clubId: id, left: true };
    })),
    http.post(`${BASE}/clubs`, signedIn(async (info) => {
      const body = await readBody(info);
      const problems = new Problems();
      const name = readText(inner(body, 'club'), 'name', 'club.name', MAX_LINE, problems);
      const websiteUrl = readText(inner(body, 'club'), 'website_url', 'club.website_url', MAX_LINE, problems) ?? null;
      const description = readText(inner(body, 'club'), 'description', 'club.description', MAX_TEXT, problems) ?? null;
      const tags = (body.tags ?? []) as string[];
      problems.check(Boolean(name), 'club.name', 'is required');
      checkLink(websiteUrl, 'club.website_url', problems);
      problems.check(tags.length <= 3, 'tags', 'must be at most 3 topics');
      problems.check(new Set(tags).size === tags.length, 'tags', 'has a topic twice');
      problems.throwIfAny();
      if (clubs.some((club) => club.name.toLowerCase() === name!.toLowerCase())) throw new Refusal(409, `There's already a club called ${name}`);
      for (const tag of tags) problems.check(TOPICS.includes(tag), 'tags', `there's no topic called "${tag}"`);
      problems.throwIfAny();
      const id = nextClubId++;
      clubs.push({ id, name: name!, logo: null, description, websiteUrl, tags, memberCount: 1, verified: false });
      memberships.set(id, 'owner');
      return { message: 'Successfully inserted club into database', clubId: id };
    })),

    // ---- A club's e-board and owners ----

    http.get(`${BASE}/clubs/:clubId/events/drafts`, signedIn((info) => {
      const { id } = requireClubManager(readId(info, 'clubId'));
      const cut = paging(new URL(info.request.url).searchParams);
      return eventList(cut(events.filter((event) => event.status === 'draft' && clubsOf(event).includes(id))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id)));
    })),
    http.post(`${BASE}/clubs/:clubId/events`, signedIn(async (info) => {
      const club = requireClubManager(readId(info, 'clubId'));
      const body = await readBody(info);
      const problems = new Problems();
      const { title, ...event } = applyEventBody(body, {
        title: null, location: null, rsvpLink: null, description: null, status: 'draft',
        startDate: '', endDate: '', timezone: 'America/New_York',
      }, problems);
      problems.check(event.status === 'draft' || event.status === 'posted', 'status', 'must be draft or posted');
      problems.throwIfAny();
      const now = apiTime(new Date());
      const id = nextEventId++;
      events.push({ ...event, id, title: title!, authorId: STUDENT_ID, ownerId: club.id, associateIds: [], createdAt: now, updatedAt: now, flyer: null, photos: [] });
      return { message: 'Successfully inserted event into database', eventId: id };
    })),

    http.get(`${BASE}/auth/events/:eventId`, signedIn((info) => {
      const event = requireEventManager(readId(info, 'eventId'));
      return { message: `Successfully fetched event ${event.id}`, event: eventDetail(event) };
    })),
    http.patch(`${BASE}/auth/events/:eventId`, signedIn(async (info) => {
      const event = requireEventManager(readId(info, 'eventId'));
      const body = await readBody(info);
      const problems = new Problems();
      const { title, ...after } = applyEventBody(body, event, problems);
      problems.check(['draft', 'posted', 'cancelled'].includes(after.status), 'status', 'must be draft, posted or cancelled');
      problems.throwIfAny();
      const canFollow: Record<EventStatus, EventStatus[]> = { draft: [], posted: ['draft', 'cancelled'], cancelled: ['posted'] };
      if (after.status !== event.status) {
        problems.check(canFollow[after.status].includes(event.status), 'status', `can't change from ${event.status} to ${after.status}`);
        problems.throwIfAny();
      }
      Object.assign(event, after, { title, updatedAt: apiTime(new Date()) });
      return { message: `Successfully updated event ${event.id}`, event: eventDetail(event) };
    })),

    http.post(`${BASE}/auth/events/:eventId/thumbnails`, signedIn((info) => {
      const event = requireEventManager(readId(info, 'eventId'));
      return uploadLink(info, `events/${event.id}/thumbnails/`);
    })),
    http.post(`${BASE}/clubs/:clubId/events/:eventId/thumbnails/confirm`, signedIn(async (info) => {
      const clubId = readId(info, 'clubId');
      const event = requireEventManager(readId(info, 'eventId'));
      const upload = await confirmUpload(info, `events/${event.id}/thumbnails/`);
      if (!clubsOf(event).includes(clubId)) throw new Refusal(404, `No events found with eventId ${event.id}`);
      if (event.flyer?.id !== upload.id) event.flyer = { id: upload.id, url: upload.save(), altText: upload.altText };
      return { message: 'Flyer saved', eventId: event.id, thumbnailUrl: event.flyer!.url };
    })),
    http.post(`${BASE}/clubs/:clubId/thumbnails`, signedIn((info) => {
      const club = requireClubManager(readId(info, 'clubId'));
      return uploadLink(info, `clubs/${club.id}/thumbnails/`);
    })),
    http.post(`${BASE}/clubs/:clubId/thumbnails/confirm`, signedIn(async (info) => {
      const club = requireClubManager(readId(info, 'clubId'));
      const upload = await confirmUpload(info, `clubs/${club.id}/thumbnails/`);
      if (logoIds.get(club.id) !== upload.id) {
        club.logo = upload.save();
        logoIds.set(club.id, upload.id);
      }
      return { message: 'Logo saved', clubId: club.id, thumbnailUrl: club.logo };
    })),
    // Like the real storage: the link is the permission, and only fits the type it was made for.
    http.put(`${STORAGE}/*`, async ({ request }) => {
      const key = new URL(request.url).pathname.slice(STORAGE.length + 1);
      const type = request.headers.get('Content-Type') ?? '';
      if (request.headers.has('Authorization')) return new HttpResponse(null, { status: 400 });
      if (!ENDINGS[type] || !key.endsWith(ENDINGS[type])) return new HttpResponse(null, { status: 403 });
      files.set(key, new Blob([await request.arrayBuffer()], { type }));
      return new HttpResponse(null, { status: 200 });
    }),

    // The backend's answer for a path it doesn't have. The log makes a missing mock easy to spot.
    http.all(`${BASE}/*`, ({ request }) => {
      const path = new URL(request.url).pathname.slice(BASE.length);
      console.error(`The mock API has nothing at ${request.method} ${path}`);
      return errorJson(404, `There's nothing at ${path}`);
    }),
  ];
}
