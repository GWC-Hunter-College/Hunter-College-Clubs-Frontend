import { test, expect } from '@playwright/test';
import { call, changeApi, NORMAL_MODE, setApi, stubFonts } from './helpers';

test.beforeEach(({ context }) => stubFonts(context));

// The mock has to behave like the real API, or the site is built against a fiction. The expected
// keys and messages here come from the Go code in api/internal/ of the backend repo.
test.describe('the mock matches the real API', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth');
    await expect(page.getByText('alex.rivera@example.test')).toBeVisible();
  });

  const EVENT = ['authorId', 'createdAt', 'description', 'endDate', 'id', 'imageCount', 'location', 'owners', 'rsvpLink', 'startDate', 'status', 'timezone', 'title', 'updatedAt'];
  const FLYER = ['altText', 'thumbnailId', 'thumbnailUrl'];
  const CLUB = ['description', 'id', 'memberCount', 'name', 'tags', 'verified'];
  const keys = (object: object, optional: string[] = []) => Object.keys(object).filter((key) => !optional.includes(key)).sort();

  test('event reads', async ({ page }) => {
    const { status, json } = await call(page, 'GET', '/events?limit=100', { signedIn: false });
    expect(status).toBe(200);
    expect(keys(json)).toEqual(['events', 'message']);
    expect(json.message).toBe(`Successfully fetched ${json.events.length} events`);
    for (const event of json.events) {
      expect(keys(event, FLYER)).toEqual(EVENT);
      expect(event.startDate).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect(event.endDate > event.startDate).toBe(true);
      expect(['posted', 'cancelled']).toContain(event.status);
      expect(keys(event.owners)).toEqual(['associates', 'owner']);
      expect(keys(event.owners.owner, ['thumbnailUrl'])).toEqual(['id', 'name']);
    }

    const one = await call(page, 'GET', '/events/13', { signedIn: false });
    expect(one.json.message).toBe('Successfully fetched event 13');
    expect(keys(one.json.event, FLYER)).toEqual([...EVENT, 'images'].sort());
    expect(one.json.event.imageCount).toBe(one.json.event.images.length);

    expect(await call(page, 'GET', '/events/30')).toEqual({ status: 404, json: { error: 'No events found with eventId 30' } }); // a draft
    expect(await call(page, 'GET', '/events/abc')).toEqual({ status: 400, json: { error: 'eventId must be a positive integer' } });
  });

  test('event filters and pages', async ({ page }) => {
    const list = async (query: string) => (await call(page, 'GET', query)).json.events as Array<{ id: number; startDate: string; endDate: string }>;
    const now = new Date().toISOString();
    const upcoming = await list('/events?when=upcoming');
    expect(upcoming.every((event) => event.endDate > now)).toBe(true);
    expect(upcoming.map((event) => event.startDate)).toEqual(upcoming.map((event) => event.startDate).sort());

    const first = await list('/clubs/2/events?when=past');
    const second = await list('/clubs/2/events?when=past&page=1');
    expect(first).toHaveLength(50);
    expect(second.length).toBeGreaterThan(0);
    expect(second.length).toBeLessThan(50);
    const starts = [...first, ...second].map((event) => event.startDate);
    expect(starts).toEqual([...starts].sort().reverse());
    expect(new Set([...first, ...second].map((event) => event.id)).size).toBe(first.length + second.length);

    for (const [query, error] of [
      ['when=', 'Invalid when. Use upcoming or past.'],
      ['limit=101', 'Invalid limit. Must be between 1 and 100.'],
      ['page=-1', 'Invalid page number. Must be a non-negative integer.'],
      ['verified=false', 'Invalid verified. Use true or all.'],
    ]) expect(await call(page, 'GET', `/events?${query}`)).toEqual({ status: 400, json: { error } });
  });

  test('club reads', async ({ page }) => {
    const verified = (await call(page, 'GET', '/clubs', { signedIn: false })).json;
    const all = (await call(page, 'GET', '/clubs?verified=all')).json;
    expect(verified.message).toBe('Successfully fetched 8 clubs');
    expect(all.clubs).toHaveLength(9);
    expect(verified.clubs.every((club: { verified: boolean }) => club.verified)).toBe(true);
    for (const club of all.clubs) {
      expect(keys(club, ['thumbnailUrl'])).toEqual(CLUB);
      for (const tag of club.tags) expect(['technology', 'arts', 'community', 'women in stem', 'career', 'sports']).toContain(tag);
    }
    const names = verified.clubs.map((club: { name: string }) => club.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

    expect(keys((await call(page, 'GET', '/clubs/9')).json.club, ['thumbnailUrl'])).toEqual([...CLUB, 'website_url'].sort());
    for (const path of ['/clubs/999', '/clubs/999/events']) {
      expect(await call(page, 'GET', path)).toEqual({ status: 404, json: { error: 'Club with id 999 not found' } });
    }
  });

  test('membership', async ({ page }) => {
    const mine = (await call(page, 'GET', '/me/clubs')).json.clubs;
    for (const club of mine) expect(keys(club, ['thumbnailUrl'])).toEqual(['id', 'name', 'role', 'verified']);

    const count = async () => (await call(page, 'GET', '/clubs/5')).json.club.memberCount;
    const before = await count();
    expect((await call(page, 'POST', '/clubs/5/members/me')).json).toEqual({ message: 'Successfully joined club', clubId: 5, joined: true });
    expect(await count()).toBe(before + 1);
    expect(await call(page, 'POST', '/clubs/5/members/me')).toEqual({ status: 409, json: { error: "You're already a member of this club" } });
    expect((await call(page, 'DELETE', '/clubs/5/members/me')).json).toEqual({ message: 'Successfully left club', clubId: 5, left: true });
    expect(await count()).toBe(before);
    expect(await call(page, 'DELETE', '/clubs/5/members/me')).toEqual({ status: 404, json: { error: "You aren't a member of a club with id 5" } });
    expect(await call(page, 'DELETE', '/clubs/3/members/me')).toEqual({ status: 403, json: { error: "You're the club's last owner, so you can't leave" } });
  });

  test('creating events and clubs, and drafts', async ({ page }) => {
    const event = { title: ' Contract Test ', startDate: '2030-01-01T12:00:00.000-05:00', endDate: '2030-01-01T19:00:00Z' };
    const created = await call(page, 'POST', '/clubs/1/events', { body: { event } });
    expect(created.json).toEqual({ message: 'Successfully inserted event into database', eventId: expect.any(Number) });
    const drafts = (await call(page, 'GET', '/clubs/1/events/drafts')).json.events;
    expect(drafts[0]).toMatchObject({ id: created.json.eventId, title: 'Contract Test', status: 'draft', location: null, startDate: '2030-01-01T17:00:00Z', timezone: 'America/New_York' });
    expect(keys(drafts[0], FLYER)).toEqual(EVENT);

    expect(await call(page, 'POST', '/clubs/1/events', { body: { event: { title: '', rsvpLink: 'javascript:alert(1)', startDate: '2030-01-01', endDate: '2029-01-01T00:00:00Z' }, status: 'posted' } })).toEqual({
      status: 400,
      json: { error: 'Validation failed', errors: [
        { field: 'event.rsvpLink', message: 'must be a link that starts with http:// or https://' },
        { field: 'event.startDate', message: 'must be a timestamp with an offset, such as 2026-10-01T13:00:00Z' },
        { field: 'event.title', message: 'is required' },
        { field: 'event.location', message: 'is required, except for a draft' },
      ] },
    });
    const refused = { status: 403, json: { error: "Only the club's e-board and owners can do this" } };
    expect(await call(page, 'POST', '/clubs/2/events', { body: { event } })).toEqual(refused);
    expect(await call(page, 'GET', '/clubs/2/events/drafts')).toEqual(refused);

    const club = await call(page, 'POST', '/clubs', { body: { club: { name: 'Contract Club' }, tags: ['arts'] } });
    expect(club.json).toEqual({ message: 'Successfully inserted club into database', clubId: expect.any(Number) });
    expect((await call(page, 'GET', `/clubs/${club.json.clubId}`)).json.club).toMatchObject({ verified: false, memberCount: 1, description: null, website_url: null, tags: ['arts'] });
    expect(await call(page, 'POST', '/clubs', { body: { club: { name: 'Contract Club' } } })).toEqual({ status: 409, json: { error: "There's already a club called Contract Club" } });
    expect((await call(page, 'POST', '/clubs', { body: { club: { name: 'X' }, tags: ['ARTS'] } })).json.errors).toEqual([{ field: 'tags', message: 'there\'s no topic called "ARTS"' }]);
  });

  test('updating events', async ({ page }) => {
    const patch = (id: number, body: unknown) => call(page, 'PATCH', `/auth/events/${id}`, { body });
    const draft = await call(page, 'GET', '/auth/events/30');
    expect(draft.json.message).toBe('Successfully fetched event 30');
    expect(keys(draft.json.event, FLYER)).toEqual([...EVENT, 'images'].sort());
    expect(draft.json.event.status).toBe('draft');

    // Only what's sent changes, and null empties.
    const changed = await patch(30, { event: { title: 'Moved', location: null } });
    expect(changed.json.message).toBe('Successfully updated event 30');
    expect(changed.json.event).toEqual({ ...draft.json.event, title: 'Moved', location: null, updatedAt: expect.any(String) });

    const invalid = (field: string, message: string) => ({ status: 400, json: { error: 'Validation failed', errors: [{ field, message }] } });
    expect(await patch(30, { status: 'posted' })).toEqual(invalid('event.location', 'is required, except for a draft'));
    expect(await patch(30, { status: 'cancelled', event: { location: 'Here' } })).toEqual(invalid('status', "can't change from draft to cancelled"));
    expect(await patch(30, { event: { endDate: '2020-01-01T00:00:00Z' } })).toEqual(invalid('event.endDate', 'must be after startDate'));
    expect((await patch(30, { status: 'posted', event: { location: 'Here' } })).json.event.status).toBe('posted');
    expect(await patch(30, { status: 'draft' })).toEqual(invalid('status', "can't change from posted to draft"));
    expect((await patch(30, { status: 'cancelled' })).json.event.status).toBe('cancelled');
    expect(await patch(30, { status: 'archived' })).toEqual(invalid('status', 'must be draft, posted or cancelled'));

    expect(await patch(999, {})).toEqual({ status: 404, json: { error: 'No events found with eventId 999' } });
    expect(await patch(14, {})).toEqual({ status: 403, json: { error: "Only the e-board and owners of the event's clubs can do this" } });
  });

  test('uploading a flyer and a logo', async ({ page }) => {
    const invalid = (...errors: Array<[string, string]>) => ({ status: 400, json: { error: 'Validation failed', errors: errors.map(([field, message]) => ({ field, message })) } });
    const about = { filename: 'a.png', mimetype: 'image/png' };
    const put = (url: string, headers: Record<string, string>) => page.evaluate(async ({ url, headers }) =>
      (await fetch(url, { method: 'PUT', headers, body: new Blob(['x']) })).status, { url, headers });

    for (const { link, confirm, folder, answer } of [
      { link: '/auth/events/30/thumbnails', confirm: '/clubs/1/events/30/thumbnails/confirm', folder: 'events/30/thumbnails/', answer: { message: 'Flyer saved', eventId: 30 } },
      { link: '/clubs/1/thumbnails', confirm: '/clubs/1/thumbnails/confirm', folder: 'clubs/1/thumbnails/', answer: { message: 'Logo saved', clubId: 1 } },
    ]) {
      expect(await call(page, 'POST', link, { body: { filename: '', mimetype: 'image/svg+xml' } })).toEqual(
        invalid(['filename', 'is required'], ['mimetype', 'must be image/gif, image/jpeg, image/png or image/webp']));
      const first = (await call(page, 'POST', link, { body: about })).json;
      expect(keys(first)).toEqual(['imageId', 'objectKey', 'uploadUrl']);
      expect(first.objectKey).toBe(`${folder}${first.imageId}.png`);

      const body = { ...about, imageId: first.imageId, objectKey: first.objectKey, altText: 'A robot' };
      expect(await call(page, 'POST', confirm, { body })).toEqual(invalid(['objectKey', 'has no file yet, so upload it first']));
      expect(await put(first.uploadUrl, { 'Content-Type': 'image/jpeg' })).toBe(403);
      expect(await put(first.uploadUrl, { 'Content-Type': 'image/png' })).toBe(200);
      expect(await call(page, 'POST', confirm, { body: { ...body, objectKey: 'other' } })).toEqual(invalid(['objectKey', 'must be the one that came with the upload link']));
      const saved = await call(page, 'POST', confirm, { body });
      expect(saved).toEqual({ status: 200, json: { ...answer, thumbnailUrl: expect.any(String) } });
      expect(await call(page, 'POST', confirm, { body })).toEqual(saved); // twice is harmless

      const second = (await call(page, 'POST', link, { body: about })).json;
      await put(second.uploadUrl, { 'Content-Type': 'image/png' });
      expect((await call(page, 'POST', confirm, { body: { ...about, imageId: second.imageId, objectKey: second.objectKey } })).status).toBe(200);
      expect((await call(page, 'POST', confirm, { body })).status).toBe(409);
    }
    expect((await call(page, 'POST', '/auth/events/14/thumbnails', { body: about })).status).toBe(403);
    expect((await call(page, 'POST', '/clubs/2/thumbnails', { body: about })).status).toBe(403);
    expect((await call(page, 'POST', '/clubs/3/events/30/thumbnails/confirm', { body: { ...about, imageId: 'x' } })).status).toBe(400);
  });

  test('signed-in endpoints refuse a request without a token', async ({ page }) => {
    for (const [method, path] of [
      ['GET', '/me/clubs'], ['GET', '/me/events'], ['POST', '/clubs'], ['POST', '/clubs/1/members/me'], ['DELETE', '/clubs/1/members/me'],
      ['POST', '/auth/events/30/thumbnails'], ['POST', '/clubs/1/thumbnails'], ['POST', '/clubs/1/thumbnails/confirm'],
      ['GET', '/auth/events/30'], ['PATCH', '/auth/events/30'], ['POST', '/clubs/1/events'], ['GET', '/clubs/1/events/drafts'],
    ]) expect(await call(page, method, path, { signedIn: false })).toEqual({ status: 401, json: { error: 'Missing or invalid token' } });
    expect(await call(page, 'GET', '/nothing-here')).toEqual({ status: 404, json: { error: "There's nothing at /nothing-here" } });
  });
});

