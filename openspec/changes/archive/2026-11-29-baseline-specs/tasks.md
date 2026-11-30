# Tasks

Verify against a production build served locally (`ng build`, then serve `dist/`), since the offline worker is disabled in `ng serve`. Where a scenario cannot practically be checked by hand (timings, eviction), confirm it in code and note that in the task when checking it off. Any mismatch is fixed in the spec, not the code (as-is baseline).

## 1. Discovery and library

- [x] 1.1 Walk through every scenario in `specs/podcast-discovery/spec.md` (search, blank term, failed search, episode list, deep link without context, feed fallback) and verify each matches the app or correct the spec (verified in Chromium against the production build: search, blank term, results, toggle, episode list, 50-item cap, all-sources-fail, deep link in a new tab; proxy success path, failed search and parsing fallbacks confirmed in code; corrected deep link, proxy order, enclosure and title fallback)
- [x] 1.2 Walk through every scenario in `specs/subscriptions/spec.md`, including subscribing to the same feed via http/https and trailing slash, and verify each matches the app or correct the spec (verified live: subscribe, persistence, library, unsubscribe cancel, http/uppercase/trailing-slash duplicate via OPML; normalization and durable-storage request confirmed in code; added normalization limits and state kept on unsubscribe)
- [x] 1.3 Export and re-import an OPML file and import a nested OPML from another podcast app, verifying every scenario in `specs/opml-exchange/spec.md` or correcting the spec (verified live: export, re-import of the export, nested import with duplicate, already-subscribed and failing feed, invalid file; corrected in-file dedupe counting and failure conditions)

## 2. Home and playback

- [x] 2.1 Verify `specs/home-feed/spec.md`: welcome state, 12-entry limit, cached list with refreshing indicator on return, fresh load after subscription change; confirm the 10-minute reuse in code (verified live: welcome, 12 tiles, stored list with refreshing indicator after reload, no fetch on in-session return, fresh load after subscription change; 10-minute reuse, merge rule and arrow keys confirmed in code; clarified merge rule, added first-load backfill gap)
- [x] 2.2 Verify `specs/playback/spec.md` in the mini player and full player (skips, speed cycling and selection, stop, track click, reload clears state) (verified live: play/pause, mini and full player skips and speeds, speed reset on a new episode, stale playing state after selecting another episode, reload clears state; track-click math and seek clamping confirmed in code; system media controls deferred, see Deferred verification)
- [x] 2.3 Verify `specs/listening-progress/spec.md`: resume after reload, completion at episode end, progress in lists; confirm the 5-second save rule and the seek-backwards scenario in code (verified live: save within 5 s, resume after reload, completion at end deletes position and shows completed mark; 5-second rule and seek-backwards confirmed in code; clarified scope and duration source)

## 3. Offline, lifecycle and settings

- [x] 3.1 Verify `specs/offline-downloads/spec.md` with the worker running: download progress, offline playback, removal with and without confirmation; confirm startup reconciliation and the no-worker fallback by running `ng serve` (worker off) or in code (verified live with worker: download, immediate indicator, artwork caching, offline playback and seek, removal cancel/confirm; progress steps, reconciliation and no-worker fallback confirmed in code; corrected error-response mechanism, fallback behavior, Downloads marker)
- [x] 3.2 Verify `specs/app-lifecycle/spec.md`: manual check offline, install banner and dismissal in Chromium, unknown route redirects to Home (verified live: offline check reports up to date (spec corrected), install banner, dismissal persists while Settings keeps the install entry, unknown route opens Home; banner hold during playback, visibility checks and install-API branches confirmed in code; second-build and Firefox/Safari checks deferred, see Deferred verification)
- [x] 3.3 Verify `specs/preferences/spec.md`: language switch persists, theme options persist and follow the device, storage usage and protection status shown (verified live: German persists, dark persists, system follows live device changes, storage usage and unprotected status with button; protection request confirmed in code; corrected untranslated labels, zero downloads figure, no-API case)

## 4. Consistency checks

- [x] 4.1 Run `openspec validate baseline-specs --strict` after any spec correction and verify it passes
- [x] 4.2 Confirm the known issues in `proposal.md` still match the flagged requirements in the specs after corrections, and verify each issue has a follow-up change or a recorded decision to defer it (seven issues, each matched to a flagged requirement; dispositions approved in design.md, Known Issue Dispositions)

## Deferred verification

Deferred on 2026-11-29 by decision: these need hardware or browsers that were not available. The behavior was confirmed by reading the code, so the specs stay as written until a manual check says otherwise.

- System media controls (playback, "System media controls"): lock-screen and hardware play/pause/skip on a device with media session support. Also check the inverted play/pause while the playing state is stale.
- Update banner held during playback (app-lifecycle, "New version prompt"): deploy a second build while an episode plays; the banner should appear only after an in-app pause, stop or end.
- No install offer in Firefox and Safari (app-lifecycle, "Install offer", scenario "Unsupported browser").

## Workflow follow-up

- Archive the change so the specs move to `openspec/specs/`, then confirm `openspec list --specs` shows all nine capabilities.
- Open a change for stable episode identity (with migration of stored progress, completion and download records).
- Update `.brain/architecture.md` at the next `/wrap-up`: storage is IndexedDB, not localStorage, and the service list is out of date.
