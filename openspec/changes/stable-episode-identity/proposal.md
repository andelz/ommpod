# Proposal

## Why

An episode's identity is its podcast plus its position in the feed. When a podcast publishes, every older episode moves down one place, so saved positions, completion marks and download records attach to the wrong episode. This happens most weeks for every subscribed podcast and silently corrupts the user's listening history. The baseline approved this as the one known issue to fix with its own change (archived `baseline-specs`, Known Issue Dispositions).

## What Changes

- Episode identity is derived from the feed item's own identifier (its RSS `guid`), falling back to the audio URL, so it no longer changes when new episodes are published. It is the same whether the episodes come from the feed itself or from the Podcast Index.
- State already stored under position-based identities (saved positions, completion marks, download records) is carried over once per podcast to the new identities, so the user keeps what the app shows today.
- The home screen's stored list is discarded once after the upgrade, because its entries carry old identities. Home loads fresh once, then caches as before.
- Home reads saved positions after its feeds have loaded, so carried-over positions show on the first visit after the upgrade.
- **BREAKING** (stored data): episode identifiers in device storage change format. There is no server or exported data that refers to them; OPML export holds no episode data.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `podcast-discovery`: "Episode identity by feed position" is replaced by a stable identity taken from the feed item.
- `listening-progress`: "State is keyed by episode identity" no longer shifts on new episodes; stored state is carried over from position-based identities on upgrade.
- `offline-downloads`: download records follow the stable identity, including records stored before the upgrade.
- `home-feed`: the stored list is discarded once on upgrade, and saved positions are read after the list is loaded.

## Impact

- Code: `podcast-search.service.ts` (identity derivation), `persistence.service.ts` (database version bump, migration bookkeeping store), a migration step on the episode-fetch path, `library.service.ts` (in-memory completion set after migration), `download.service.ts` (in-memory download list after migration), `home.component.ts` (progress read order).
- Data: IndexedDB `pod-db` moves from version 2 to 3. The `progress`, `completed` and `downloads` records are re-keyed per podcast, and `feed-cache` is cleared once.
- The Podcast Index endpoint already returns each episode's `guid`; only the app's reading of it changes. No API, dependency or service-worker changes. Cached audio is keyed by URL and is unaffected.
