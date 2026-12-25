import { test, expect, type Page } from '@playwright/test';
import { atEveryWidth, call, changeApi, setApi, stubFonts, useRole } from './helpers';
import { expectGoodLayout } from './layout';

// Far from New York on purpose: the form's times are the event's, not the browser's.
test.use({ timezoneId: 'Asia/Tokyo' });
test.beforeEach(({ context }) => stubFonts(context));

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const event = async (page: Page, id: number | string) => (await call(page, 'GET', `/auth/events/${id}`)).json.event;
const countDrafts = async (page: Page) => (await call(page, 'GET', '/clubs/1/events/drafts')).json.events.length;

async function fillNew(page: Page) {
  await page.goto('/club/1/event/new');
  await page.getByLabel('Event title').fill('Lifecycle');
  await page.getByLabel('Starts').fill('2031-03-05');
  await page.getByLabel('Start time').fill('17:00');
}

test('a draft is resumed, moved and posted as the same event', async ({ page }) => {
  await fillNew(page);
  await button(page, 'SAVE DRAFT').click();
  await expect(page).toHaveURL(/\/event\/create$/);
  const drafts = await countDrafts(page);

  await page.locator('a', { hasText: 'Lifecycle' }).click();
  await expect(page.getByLabel('Starts')).toHaveValue('2031-03-05');
  await expect(page.getByLabel('Start time')).toHaveValue('17:00');
  await expect(page.getByLabel('Ends')).toHaveValue('2031-03-05');
  await expect(page.getByLabel('End time')).toHaveValue('19:00'); // two hours, since none was typed
  const id = new URL(page.url()).searchParams.get('draft')!;

  await page.getByLabel('Starts').fill('2031-07-01');
  await expect(page.getByLabel('Ends')).toHaveValue('2031-07-01'); // moves along
  await button(page, 'SAVE DRAFT').click();
  await expect(page).toHaveURL(/\/event\/create$/);
  expect(await countDrafts(page)).toBe(drafts);
  expect(await event(page, id)).toMatchObject({ status: 'draft', startDate: '2031-07-01T21:00:00Z', endDate: '2031-07-01T23:00:00Z' });

  await page.locator('a', { hasText: 'Lifecycle' }).click();
  await button(page, 'POST EVENT').click();
  await expect(page.getByText('Add a location.')).toBeVisible();
  await page.getByLabel('Location').fill('Great Hall');
  await button(page, 'POST EVENT').click();
  await expect(page).toHaveURL(new RegExp(`/event/${id}$`));
  expect(await countDrafts(page)).toBe(drafts - 1);
  await expect(page.getByRole('heading', { name: 'Lifecycle' })).toBeVisible();
});

test('a draft needs a start, and the end has to make sense', async ({ page }) => {
  await page.goto('/club/1/event/new');
  await button(page, 'SAVE DRAFT').click();
  for (const text of ['Add a title for this event.', 'Pick a start date.', 'Pick a start time.']) await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByText('Add a location.')).toHaveCount(0);
  await atEveryWidth(page, () => expectGoodLayout(page));

  await page.getByLabel('Event title').fill('X');
  await page.getByLabel('Starts').fill('2031-03-05');
  await page.getByLabel('Start time').fill('17:00');
  await page.getByLabel('End time').fill('16:00');
  await button(page, 'SAVE DRAFT').click();
  await expect(page.getByText('The end has to be after the start.')).toBeVisible();
  await page.getByLabel('End time').fill('');
  await page.getByLabel('Ends').fill('2031-03-06');
  await button(page, 'SAVE DRAFT').click();
  await expect(page.getByText('Pick an end time.')).toBeVisible();
});

test('a posted event is edited from its page, sending only what changed', async ({ page }) => {
  await page.goto('/event/13');
  await expect(page.getByRole('link', { name: 'EDIT EVENT' })).toBeVisible();
  const before = await event(page, 13);
  await page.getByRole('link', { name: 'EDIT EVENT' }).click();
  await expect(page.getByLabel('Event title')).toHaveValue('Girls Who Code — Club Fair');
  await expect(page.getByLabel('Start time')).toHaveValue('17:00');
  await expect(button(page, 'POST EVENT')).toHaveCount(0);
  await expect(button(page, 'SAVE DRAFT')).toHaveCount(0);

  await page.getByLabel('RSVP link (optional)').fill('forms.gle/x');
  await button(page, 'SAVE CHANGES').click();
  await expect(page.getByText('This must be a link that starts with http:// or https://.')).toBeVisible();

  await page.getByLabel('RSVP link (optional)').fill(before.rsvpLink);
  await page.getByLabel('Location').fill('Room 9');
  const sent = page.waitForRequest((request) => request.method() === 'PATCH');
  await button(page, 'SAVE CHANGES').click();
  expect((await sent).postDataJSON()).toEqual({ event: { location: 'Room 9' } });
  await expect(page).toHaveURL(/\/event\/13$/);
  await expect(page.getByText('Room 9').first()).toBeVisible();
  expect(await event(page, 13)).toEqual({ ...before, location: 'Room 9', updatedAt: expect.any(String) });
});

