# Pages (Routes)

This doc describes each route-level page: purpose, data flow, and the API endpoints it calls.
Routes are declared in `src/App.tsx`. The app shell (top nav/footer on desktop, top bar/tab bar
on mobile) wraps every page below via `src/components/shell/AppShell.tsx`.

Every page shows "Loading…" while its data is on the way, a message with TRY AGAIN when it fails,
and its own text when there's nothing to show (`src/components/ui/LoadState.tsx`).

## `/` Home
File: `src/pages/Home.tsx`

Purpose:
- Hero with a static strip of the next few upcoming events' flyers
- Grid of upcoming events, sorted by start date

Data:
- `GET /events?when=upcoming` (unauthenticated). Cancelled events are left out here

Key components: `src/components/Home/Hero.tsx`, `src/components/ui/EventTile.tsx`

## `/events` Events
File: `src/pages/Events.tsx`

Purpose:
- Searchable agenda of every upcoming event, grouped by month and day

Data:
- `GET /events?when=upcoming` (unauthenticated)

Key components: `src/components/ui/EventRow.tsx`, `src/components/ui/Agenda.tsx`

## `/clubs` Clubs
File: `src/pages/Clubs.tsx`

Purpose:
- Browse verified clubs, search by name or topic

Data:
- `GET /clubs` (unauthenticated), which lists only verified clubs

Key components: `src/components/ui/ClubCard.tsx`

## `/club/:clubId` Club
File: `src/pages/Club.tsx`

Purpose:
- Club header (logo, membership control, stats, role, bio, tags)
- Tabs: Events (upcoming + past, grouped by semester), Board (coming soon), Announcements
  (coming soon), Manage (eboard/owner only — drafts and upcoming events with status)

Data:
- `GET /clubs/:clubId` (unauthenticated)
- `GET /clubs/:clubId/events?when=upcoming` (unauthenticated)
- `GET /clubs/:clubId/events?when=past` (unauthenticated), 50 at a time. The API gives no total, so
  the count reads "50+" until the last page is loaded
- `GET /clubs/:clubId/events/drafts` (authenticated), only for the club's e-board and owners
- `GET /me/clubs` (authenticated), to derive the viewer's role
- `POST` / `DELETE /clubs/:clubId/members/me` (authenticated), join/leave

Key components: `src/components/Club/ClubHeader.tsx`, `Tabs.tsx`, `EventsTab.tsx`, `BoardTab.tsx`,
`ManageTab.tsx`

## `/event/:eventId` Event
File: `src/pages/Event.tsx`

Purpose:
- Gallery (flyer + extra images), host, status (past/cancelled), when/where, actions
  (RSVP/add-to-calendar/share for upcoming; view-photos/share for past; share-only for
  cancelled), about, and a manager bar for the e-board and owners of any of its clubs, with edit
  and cancel (after a confirmation)

Data:
- `GET /events/:eventId` (unauthenticated)
- `GET /me/clubs` (authenticated), to show the manager bar when applicable
- `PATCH /auth/events/:eventId` (authenticated), to cancel

Key components: `src/components/Event/Gallery.tsx`, `WhenWhereCard.tsx`, `ManagerBar.tsx`,
`SharePopover.tsx`

## `/my-clubs` My Clubs
File: `src/pages/MyClubs.tsx`

Purpose:
- Signed in: stat cards, a grid of your clubs (with each one's next event and role), and a
  searchable agenda of upcoming events across all your clubs
- Signed out: a blurred-preview sign-in gate (`src/components/ui/Gate.tsx`)

Data:
- `GET /me/clubs` (authenticated)
- `GET /me/events` (authenticated)

## `/create` Create hub
File: `src/pages/Create.tsx`

Purpose:
- Two options: start a club, or post an event (disabled, with a caption, if the viewer manages
  no clubs)
- Signed out: sign-in gate

Data:
- `GET /me/clubs` (authenticated), to decide whether the event option is enabled

## `/event/create` New event, step 1
File: `src/pages/EventCreateStep1.tsx`

Purpose:
- Pick a club the viewer owns or is e-board of (preselected when there's only one), or resume a
  draft from any of those clubs
- Signed out: sign-in gate

Data:
- `GET /me/clubs` (authenticated)
- `GET /clubs/:clubId/events/drafts` (authenticated) per managed club

## `/club/:clubId/event/new` and `/event/:eventId/edit` Event form
File: `src/pages/EventForm.tsx`

Purpose:
- Basics, when/where, flyer (dropzone), locked options (more photos, co-hosting — both show a
  "not available yet" notice), details, and a live preview that mirrors the posted result
- `?draft=:eventId` on the first route picks up a draft, and saving or posting updates that draft
- The second route edits a posted event, with SAVE CHANGES. For a draft it's the same as `?draft=`
- Even a draft needs a title and a start. Without an end, an event lasts two hours
- Signed out: sign-in gate; not a manager of the club or event: not-allowed panel

Data:
- `GET /clubs/:clubId` (unauthenticated) and `GET /me/clubs` (authenticated), for a new event
- `GET /auth/events/:eventId` (authenticated), for one that exists
- `POST /clubs/:clubId/events` (authenticated), to save a new one
- `PATCH /auth/events/:eventId` (authenticated), to save one that exists
- The flyer upload in [api.md](api.md#uploading-images), after saving

## `/club/create` New club
File: `src/pages/ClubForm.tsx`

Purpose:
- Basics, logo (dropzone), topics (up to three), and a live "how it looks on Discover" preview
- Signed out: sign-in gate

Data:
- `POST /clubs` (authenticated) — creates the club and makes the viewer its owner
- The logo upload in [api.md](api.md#uploading-images), after creating

## `/auth` Auth Debug
File: `src/pages/Auth.tsx`

Unchanged by the redesign. Dev-only page to inspect auth status and tokens; avoid displaying raw
tokens in production builds.
