import type { EventStatus } from '../api/types';
import { wallTimeToUtcIso } from '../lib/timezone';
import { additionalClubs, additionalEvents, draftEvents, pastSeries } from './fixtures';

// The mock's tables. handlers.ts turns these into the JSON that the real API sends.

export type MockClub = {
  id: number; name: string; logo: string | null; description: string | null; websiteUrl: string | null;
  tags: string[]; memberCount: number; verified: boolean;
};

export type MockEvent = {
  id: number; authorId: string | null; ownerId: number; associateIds: number[];
  title: string; location: string | null; rsvpLink: string | null; description: string | null;
  status: EventStatus; startDate: string; endDate: string; timezone: string; createdAt: string; updatedAt: string;
  flyer: { id: string; url: string; altText: string | null } | null;
  photos: string[];
};

// The files in public/data/ predate the API and have their own shape.
type OldEvent = {
  id: number; title: string; location: string; startDate: string; endDate: string; thumbnailUrl?: string;
  owners: { owner: { id: number }; associates?: Array<{ id: number }> };
};

// Design-system §6: only these raster images are approved for reuse. Anything else (old
// bit.ly demo links, react.svg) falls back to the club-tint art EventArt renders for flyer-less events.
const ALLOWED_IMAGES = ['/card.png', '/ra.png', '/hero.png', '/logo.png'];

/** The API's dates have no fractions of a second. */
export const apiTime = (date: Date) => date.toISOString().replace(/\.\d+Z$/, 'Z');

function schedule(days: number, durationHours = 2) {
  const day = new Date();
  day.setDate(day.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  const start = new Date(wallTimeToUtcIso(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`, '17:00')!);
  return { startDate: apiTime(start), endDate: apiTime(new Date(+start + durationHours * 3_600_000)) };
}

async function fixture(name: string) {
  const response = await fetch(`/data/${name}.json`);
  if (!response.ok) throw new Error(`Cannot load design fixture: ${name}`);
  return response.json();
}

export async function loadDesignData(): Promise<{ clubs: MockClub[]; events: MockEvent[] }> {
  const [gwc, eventJson, myEventJson] = await Promise.all([
    fixture('demo-club'), fixture('demo-event'), fixture('demo-event-me'),
  ]);
  const clubs: MockClub[] = [
    { id: gwc.id as number, name: gwc.name as string, logo: gwc.logo as string, verified: true, memberCount: 64,
      description: 'A community of students empowering each other through coding workshops, mentorship, and projects. Join Girls Who Code at Hunter for beginner-friendly learning, career conversations, and collaborative projects. All majors and experience levels are welcome.',
      tags: ['technology', 'women in stem', 'community'] },
    ...additionalClubs,
  ].map((club) => ({ ...club, logo: club.logo ?? null, websiteUrl: null }));

  const long = apiTime(new Date(Date.now() - 30 * 86_400_000));
  const events = new Map<number, MockEvent>();
  const add = (event: Partial<MockEvent> & Pick<MockEvent, 'id' | 'ownerId' | 'title' | 'startDate' | 'endDate'>, flyer?: string) => {
    events.set(event.id, {
      authorId: null, associateIds: [], location: null, rsvpLink: null, description: null, status: 'posted',
      timezone: 'America/New_York', createdAt: long, updatedAt: long, photos: [],
      flyer: flyer ? { id: `flyer-${event.id}`, url: flyer, altText: `${event.title} demo flyer` } : null,
      ...event,
    });
  };

  // Both old event files use club 2 for GWC, 3 for CS, and 1 for cooking.
  // Preserve event IDs while making the relationships agree with demo-club.json.
  const clubIds: Record<number, number> = { 1: 4, 2: 1, 3: 2 };
  for (const old of [...eventJson.events, ...myEventJson.events] as OldEvent[]) {
    if (events.has(old.id)) continue;
    const ownerId = clubIds[old.owners.owner.id];
    const title = old.id === 2 ? 'Computer Science Workshop' : old.id === 3 ? 'Cooking Workshop' : old.title;
    const hours = (+new Date(old.endDate.replace(' ', 'T')) - +new Date(old.startDate.replace(' ', 'T'))) / 3_600_000;
    add({
      id: old.id, ownerId, title,
      associateIds: (old.owners.associates ?? []).map(({ id }) => clubIds[id]).filter((id) => id !== ownerId),
      location: old.id === 2 ? 'Hunter North, Room 304' : old.id === 3 ? 'Hunter West, Room 505' : old.location,
      ...schedule([1, 8, 12].includes(old.id) ? -old.id * 2 : old.id * 3, hours),
      rsvpLink: `https://forms.gle/hunter-cs-event-${old.id}`,
      description: `Join ${clubs.find((club) => club.id === ownerId)?.name} for ${title.toLowerCase()}. Meet fellow students, exchange ideas, and try something new. This is a demo event for local design work.`,
    }, old.thumbnailUrl && ALLOWED_IMAGES.includes(old.thumbnailUrl) ? old.thumbnailUrl : '/ra.png');
  }
  for (const { clubId, days, durationHours, flyer, images, ...event } of additionalEvents) {
    add({ ...event, ownerId: clubId, ...schedule(days, durationHours), photos: images ?? [], rsvpLink: `https://forms.gle/hunter-cs-event-${event.id}` }, flyer);
  }
  for (const { clubId, days, durationHours, flyer, ...event } of draftEvents) {
    add({ ...event, ownerId: clubId, ...schedule(days, durationHours), status: 'draft' }, flyer);
  }
  for (let i = 0; i < pastSeries.count; i++) {
    const { firstId, count, clubId, title, location } = pastSeries;
    add({ id: firstId + i, ownerId: clubId, title: `${title} #${count - i}`, location, ...schedule(-30 - i * 7) });
  }
  return { clubs, events: [...events.values()] };
}
