# Architecture — pod

## Overview
A standalone Angular 20 podcast player PWA that searches iTunes for podcasts, manages subscriptions in IndexedDB, streams/downloads episodes with a service-worker cache, and provides a media player with playback progress tracking.

**Root:** `./`
**Build:** `ng build`
**Test:** `ng test`
**Dev server:** `ng serve --port 4711`

---

## Key exports

| Export | Description |
|--------|-------------|
| `App` | Root component — bottom-tab navigation (library, search, downloads) + player bar |
| `LibraryComponent` | Shows subscribed podcasts |
| `EpisodeListComponent` | Episodes for a selected podcast (shared by library & search routes) |
| `SearchComponent` | iTunes podcast search |
| `DownloadsComponent` | Lists downloaded episodes |
| `NowPlayingComponent` | Full-screen player view |
| `PlayerBarComponent` | Mini player bar always visible at bottom |
| `WakeSliderComponent` | Port of Bencho's MIT "Wake slider" (`app-wake-slider`): thumbless row of bars, fast drags leave a decaying wake; horizontal or vertical, value tooltip while dragging, `(committed)` on release; ignores `[value]` updates mid-drag. Used for seeking in `NowPlayingComponent` |
| `PlayerService` | Central audio playback: state from audio events, queue continuation, restore after restart, kept speed, media session |
| `EpisodeActionsService` | Download, remove and played/unplayed for any list, with confirmations and error messages |
| `CarryOverService` | Moves state from position-based to stable episode IDs, once per podcast |
| `PersistenceService` | All IndexedDB access (`pod-db`, version 4) |
| `PodcastSearchService` | iTunes search API + feed loading: direct RSS first, Podcast Index (via `/api`) as fallback |
| `LibraryService` | Subscriptions, saved positions and completion marks, live in signals |
| `DownloadService` | Downloads through the service worker, checked for playability; their order is the play queue |
| `HomeComponent` | Home screen — new episodes from subscribed podcasts |
| `FeedService` | Aggregates recent episodes across subscriptions, cached, with background refresh |
| `DurationPipe` | Formats seconds to HH:MM:SS |
| `Podcast` / `Episode` / `PlayerState` | Core data models |

---

## Key patterns

- **Zoneless** — uses `provideZonelessChangeDetection()`, all state via Angular signals
- **Standalone components** — no NgModules; every component is `standalone: true`
- **Lazy routes** — all page components loaded via `loadComponent()`
- **Persistence** — IndexedDB for all data; localStorage only for language and playback speed
- **Service worker for downloads** — `public/sw.js` wraps Angular's worker; one `MessageChannel` per request, with a sign of life every 5s during downloads
- **Feed fallback** — feeds are fetched directly; ones the browser cannot read are looked up in the Podcast Index through the Netlify function `netlify/functions/podcast-index.mjs` (`/api/episodes`, `/api/podcast`), which holds the API secret (ADR-009)
- **Lucide icons** — icon library via `lucide-angular`
- **Layout design tokens** — CSS custom properties for sizes, touch targets, artwork dimensions; mobile overrides at `max-width: 480px`
- **OnPush / signal-driven** — `ChangeDetectionStrategy.OnPush` on root; signals drive all reactive state

---

## i18n / assets
- Static assets in `public/` (icons, manifest images)
- Texts in `public/i18n/{en,de}.json` (ngx-translate)

## Tests
- `karma.conf.js` allows autoplay, because the player specs play real clips. Helpers, including a database per spec: `src/app/testing.ts`