test('saving says what went wrong, and keeps what was typed', async ({ page }) => {
  await fillNew(page);
  const alert = page.getByRole('alert');
  for (const [rule, text] of [
    [500, 'We couldn’t save this event right now. Please try again.'],
    [0, 'We couldn’t save this event. Check your connection, then try again.'],
    [401, 'Your session has ended. Please sign in again.'],
  ] as const) {
    await changeApi(page, { 'POST /clubs/1/events': rule });
    await button(page, 'SAVE DRAFT').click();
    await expect(alert).toHaveText(text);
  }
  await expect(page.getByLabel('Event title')).toHaveValue('Lifecycle');
  await atEveryWidth(page, () => expectGoodLayout(page));
});

for (const width of [1440, 390]) {
  test(`cancelling an event at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/event/13');
    const dialog = page.getByRole('dialog');
    await button(page, 'Cancel event').click();
    await dialog.getByRole('button', { name: 'KEEP EVENT' }).click();
    await expect(dialog).toHaveCount(0);

    await changeApi(page, { 'PATCH /auth/events/13': 500 });
    await button(page, 'Cancel event').click();
    await dialog.getByRole('button', { name: 'CANCEL EVENT' }).click();
    await expect(page.getByRole('alert')).toHaveText('We couldn’t cancel this event right now. Please try again.');

    await changeApi(page, {});
    await button(page, 'Cancel event').click();
    await dialog.getByRole('button', { name: 'CANCEL EVENT' }).click();
    await expect(page.getByText('CANCELLED').filter({ visible: true }).first()).toBeVisible();
    await expect(button(page, 'Cancel event')).toHaveCount(0);
    expect((await event(page, 13)).status).toBe('cancelled');
    await expect(dialog).toHaveCount(0);
    await expectGoodLayout(page);
  });
}

test('the Manage tab edits drafts and events, and can fail', async ({ page }) => {
  await setApi(page, { 'GET /clubs/1/events/drafts': 500 });
  await page.goto('/club/1?tab=manage');
  await expect(page.getByRole('heading', { name: 'We couldn’t load this club’s events' })).toBeVisible();
  await changeApi(page, {});
  await button(page, 'TRY AGAIN').click();
  await expect(page.getByText('Hack Night').first()).toBeVisible();
  await page.locator('a[href="/event/30/edit"]').click();
  await expect(page.getByLabel('Event title')).toHaveValue('Hack Night');
  await expect(button(page, 'POST EVENT')).toBeVisible(); // still a draft
});

test('the form for people and links it is not for', async ({ page }) => {
  for (const [path, text] of [
    ['/club/2/event/new', 'You don’t manage this club'], ['/club/999/event/new', 'We couldn’t find that club'],
    ['/event/14/edit', 'You don’t manage this event'], ['/event/999/edit', 'We couldn’t find that event'],
    ['/club/1/event/new?draft=999', 'We couldn’t find that event'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: text })).toBeVisible();
    await atEveryWidth(page, () => expectGoodLayout(page));
  }
});

test('the form when its reads are slow, fail, or find an ended session', async ({ page }) => {
  for (const [path, api] of [['/club/1/event/new', 'GET /clubs/1'], ['/club/1/event/new', 'GET /me/clubs'], ['/event/13/edit', 'GET /auth/events/13']]) {
    await setApi(page, { [api]: 'hang' });
    await page.goto(path);
    await expect(page.getByText('Loading…')).toBeVisible();
    await setApi(page, { [api]: 500 });
    await page.reload();
    await expect(page.getByRole('heading', { name: /^We couldn’t load this (club|event)$/ })).toBeVisible();
    await atEveryWidth(page, () => expectGoodLayout(page));
    await changeApi(page, { [api]: 401 });
    await button(page, 'TRY AGAIN').click();
    await expect(page.getByRole('heading', { name: /^Sign in to/ })).toBeVisible();
  }
});

test('visitors and plain members see no manager controls', async ({ page }) => {
  await useRole(page, 'member');
  await page.goto('/event/13');
  await expect(page.getByRole('heading', { name: 'Girls Who Code — Club Fair' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('link', { name: /^EDIT/ })).toHaveCount(0);
  await expect(button(page, 'Cancel event')).toHaveCount(0);
});

test('typed times survive daylight saving changes', async ({ page }) => {
  await page.goto('/auth');
  const results = await page.evaluate(async () => {
    const path = '/src/lib/timezone.ts';
    const { wallTimeToUtcIso, utcIsoToWallTime } = await import(/* @vite-ignore */ path);
    return [['2027-03-14', '05:00'], ['2027-03-13', '22:00'], ['2027-11-07', '05:00'], ['2027-07-01', '00:00']].map(([date, time]) => {
      const iso = wallTimeToUtcIso(date, time);
      return [iso, utcIsoToWallTime(iso)];
    });
  });
  expect(results).toEqual([
    ['2027-03-14T09:00:00.000Z', { date: '2027-03-14', time: '05:00' }],
    ['2027-03-14T03:00:00.000Z', { date: '2027-03-13', time: '22:00' }],
    ['2027-11-07T10:00:00.000Z', { date: '2027-11-07', time: '05:00' }],
    ['2027-07-01T04:00:00.000Z', { date: '2027-07-01', time: '00:00' }],
  ]);
});
