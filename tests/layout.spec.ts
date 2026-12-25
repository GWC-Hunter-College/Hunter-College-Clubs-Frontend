import { test, expect } from '@playwright/test';
import { WIDTHS, expectGoodLayout } from './layout';

test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.fulfill({ contentType: 'text/css', body: '' }));
});

const PAGES = [
  ['home', '/', 'CLUBS & EVENTS'],
  ['events', '/events', 'EVERYTHING COMING UP'],
  ['clubs', '/clubs', 'FIND YOUR CLUB'],
  ['club', '/club/1', 'Girls Who Code'],
  ['club-manage', '/club/1?tab=manage', 'Girls Who Code'],
  ['event', '/event/13', 'Girls Who Code — Club Fair'],
  ['my-clubs', '/my-clubs', 'YOUR CLUBS & EVENTS'],
  ['create', '/create', 'START SOMETHING'],
  ['event-create', '/event/create', 'WHO’S HOSTING?'],
  ['event-form', '/club/1/event/new', 'NEW EVENT'],
  ['event-edit', '/event/13/edit', 'EDIT EVENT'],
  ['club-form', '/club/create', 'NEW CLUB'],
] as const;

for (const [device, viewport] of Object.entries(WIDTHS)) {
  test.describe(`${device} (${viewport.width}px)`, () => {
    test.use({ viewport });
    for (const [name, path, text] of PAGES) {
      test(`${name} fits: no sideways scroll, no cut-off buttons`, async ({ page }, testInfo) => {
        await page.goto(path);
        await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await page.screenshot({ path: testInfo.outputPath(`${name}-${device}.png`), fullPage: true });
        await expectGoodLayout(page);
      });
    }
  });
}

// The check itself has to be able to fail.
for (const [problem, css, message] of [
  ['sideways overflow', 'main p { width: 700px }', /sticks out of the page/],
  ['a squeezed button', 'main button { flex: none !important; width: 60px !important; overflow: hidden }', /JOIN CLUB.*text wider than itself/],
  ['a covered button', 'body::after { content: ""; position: fixed; inset: 0; z-index: 9999 }', /is covered/],
] as const) {
  test(`the layout check catches ${problem}`, async ({ page }) => {
    await page.setViewportSize(WIDTHS.phone);
    await page.goto('/club/5');
    await expect(page.getByRole('button', { name: '+ JOIN CLUB' })).toBeVisible();
    await page.addStyleTag({ content: css });
    await expect(expectGoodLayout(page)).rejects.toThrow(message);
  });
}
