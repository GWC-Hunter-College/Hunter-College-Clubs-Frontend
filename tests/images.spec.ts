import { test, expect, type Page } from '@playwright/test';
import { atEveryWidth, call, changeApi, stubFonts } from './helpers';
import { expectGoodLayout } from './layout';

test.beforeEach(({ context }) => stubFonts(context));

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pick = (page: Page, file: string | { name: string; mimeType: string; buffer: Buffer } = 'public/logo.png') => page.locator('input[type=file]').setInputFiles(file);
const clubEvents = async (page: Page, title: string) =>
  (await call(page, 'GET', '/clubs/1/events?when=upcoming&limit=100')).json.events.filter((event: { title: string }) => event.title === title);

async function fillEvent(page: Page) {
  await page.goto('/club/1/event/new');
  await page.getByLabel('Event title').fill('With Flyer');
  await page.getByLabel('Starts').fill('2031-03-05');
  await page.getByLabel('Start time').fill('17:00');
  await page.getByLabel('Location').fill('Lab');
}

test('an event is posted with its flyer and alt text', async ({ page }) => {
  await fillEvent(page);
  const altText = page.getByLabel('Alt text');
  await expect(altText).toBeDisabled(); // it can only be saved with a flyer
  await pick(page);
  await altText.fill('Purple Girls Who Code logo');

  const puts: Array<{ type?: string; authorization?: string }> = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT') puts.push({ type: request.headers()['content-type'], authorization: request.headers().authorization });
  });
  await button(page, 'POST EVENT').click();
  await expect(page).toHaveURL(/\/event\/\d+$/);
  await expect(page.getByRole('img', { name: 'Purple Girls Who Code logo' }).first()).toBeVisible();
  expect(puts).toEqual([{ type: 'image/png', authorization: undefined }]); // never the visitor's token
});

for (const failing of ['PUT storage', 'confirm']) {
  test(`a flyer that fails at "${failing}" is retried without a second event`, async ({ page }) => {
    await fillEvent(page);
    await pick(page);
    // The ids aren't known yet, so a failing confirm is made by the first one that comes.
    if (failing === 'confirm') {
      await page.evaluate(() => {
        const real = window.fetch;
        window.fetch = (input, init) => {
          if (!String(input).endsWith('/confirm')) return real(input, init);
          window.fetch = real;
          return Promise.reject(new TypeError('Failed to fetch'));
        };
      });
    } else await changeApi(page, { 'PUT storage': 403 });

    await button(page, 'POST EVENT').click();
    await expect(page.getByRole('alert')).toHaveText(/^Your event is saved, but its flyer isn’t\. We couldn’t upload the flyer/);
    await atEveryWidth(page, () => expectGoodLayout(page));
    expect(await clubEvents(page, 'With Flyer')).toHaveLength(1);

    await changeApi(page, {});
    await button(page, 'SAVE CHANGES').click();
    await expect(page).toHaveURL(/\/event\/\d+$/);
    const events = await clubEvents(page, 'With Flyer');
    expect(events).toHaveLength(1);
    expect(events[0].thumbnailUrl).toBeTruthy();
  });
}

test('a flyer is replaced from the edit form, and only when a new one is picked', async ({ page }) => {
  await page.goto('/event/13/edit');
  const altText = page.getByLabel('Alt text');
  await expect(altText).toHaveValue('Girls Who Code — Club Fair demo flyer');
  await expect(altText).toBeDisabled();
  await expect(page.getByText('To change it, upload the flyer again.')).toBeVisible();
  const before = (await call(page, 'GET', '/events/13')).json.event;

  await pick(page);
  await altText.fill('New flyer');
  await button(page, 'SAVE CHANGES').click();
  await expect(page).toHaveURL(/\/event\/13$/);
  await expect(page.getByRole('img', { name: 'New flyer' }).first()).toBeVisible();
  const after = (await call(page, 'GET', '/events/13')).json.event;
  expect(after.thumbnailUrl).not.toBe(before.thumbnailUrl);
});

test('files can be dropped, and only PNG or JPG is taken', async ({ page }) => {
  await page.goto('/club/create');
  await expect(page.getByText('Drop a file here, or click to upload')).toBeVisible();
  const drop = (name: string, type: string) => page.evaluate(({ name, type }) => {
    const data = new DataTransfer();
    data.items.add(new File(['x'], name, { type }));
    const zone = [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Drop a file here'))!;
    zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  }, { name, type });
  await drop('notes.pdf', 'application/pdf');
  await expect(page.getByRole('alert')).toHaveText('Use a PNG or JPG file.');
  await atEveryWidth(page, () => expectGoodLayout(page));
  await drop('logo.png', 'image/png');
  await expect(page.getByText('logo.png')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

async function fillClub(page: Page, name: string) {
  await page.goto('/club/create');
  await page.getByLabel('Club name').fill(name);
  await page.getByText('WOMEN IN STEM', { exact: true }).click();
}
const clubsCalled = async (page: Page, name: string) =>
  (await call(page, 'GET', '/clubs?verified=all')).json.clubs.filter((club: { name: string }) => club.name === name);

test('a club is created with its logo', async ({ page }) => {
  await fillClub(page, 'Logo Club');
  await pick(page);
  await button(page, 'CREATE CLUB').click();
  await expect(page).toHaveURL(/\/club\/\d+$/);
  await expect(page.getByText('owner', { exact: true })).toBeVisible();
  const [club] = await clubsCalled(page, 'Logo Club');
  expect(club).toMatchObject({ tags: ['women in stem'], verified: false, thumbnailUrl: expect.any(String) });
  await expect(page.locator(`img[src="${club.thumbnailUrl}"]`).first()).toBeVisible();
});

test('a logo that fails to upload is retried without a second club', async ({ page }) => {
  await fillClub(page, 'Retry Club');
  await pick(page);
  await changeApi(page, { 'PUT storage': 0 });
  await button(page, 'CREATE CLUB').click();
  await expect(page.getByRole('heading', { name: 'Your club is created, but its logo isn’t saved' })).toBeVisible();
  await expect(page.getByText('We couldn’t upload it. Check your connection, then try again.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'CONTINUE WITHOUT A LOGO' })).toBeVisible();
  await atEveryWidth(page, () => expectGoodLayout(page));

  await changeApi(page, {});
  await button(page, 'TRY AGAIN').click();
  await expect(page).toHaveURL(/\/club\/\d+$/);
  const clubs = await clubsCalled(page, 'Retry Club');
  expect(clubs).toHaveLength(1);
  expect(clubs[0].thumbnailUrl).toBeTruthy();
});

test('creating a club says what went wrong', async ({ page }) => {
  await fillClub(page, 'Girls Who Code');
  await button(page, 'CREATE CLUB').click();
  await expect(page.getByText('There\'s already a club called Girls Who Code.')).toBeVisible();
  await page.getByLabel('Club name').fill('x'.repeat(256));
  await button(page, 'CREATE CLUB').click();
  await expect(page.getByText('This must be at most 255 characters.')).toBeVisible();
  await page.getByLabel('Club name').fill('Fine');
  await changeApi(page, { 'POST /clubs': 500 });
  await button(page, 'CREATE CLUB').click();
  await expect(page.getByRole('alert')).toHaveText('We couldn’t create this club right now. Please try again.');
  await atEveryWidth(page, () => expectGoodLayout(page));
});
