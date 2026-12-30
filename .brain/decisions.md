# Decisions — pod

Architectural decisions and rationale. Each entry: **date · decision · why**.

---

## ADR-001 · Zoneless Angular with signals
**Date:** pre-setup
**Decision:** Use `provideZonelessChangeDetection()` with Angular signals instead of zone.js
**Why:** Simpler mental model, better performance, aligns with Angular's future direction
**Consequence:** All state must be managed via signals; no zone-based automatic change detection

## ADR-002 · localStorage for all persistence
**Date:** pre-setup
**Decision:** Store subscriptions, progress, completed episodes, and download metadata in localStorage
**Why:** No backend needed — keeps the app fully client-side and offline-capable
**Consequence:** Data is per-browser, no sync across devices

## ADR-003 · Service worker for offline audio
**Date:** pre-setup
**Decision:** Use a custom service worker (`audio-sw.js`) to cache downloaded episodes
**Why:** Enables true offline playback without a backend; SW intercepts audio URLs transparently
**Consequence:** Download/playback logic depends on SW registration; fallback to native download when SW unavailable

## ADR-004 · CORS proxy fallback chain for RSS
**Date:** pre-setup
**Decision:** Try direct fetch → corsproxy.io → allorigins when loading RSS feeds
**Why:** Many podcast RSS feeds lack CORS headers; multiple proxies improve reliability
**Consequence:** Depends on third-party proxy services for feeds without CORS

## ADR-005 · Home screen as default route
**Date:** 2026-03-23
**Decision:** Replace `/library` with `/home` as the default landing page. Home originally showed genre-based recommendations; superseded by ADR-008, it now shows new episodes from the user's subscriptions.
**Why:** A landing page that answers "what's new?" beats dropping users straight into their existing library
**Consequence:** Users with no subscriptions see a welcome state pointing at search — browsing for podcasts lives on `/search`, not on home

## ADR-006 · Layout design tokens with mobile media query
**Date:** 2026-03-23
**Decision:** Centralize layout dimensions (touch targets, artwork sizes, padding, progress bar heights) as CSS custom properties in `:root`, overridden at `max-width: 480px`
**Why:** Ensures consistent sizing across all components and makes mobile responsiveness a single-point-of-change
**Consequence:** All component SCSS must use tokens instead of hardcoded values

## ADR-007 · Remove Solid Pod integration
**Date:** 2026-04-22
**Decision:** Drop `SolidAuthService` / `SolidDataService` / `SolidSyncService`, the `@inrupt/*` packages, and the Solid Pod section of the Settings UI. The `LibraryService.lastChange` hook (only consumed by sync) is removed with them.
**Why:** The Solid-based remote sync didn't pan out; a different persistence / sync layer will be introduced later.
**Consequence:** The app is back to IndexedDB-only (via `PersistenceService`) — no cross-device sync until the replacement lands. Stale localStorage keys `pod-solid-issuer` and `pod-sync-queue` may linger in users' browsers; they're harmless and will be overwritten by whatever comes next.

## ADR-008 · Remove discovery
**Date:** 2026-09-17
**Decision:** Drop `DiscoveryService`. The home screen shows only new episodes from the user's subscriptions; it never surfaces recommendations. Supersedes the recommendations half of ADR-005.
**Why:** Home should answer "what's new in what I follow?" Recommendations made it a second, noisier browse surface competing with `/search`, and the genre-search heuristic behind them was weak. The service had already been orphaned — no component, route, or i18n key referenced it.
**Consequence:** Finding new podcasts is `/search` only. `PodcastSearchService` stays — `SearchComponent`, `EpisodeListComponent`, and `FeedService` all use it.

## ADR-009 · Podcast Index behind a Netlify function replaces the public CORS proxies
**Date:** 2026-12-16
**Decision:** Feed loading is direct fetch first, then a lookup in the Podcast Index through the app's own Netlify function (`netlify/functions/podcast-index.mjs`, `/api/episodes` and `/api/podcast`). corsproxy.io and allorigins are gone. Supersedes ADR-004.
**Why:** corsproxy.io started answering every request with 401 (API key required) and allorigins timed out, so every feed without CORS headers failed. The Podcast Index signs requests with a secret, which cannot ship in the browser bundle, hence the function.
**Consequence:** The app has a small server part and softens ADR-002's "no backend": the deploy needs `PODCASTINDEX_KEY` and `PODCASTINDEX_SECRET`, and the local dev server forwards `/api` to the deployed site (`proxy.conf.json`); only work on the function itself needs `netlify dev`. Direct stays first on purpose: it is the freshest source, and episode identity is still position-based, so a podcast should keep one source (the index lists newest first and may lag the feed). Revisit the order once `stable-episode-identity` has landed. Feeds that are both unreadable by the browser and missing from the index (private feeds) fail.

## ADR-010 · Page downloads episodes itself when no service worker runs
**Date:** 2026-12-30
**Decision:** Without an active worker, `DownloadService` streams the audio into the worker's cache (`pod-audio-v1`) from the page and plays it from a blob URL. Replaces the native download link fallback in ADR-003.
**Why:** Browsers ignore `<a download>` for other sites and played the episode in a new tab, while the app listed it as downloaded.
**Consequence:** Downloads work before the worker is ready. Servers without CORS headers (about half of popular shows) still need the worker and give no measurable progress, so `main.ts` registers `sw.js?dev` on the dev server: the same worker without ngsw's app-shell caching. At startup, listed downloads without stored audio are now dropped with or without a worker.

<!-- Add new decisions below -->
