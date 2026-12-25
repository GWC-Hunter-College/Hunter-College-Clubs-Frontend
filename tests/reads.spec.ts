import { test, expect } from '@playwright/test';
import { atEveryWidth, changeApi, setApi, stubFonts, useRole } from './helpers';
import { expectGoodLayout } from './layout';

test.beforeEach(({ context }) => stubFonts(context));

const NO_EVENTS = { message: 'Successfully fetched 0 events', events: [] };
const NO_CLUBS = { message: 'Successfully fetched 0 clubs', clubs: [] };

// What each public page shows when its main read is slow, fails, or finds nothing.
for (const { path, api, failed, loaded, empty } of [
  { path: '/', api: 'GET /events', failed: 'We couldn’t load events', loaded: 'Robotics Open Build Lab', empty: [NO_EVENTS, 'No upcoming events yet.'] },
  { path: '/events', api: 'GET /events', failed: 'We couldn’t load events', loaded: 'Robotics Open Build Lab', empty: [NO_EVENTS, 'No upcoming events yet.'] },
  { path: '/clubs', api: 'GET /clubs', failed: 'We couldn’t load clubs', loaded: 'Robotics Club', empty: [NO_CLUBS, 'No clubs yet.'] },
  { path: '/club/5', api: 'GET /clubs/5', failed: 'We couldn’t load this club', loaded: 'Robotics Club', empty: null },
  { path: '/club/5', api: 'GET /clubs/5/events', failed: 'We couldn’t load upcoming events', loaded: 'Robotics Open Build Lab', empty: [NO_EVENTS, 'No upcoming events'] },
  { path: '/event/14', api: 'GET /events/14', failed: 'We couldn’t load this event', loaded: 'Robotics Open Build Lab', empty: null },
] as const) {
  test.describe(`${path} when ${api}`, () => {
    test('is slow', async ({ page }) => {
      await setApi(page, { [api]: 'hang' });
      await page.goto(path);
      await expect(page.getByText('Loading…').first()).toBeVisible();
      await atEveryWidth(page, () => expectGoodLayout(page));
    });

    test('fails, then works on TRY AGAIN', async ({ page }) => {
      await setApi(page, { [api]: 500 });
      await page.goto(path);
      await expect(page.getByRole('heading', { name: failed })).toBeVisible();
      await expect(page.getByText('Something went wrong on our side.').first()).toBeVisible();
      await atEveryWidth(page, () => expectGoodLayout(page));

      await changeApi(page, { [api]: 0 });
      await page.getByRole('button', { name: 'TRY AGAIN' }).first().click();
      await expect(page.getByText('Check your connection, then try again.')).toBeVisible();

      await changeApi(page, {});
      // The club page asks for upcoming and past events separately, so it can have two to retry.
      const retry = page.getByRole('button', { name: 'TRY AGAIN' });
      for (let left = await retry.count(); left > 0; left--) await retry.last().click();
      await expect(page.getByText(loaded).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'TRY AGAIN' })).toHaveCount(0);
    });

    if (empty) {
      test('finds nothing', async ({ page }) => {
        await setApi(page, { [api]: empty[0] });
        await page.goto(path);
        await expect(page.getByText(empty[1], { exact: true })).toBeVisible();
        await atEveryWidth(page, () => expectGoodLayout(page));
      });
    }
  });
}

test('clubs and events that do not exist', async ({ page }) => {
  for (const [path, text] of [
    ['/club/999', 'We couldn’t find that club.'], ['/club/abc', 'We couldn’t find that club.'],
    ['/event/999', 'We couldn’t find that event.'], ['/event/abc', 'We couldn’t find that event.'],
    ['/event/30', 'We couldn’t find that event.'], // a draft
  ]) {
    await page.goto(path);
    await expect(page.getByText(text)).toBeVisible();
  }
});

test('public pages work signed out', async ({ page }) => {
  await useRole(page, 'guest');
  for (const [path, text] of [['/', 'Robotics Open Build Lab'], ['/events', 'Robotics Open Build Lab'], ['/clubs', 'Robotics Club'], ['/club/5', '+ JOIN CLUB'], ['/event/14', 'Robotics Open Build Lab']]) {
    await page.goto(path);
    await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
  }
});

test('past events load a page at a time, and the count is exact only at the end', async ({ page }) => {
  await page.goto('/club/2');
  await expect(page.getByText('50+', { exact: true })).toBeVisible();
  await expect(page.getByText('50+ past events', { exact: true })).toBeVisible(); // no "since" yet
  await page.getByRole('button', { name: /SHOW PAST EVENTS/ }).click();
  await expect(page.getByRole('heading', { name: 'Study Jam #60', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Study Jam #1', exact: true })).toHaveCount(0);
  await atEveryWidth(page, () => expectGoodLayout(page));

  const more = page.getByRole('button', { name: /LOAD (FALL|SPRING|SUMMER) \d{4} AND EARLIER/ });
  await changeApi(page, { 'GET /clubs/2/events': 500 });
  await more.click();
  await expect(page.getByText('We couldn’t load more events right now. Please try again.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Study Jam #60', exact: true })).toBeVisible();

  await changeApi(page, {});
  await more.click();
  await expect(page.getByRole('heading', { name: 'Study Jam #1', exact: true })).toBeVisible();
  await expect(more).toHaveCount(0);
  await expect(page.getByText(/^\d+\+$/)).toHaveCount(0);
  await page.getByRole('button', { name: /HIDE PAST EVENTS/ }).first().click();
  await expect(page.getByText(/^6\d past events · since 20\d\d$/)).toBeVisible();
});
