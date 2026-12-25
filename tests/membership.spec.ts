import { test, expect } from '@playwright/test';
import { atEveryWidth, call, changeApi, setApi, stubFonts, useRole } from './helpers';
import { expectGoodLayout } from './layout';

test.beforeEach(({ context }) => stubFonts(context));

const PRIVATE = ['/my-clubs', '/create', '/event/create'];

test('private pages: loading, server error and retry', async ({ page }) => {
  await setApi(page, { 'GET /me/clubs': 'hang' });
  for (const path of PRIVATE) {
    await page.goto(path);
    await expect(page.getByText('Loading…').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Sign in to/ })).toHaveCount(0);
    await atEveryWidth(page, () => expectGoodLayout(page));
  }
});

for (const path of PRIVATE) {
  test(`${path}: server error, retry, and an ended session`, async ({ page }) => {
    await setApi(page, { 'GET /me/clubs': 500 });
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'We couldn’t load your clubs' })).toBeVisible();
    await atEveryWidth(page, () => expectGoodLayout(page));

    await changeApi(page, { 'GET /me/clubs': 401 });
    await page.getByRole('button', { name: 'TRY AGAIN' }).click();
    await expect(page.getByRole('heading', { name: /^Sign in to/ })).toBeVisible();
  });
}

test('my events and drafts can fail on their own', async ({ page }) => {
  await setApi(page, { 'GET /me/events': 500, 'GET /clubs/1/events/drafts': 500 });
  await page.goto('/my-clubs');
  await expect(page.getByRole('heading', { name: 'We couldn’t load your events' })).toBeVisible();
  await expect(page.getByText('Girls Who Code').first()).toBeVisible();
  await expect(page.getByText('No upcoming events')).toHaveCount(0);
  await page.goto('/event/create');
  await expect(page.getByRole('heading', { name: 'We couldn’t load your drafts' })).toBeVisible();
  await atEveryWidth(page, () => expectGoodLayout(page));
});

test('someone with no clubs', async ({ page }) => {
  await useRole(page, 'user');
  await setApi(page, { 'GET /me/clubs': { clubs: [] }, 'GET /me/events': { events: [] } });
  await page.goto('/my-clubs');
  await expect(page.getByText('You haven’t joined any clubs yet').first()).toBeVisible();
  await atEveryWidth(page, () => expectGoodLayout(page));
  await page.goto('/event/create');
  await expect(page.getByText('You don’t manage any clubs yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: /CONTINUE/ })).toBeDisabled();
  await page.goto('/create');
  await expect(page.getByText('You need to be an owner or on the e-board of a club to post events.')).toBeVisible();
});

test('joining and leaving say what went wrong', async ({ page }) => {
  await page.goto('/club/5');
  const join = page.getByRole('button', { name: '+ JOIN CLUB' });
  const alert = page.getByRole('alert');

  await changeApi(page, { 'POST /clubs/5/members/me': 500 });
  await join.click();
  await expect(alert).toHaveText('We couldn’t join this club right now. Please try again.');
  await atEveryWidth(page, () => expectGoodLayout(page));
  await changeApi(page, { 'POST /clubs/5/members/me': 0 });
  await join.click();
  await expect(alert).toHaveText('We couldn’t join this club. Check your connection, then try again.');
  await changeApi(page, { 'POST /clubs/5/members/me': 401 });
  await join.click();
  await expect(alert).toHaveText('Your session has ended. Please sign in again.');

  // Already a member, thanks to another tab: the page catches up instead of complaining.
  await changeApi(page, {});
  expect((await call(page, 'POST', '/clubs/5/members/me')).status).toBeLessThan(300);
  await join.click();
  const joined = page.getByRole('button', { name: /JOINED/ });
  await expect(joined).toBeVisible();
  await expect(alert).toHaveCount(0);

  const leave = async () => {
    await joined.click();
    await page.getByRole('menuitem', { name: /leave/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /LEAVE/ }).click();
  };
  await changeApi(page, { 'DELETE /clubs/5/members/me': 500 });
  await leave();
  await expect(alert).toHaveText('We couldn’t leave this club right now. Please try again.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await changeApi(page, {});
  await leave();
  await expect(join).toBeVisible();
});

test('a failed membership check does not pretend the visitor is not a member', async ({ page }) => {
  await setApi(page, { 'GET /me/clubs': 500 });
  await page.goto('/club/1');
  await expect(page.getByRole('alert')).toContainText('We couldn’t check your membership of this club.');
  await expect(page.getByRole('button', { name: '+ JOIN CLUB' })).toHaveCount(0);
  await changeApi(page, {});
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.getByRole('button', { name: /JOINED/ })).toBeVisible();
});

test('the sign-in card is never hidden behind the header', async ({ page }) => {
  await useRole(page, 'guest');
  for (const path of [...PRIVATE, '/club/create', '/club/1/event/new']) {
    await page.goto(path);
    const title = page.getByRole('heading', { name: /^Sign in to/ });
    await expect(title).toBeVisible();
    await atEveryWidth(page, async () => {
      const card = await title.locator('..').boundingBox();
      const bar = await page.locator('[class*="_bar_"], [class*="_nav_"]').first().boundingBox();
      expect(bar!.y, 'the top bar').toBe(0);
      expect(card!.y, path).toBeGreaterThanOrEqual(bar!.height);
      await expectGoodLayout(page);
    });
  }
});
