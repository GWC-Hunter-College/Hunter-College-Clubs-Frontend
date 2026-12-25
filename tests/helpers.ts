import type { BrowserContext, Page } from '@playwright/test';

export const TOKEN = 'design-only-access-token';
export const NORMAL_MODE = 'http://127.0.0.1:5175';

/** Exercise the app without internet. Only its optional web fonts are stubbed. */
export const stubFonts = (context: BrowserContext) =>
  context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.fulfill({ contentType: 'text/css', body: '' }));

/** Opens design mode as someone else than the default e-board member. */
export const useRole = (page: Page, role: 'guest' | 'user' | 'member' | 'eboard' | 'owner') =>
  page.addInitScript((value) => sessionStorage.setItem('design:role', value), role);

/** Makes mock endpoints fail (a status, or 0 for no connection), never answer ('hang'), or answer with given JSON. */
export const setApi = (page: Page, rules: Record<string, number | 'hang' | object>) =>
  page.addInitScript((value) => sessionStorage.setItem('design:api', value), JSON.stringify(rules));

/** Same, on a page that's already open. */
export const changeApi = (page: Page, rules: Record<string, number | 'hang' | object>) =>
  page.evaluate((value) => sessionStorage.setItem('design:api', value), JSON.stringify(rules));

/** Calls the mock API from the page, the way any code there would. */
export const call = (page: Page, method: string, path: string, options: { body?: unknown; signedIn?: boolean } = {}) =>
  page.evaluate(async ({ method, path, body, token }) => {
    const response = await fetch(`/__design_api${path}`, {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, json: await response.json() };
  }, { method, path, body: options.body, token: options.signedIn === false ? null : TOKEN });