test.describe('the API client', () => {
  type Client = typeof import('../src/api/client');
  type Failure = { status: number; message: string; fields: unknown[] };
  const failure = (page: import('@playwright/test').Page, path: string, token?: string | null) => page.evaluate(async ({ path, token }) => {
    const file = '/src/api/client.ts';
    const { request } = (await import(/* @vite-ignore */ file)) as Client;
    try {
      await request(path, { token });
      return null;
    } catch (error) {
      const { status, message, fields } = error as Failure;
      return { status, message, fields };
    }
  }, { path, token });

  test('turns every kind of failure into an ApiError', async ({ page }) => {
    await page.goto('/auth');
    await expect(page.getByText('alex.rivera@example.test')).toBeVisible();
    expect(await failure(page, '/clubs')).toBeNull();
    expect(await failure(page, '/clubs/999')).toEqual({ status: 404, message: 'Club with id 999 not found', fields: [] });
    expect(await failure(page, '/me/clubs', null)).toEqual({ status: 401, message: 'Missing or invalid token', fields: [] });
    await changeApi(page, { 'GET /clubs': 0, 'GET /events': 500 });
    expect(await failure(page, '/clubs')).toMatchObject({ status: 0 });
    expect(await failure(page, '/events')).toMatchObject({ status: 500, message: 'Internal server error' });
  });

  test('uses VITE_API_BASE_URL, and copes with answers that are not JSON', async ({ page }) => {
    await page.route('**/backend/clubs', (route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }));
    await page.route('**/backend/events', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Not the API</h1>' }));
    await page.goto(`${NORMAL_MODE}/auth`);
    expect(await failure(page, '/clubs')).toMatchObject({ status: 502 });
    expect(await failure(page, '/events')).toMatchObject({ status: 0 });
  });
});

test('design mode can hold back an answer, for checking loading states', async ({ page }) => {
  await setApi(page, { 'GET /clubs': 'hang' });
  await page.goto('/clubs');
  await expect(page.getByRole('heading', { name: 'FIND YOUR CLUB' })).toBeVisible();
  await expect(page.getByText('Robotics Club')).toHaveCount(0);
});
