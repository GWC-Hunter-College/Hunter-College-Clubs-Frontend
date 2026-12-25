import { expect, type Page } from '@playwright/test';

export const WIDTHS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1024, height: 768 },
  desktop: { width: 1440, height: 1000 },
} as const;

/**
 * Fails if the page scrolls sideways, or a button is cut off or covered. The body hides sideways
 * overflow, so this looks at where things really are instead of trusting the page's scroll width.
 */
export async function expectGoodLayout(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    const name = (el: Element) =>
      `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}"> "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`;
    const visible = (el: Element) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && style.opacity !== '0';
    };
    // Things inside a sideways scroller, or decoration its card clips on purpose, are fine.
    const clipper = (el: Element) => {
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
        if (getComputedStyle(up).overflowX !== 'visible') return up;
      }
      return null;
    };
    const scrolls = (el: Element | null) => el !== null && ['auto', 'scroll'].includes(getComputedStyle(el).overflowX);

    if (document.documentElement.scrollWidth > width) found.push(`the page is ${document.documentElement.scrollWidth}px wide in a ${width}px window`);
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el) || clipper(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.right > width + 1 || box.left < -1) found.push(`${name(el)} sticks out of the page (${Math.round(box.left)} to ${Math.round(box.right)})`);
    }

    const startY = window.scrollY;
    for (const button of document.querySelectorAll('button, a[href], [role="button"], [role="tab"]')) {
      if (!visible(button) || button.closest('[aria-hidden="true"]')) continue;
      const clip = clipper(button);
      if (scrolls(clip)) continue;
      // Links wrapped around decorative art may be cropped by design, real buttons may not.
      const isButton = button.tagName === 'BUTTON' || /_btn_|button/i.test(button.getAttribute('class') ?? '');
      if (!isButton) continue;
      if (getComputedStyle(button).pointerEvents === 'none') continue;
      const own = button.getBoundingClientRect();
      const label = document.createRange();
      label.selectNodeContents(button);
      const text = label.getBoundingClientRect();
      if (text.width > 0 && (text.left < own.left - 1 || text.right > own.right + 1)) found.push(`${name(button)} has text wider than itself`);
      button.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = button.getBoundingClientRect();
      const edge = clip?.getBoundingClientRect();
      if (edge && (box.right > edge.right + 1 || box.left < edge.left - 1 || box.bottom > edge.bottom + 1 || box.top < edge.top - 1)) found.push(`${name(button)} is cut off by ${name(clip!)}`);
      for (const x of [box.left + 6, box.left + box.width / 2, box.right - 6]) {
        const top = document.elementFromPoint(x, box.top + box.height / 2);
        if (!top || !button.contains(top)) {
          found.push(`${name(button)} is covered${top ? ` by ${name(top)}` : ' or off screen'}`);
          break;
        }
      }
    }
    window.scrollTo({ top: startY, behavior: 'instant' });
    return found;
  });
  expect(problems).toEqual([]);
}
