# Execution Plan — pod

> This file is **updated** at the end of every session by `/wrap-up`.

## Status legend
- `[ ]` pending
- `[~]` in progress
- `[x]` done
- `[!]` blocked (reason noted inline)

---

## Epic: Minimal phone player (planned 2026-12-26, to be run unattended)

Implements two OpenSpec changes, in this order. Their `tasks.md` files are the checklist; tick tasks there.

1. `openspec/changes/stable-episode-identity/`
2. `openspec/changes/minimal-phone-player/`

### Rules for the run
- Work on branch `feature/minimal-phone-player`, created from `specs/minimal-phone-player`. Commit after each numbered task group, only with build and tests green.
- Do not push, merge or deploy. A push to `master` deploys to production.
- Read `design.md` and the spec deltas of a change before its first task, and `node_modules/omm-ui/AGENTS.md` before any screen work.
- Decide small open points in the spirit of `openspec/config.yaml` and list them in `handoff.md`. If a spec turns out to be wrong or impossible, leave that task open, note why, and go on with what does not depend on it.
- Never tick a task that was not verified as it says. No skipped or weakened tests.

### Steps
- [x] A. Identity: `guid` through both sources, ID derivation, tests (stable 1.1)
- [x] B. Database version 3, carry-over, in-memory renames, tests (stable 2.1-2.3)
- [x] C. Home reads progress after the load (stable 3.1)
- [x] D. Player state, speed, position saving, restore, queue continuation (minimal 1.1-1.5). Restore and queue need the storage from minimal 2.1, so do 2.1 first
- [x] E. Queue order, automatic removal, honest download failures in `sw.js` and `DownloadService` (minimal 2.2-2.4)
- [x] F. Screens, texts in both languages, `CLAUDE.md` exceptions (minimal 3.1-3.4)
- [x] G. Update banner and offline check (minimal 4.1)
- [x] H. Browser check of the production build in headless Chrome, with a local server for test feeds and audio: upgrade from a `master` build, new episode published, download, queue offline, failed downloads, restore, reorder, screenshots at phone size in light and dark (stable 4.2-4.3)
- [x] I. Full tests, build, `openspec validate --all --strict`, review of the whole diff, then update `.brain/` and write `handoff.md`

### Needs the user afterwards
- [!] Real Android phone: locked and offline queue, Bluetooth headphones, lock-screen buttons, phone call (minimal 5.2)
- [!] Podcast Index `guid` check with real feeds: needs `PODCASTINDEX_KEY` and `PODCASTINDEX_SECRET` in `.env` (stable 4.4)
- [!] Archive both changes, merge and deploy, only after the two checks above

### Commands
```bash
npx ng build
CHROME_BIN=~/.local/bin/chrome-for-tests npx ng test --watch=false --browsers=ChromeHeadless
OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec@latest validate --all --strict
```
Before the run: 30 tests. After it: build passes, 101 of 101 tests pass.

---

## Epic: i18n / Translations

- [x] Install @ngx-translate/core and @ngx-translate/http-loader
- [x] Wire `provideTranslateService` + `provideTranslateHttpLoader` in `app.config.ts`
- [x] Create `public/i18n/en.json` and `de.json` with base component keys
- [x] Migrate all component templates to `| translate` pipe
- [~] Complete i18n files — missing home/update keys (`home.welcome.*`, `home.loading`, `home.subscribe`, `home.empty.*`, `home.update.*`)
- [ ] Add language switcher UI (nav or settings)
- [ ] Fix typo: `app.html` `class="home.update-banner"` → `class="update-banner"`

## Epic: Home Screen

- [x] Create `HomeComponent` (ts, scss)
- [x] Wire home route as default landing page
- [x] Add home nav icon to top bar
- [x] Design `home.component.html` template (subscription episode feed)
- [x] Internationalize home template
- [x] Remove `DiscoveryService` — home is the subscription feed only (ADR-008)
- [x] Welcome state for users with no subscriptions (points at search)
- [ ] Unit tests for HomeComponent

## Epic: PWA / Service Worker

- [x] Add SW update detection (`SwUpdate.versionUpdates`) with `updateAvailable` signal
- [x] Show update banner in `app.html` when update is ready
- [ ] Fix update banner CSS class typo
- [ ] Add `reload()` method to `App` (currently referenced in template but may be missing)

## Epic: Responsive / Mobile Polish

- [x] Add layout design tokens to `styles.scss`
- [x] Add mobile media query (`max-width: 480px`) with touch-friendly overrides
- [x] Refactor all component SCSS to use layout tokens
- [ ] Test on real mobile devices / emulators
- [ ] Accessibility audit (touch targets, contrast, focus indicators)

---

## Completed epics

_None yet._
