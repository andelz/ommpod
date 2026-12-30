# Design

## Context

See proposal.md (Why). Facts in the current code that shape the approach:

- Episode IDs are built in `podcast-search.service.ts` as `${podcast.id}-${i}`. Here `i` is the item's index among the feed's first 50 `<item>`s, counted *before* items without an enclosure are dropped.
- IndexedDB `pod-db` is at version 2 with these stores:
  - `progress` (key `episodeId`)
  - `completed` (key `episodeId`)
  - `downloads` (key `id`; it holds the whole `Episode`, including `audioUrl` and `podcastId`)
  - `feed-cache` (the home list, whose entries embed episode IDs)
  - `subscriptions`
- Progress and completion records hold only an ID, with no audio URL or title, so the only way to map them to an episode is by position.
- Podcast IDs are numeric iTunes IDs or `feed-<hash>` for OPML imports that weren't matched, so they never contain `|`.
- Two in-memory copies read stored IDs at startup and keep them for the session: `LibraryService.completedEpisodes` and `DownloadService.downloadedEpisodes`.
- Home reads its progress snapshot in parallel with `loadFeed()`. The episode list reads progress after `fetchEpisodes()` resolves.
- Tests run in Karma on Chrome, so real IndexedDB is available.

## Goals / Non-Goals

**Goals:**
- One place derives episode identity, and one place migrates stored state. Every caller that fetches episodes gets migrated IDs, with no per-view handling.
- The migration is idempotent, safe when the same podcast is loaded concurrently (home and its episode list), and atomic per podcast.

**Non-Goals:**
- Recovering state that was already shifted before the upgrade. The carry-over keeps what the app shows today; it does not try to undo earlier shifts.
- Migrating state for podcasts whose feed never loads again, such as unsubscribed podcasts. Their old records stay and are harmless.
- Supporting a database downgrade (see Migration Plan).

## Decisions

### Identity format: `<podcastId>|g:<guid>`, falling back to `<podcastId>|u:<audioUrl>`
- The `guid` is trimmed. If it is empty or missing, the audio URL is used. If a second item in the same feed would get an ID already taken, it falls back to `|u:<audioUrl>`.
- The `|` separator and the `g:`/`u:` tags make new IDs impossible to confuse with old `${podcastId}-${n}` IDs. The migration relies on that.
- *Alternative*: the bare `guid`. Rejected, because GUIDs like "1" collide across podcasts.
- *Alternative*: hash the GUID into a short key. Rejected: no storage pressure justifies it, and readable keys make debugging and test assertions easier.
- *Alternative*: title plus publication date. Rejected, because publishers edit titles and dates. Every kept item has an audio URL, so the URL is always available as a fallback.

### Carry-over by position, once per podcast, on the episode-fetch path
- A new migration step runs inside `fetchEpisodes(podcast)` after parsing and before returning. This is the single path used by home and the episode list.
- For each parsed episode, the parser also returns its original item index (`legacyIndex`, the same `i` the old code used). For a podcast that has not been migrated yet, one `readwrite` transaction over `progress`, `completed`, `downloads` and the new `migrations` store does the following:
  - re-keys each `progress` and `completed` record `${podcastId}-${legacyIndex}` to the episode's new ID
  - deletes the podcast's remaining old-format `progress` and `completed` records, which are unreachable
  - re-keys each `downloads` record with this `podcastId` and an old-format ID: by matching `audioUrl` to a parsed episode, otherwise to `${podcastId}|u:<audioUrl>`
  - writes `{ podcastId, migratedAt }` to `migrations`
- Old-format detection is exact per podcast: the key equals `${podcastId}-` followed by digits and contains no `|`.
- A per-podcast in-flight promise prevents double runs when home and the episode list fetch the same podcast at once.
- *Alternative*: migrate everything at startup. Impossible, because the new IDs need the feed's GUIDs.
- *Alternative*: drop old state. Rejected, because it discards progress users see today.
- *Alternative*: map progress by audio URL. Impossible, because those records don't hold one.

### Explicit `migrations` store, not "migrate while old keys exist"
- A per-podcast marker makes the carry-over happen exactly once.
- Inferring "not yet migrated" from leftover old keys would re-run the position mapping after the next publication and repeat the original defect.

### Database version 3 upgrade: create `migrations`, clear `feed-cache`
- The stored home list embeds old IDs and old episode objects. Clearing it once is simpler than rewriting it, and it costs one loading state (home-feed spec, "First visit after the upgrade").

### Update in-memory copies after migration
- The migration step returns two old-to-new ID maps: one for progress and completion, one for downloads. Downloads are matched by audio URL, so the same old ID can stand for a different episode there, and one shared map would mix them up.
- `LibraryService` renames matching entries in `completedEpisodes` and in its live `progress`, and `DownloadService` renames matching entries in `downloadedEpisodes`.
- Both services expose a small `applyIdMap(map)` method, so the migration step needs no knowledge of their internals. It waits for the service's initial read from storage, which may still return old IDs.
- `PlayerService` follows the rename when a download is already loaded, so its position is not saved under the old ID again.

### Home shows live progress and waits for the library
- Home no longer reads progress itself: its tiles follow `LibraryService.progress`, so renaming that signal's entries covers the first visit after the upgrade. The second read planned here originally is not needed.
- `FeedService.loadFeed()` waits for the library's initial read. Without that, an app start on home could find no subscriptions yet and stay empty; the slower database upgrade made this likely.

### Episode IDs in page URLs
- IDs now often contain a URL. The episode list navigates with `['.', id]`, because the router splits the first command at slashes.
- `ngsw-config.json` sets `navigationUrls`: Angular's default does not treat paths containing dots as pages, so reloading a details page offline would fail.

## Risks / Trade-offs

- [A publisher changes GUIDs, for example after a hosting move] → those episodes lose their state. Accepted: this is rare, compared with the current defect, which fires on every publication.
- [A podcast published between its last pre-upgrade view and its first post-upgrade load] → its carried-over state lands on the positions shown now, which is the same mis-attribution the old app would show. Accepted, and stated in the listening-progress spec.
- [A podcast ID ends up containing `-<digits>` and prefixes another podcast's ID] → detection matches exactly `${podcastId}-\d+` per podcast, and iTunes IDs are digits only. A collision would need `feed-<hash>` IDs that differ only in a numeric suffix, which the fixed-length hash rules out. A unit test covers this.
- [The migration fails part-way] → the single transaction aborts as a whole, no marker is written, and it retries on the next load.
- [Home briefly shows no progress for a not-yet-migrated podcast during a refresh] → the renamed live progress corrects it within the same visit.
- [A details page open during the upgrade keeps the old ID from the browser history] → progress made from that page is stored under the old ID and not shown elsewhere. Accepted: it ends when the page is left.
- [A feed answers with no episodes] → the carry-over waits for the next load that has some, instead of dropping the stored state.

## Migration Plan

- Ship as a normal release. The version 3 upgrade runs when the new app first opens the database, and the per-podcast carry-over runs lazily as feeds load.
- **No rollback across the schema:** an older build opening version 3 fails with `VersionError`, and the persistence layer would stop working. If a rollback is needed, ship a forward fix that keeps version 3, not the old build. The service worker's update prompt makes an accidental downgrade unlikely, because old builds are not served once the new one is active.
- Leftover old-format records for podcasts that never load again are left in place. A later cleanup could delete them; it is not needed for correctness.
