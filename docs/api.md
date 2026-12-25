# API

How the site talks to the backend. The backend's own docs are the contract: see
[`api/`](https://github.com/GWC-Hunter-College/Event-Management-System/tree/staging/api) in the
Event-Management-System repository.

## One place for every call

All of it is in `src/api/`. Pages and components never call `fetch` themselves.

| File | What it has |
| --- | --- |
| `client.ts` | `request`, which adds the address and the token, and `ApiError`, which every failure becomes |
| `index.ts` | `createApi`, with one typed function per endpoint |
| `types.ts` | The JSON the backend sends and takes, exactly |

`src/types/` turns that JSON into the shapes the pages use, such as `Event` and `Club`.

- **To read something in a page**, use a hook from `src/hooks/`. They're built on `useLoad`, which
  gives `data`, `error`, `loading` and `reload`.
- **To change something**, get the functions from `useApi()` and catch the `ApiError`.
- **To add an endpoint**, add its JSON to `types.ts`, a function to `index.ts`, and the same
  behavior to `src/mocks/handlers.ts`.

## Address

`VITE_API_BASE_URL`, set when the site is built. Staging and production each build with their own.
Design mode ignores it and uses the mock at `/__design_api`.

## Tokens

Signed-in calls send `Authorization: Bearer <access token>`, from the Cognito session. The token is
read at the moment of each call, so a renewed one is picked up by itself. If there's no session, the
call fails as a 401 without a request.

## Errors

The backend answers with `{"error": "…"}`, plus `errors` when fields of the request were wrong.
Either way the page gets an `ApiError`:

| `status` | Meaning |
| --- | --- |
| 0 | No usable answer: offline, blocked by CORS, not JSON, or no address set |
| 400 | Something in the request was wrong. `fields` says which part, when it's known |
| 401 | Not signed in, or the session ended |
| 403 | Signed in, but not allowed |
| 404 | It doesn't exist, or the visitor can't know that it does |
| 409 | It clashes with something that exists, such as a club's name |
| 500 and up | The backend's fault |

Pages show the sign-in gate on a 401. When an action fails, `actionError` in `src/api/messages.ts` picks
what to say.

## Endpoints in use

| Endpoint | Signed in | Used by |
| --- | --- | --- |
| `GET /events` | | Home, Events |
| `GET /events/{eventId}` | | Event |
| `GET /clubs` | | Clubs |
| `GET /clubs/{clubId}` | | Club, New event |
| `GET /clubs/{clubId}/events` | | Club |
| `GET /me/clubs` | ✓ | My Clubs, and wherever the visitor's role matters |
| `GET /me/events` | ✓ | My Clubs |
| `POST` and `DELETE /clubs/{clubId}/members/me` | ✓ | Club: join and leave |
| `POST /clubs` | ✓ | New club |
| `GET /clubs/{clubId}/events/drafts` | ✓ e-board and owners | Club's Manage tab, New event |
| `POST /clubs/{clubId}/events` | ✓ e-board and owners | New event |
| `GET` and `PATCH /auth/events/{eventId}` | ✓ e-board and owners of any of its clubs | Event form for drafts and edits, and cancelling on Event |
| `POST /auth/events/{eventId}/thumbnails`, then `POST /clubs/{clubId}/events/{eventId}/thumbnails/confirm` | ✓ e-board and owners of any of its clubs | Event form's flyer |
| `POST /clubs/{clubId}/thumbnails`, then `…/thumbnails/confirm` | ✓ e-board and owners | New club's logo |

## Uploading images

`uploadFlyer` and `uploadLogo` do three things: ask for a link, `PUT` the file to it, and confirm.
The link goes straight to the storage bucket, works for a minute, and never gets the visitor's token.
**The bucket's CORS rules have to allow `PUT` with a `Content-Type` header from the site's address.**

The event or club is saved before its image. If the image then fails, trying again only updates what
exists, so there's never a second event or club. Alt text can only be saved together with a flyer, and
nothing can remove a flyer or logo yet.

## Worth knowing

- **Saving an event sends only what changed**, so two managers editing at once don't undo each other.
- **An event's status only moves forward:** a draft can be posted, a posted event cancelled, and a
  cancelled one posted again (no screen does that last one yet). Nothing goes back to a draft.
- **Clubs start unverified.** The public lists leave out unverified clubs and their events. A new
  club still opens by its link and shows in My Clubs.
- **Lists have no total.** They come in pages of up to 100, and a page that isn't full is the last.
- **Drafts are never in a public list.** Only the drafts endpoint has them.
- **Image links stop working after about an hour.** Never store one.
- **Topics are lowercase keys**, such as `women in stem`. The chips show them in capitals.
