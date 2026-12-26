# Design

## Context

See proposal.md (Why). Facts in the current code that shape the approach:

- Episode IDs are built in `podcast-search.service.ts` as `${podcast.id}-${i}`. Here `i` is the item's index among the first 50 items of whichever source answered, counted *before* items without an enclosure are dropped.
- Items come from one of two sources since 2026-12-16 (ADR-009): the feed itself, or the Podcast Index when the feed cannot be read. Both are turned into `FeedItem`s, and `fetchEpisodes()` builds the IDs from those.
  - The feed gives items in its own order; the index gives the newest 50, newest first, and may lag behind the feed. The same episode can therefore have a different position in each.
  - `/api/episodes` returns `guid` (empty when missing), but neither `IndexedEpisode` nor `FeedItem` carries it yet.
  - The fallback also runs when a normally readable feed fails once, for example on a timeout, so one podcast can switch source between two loads.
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
- An episode has the same identity from either source, so switching source never moves state.
- One place derives episode identity, and one place migrates stored state. Every caller that fetches episodes gets migrated IDs, with no per-view handling.
- The migration is idempotent, safe when the same podcast is loaded concurrently (home and its episode list), and atomic per podcast.

**Non-Goals:**
- Recovering state that was already shifted before the upgrade. The carry-over keeps what the app shows today; it does not try to undo earlier shifts.
- Migrating state for podcasts whose feed never loads again, such as unsubscribed podcasts. Their old records stay and are harmless.
- Supporting a database downgrade (see Migration Plan).

## Decisions

### Identity format: `<podcastId>|g:<guid>`, falling back to `<podcastId>|u:<audioUrl>`
- The `guid` is trimmed. If it is empty or missing, the audio URL is used.
- If several items in one load share a `guid`, all of them use `|u:<audioUrl>`. Items that then still share an ID are the same audio listed twice, and only the first is kept.
- *Alternative*: let the first item keep the `guid` and only the later ones fall back. Rejected, because "first" depends on the order, which differs between the sources, and a new item reusing an old `guid` would take over the old episode's state.
- The `|` separator and the `g:`/`u:` tags make new IDs impossible to confuse with old `${podcastId}-${n}` IDs. The migration relies on that.
- *Alternative*: the bare `guid`. Rejected, because GUIDs like "1" collide across podcasts.
- *Alternative*: hash the GUID into a short key. Rejected: no storage pressure justifies it, and readable keys make debugging and test assertions easier.
- *Alternative*: title plus publication date. Rejected, because publishers edit titles and dates. Every kept item has an audio URL, so the URL is always available as a fallback.

### Both sources go through the same derivation
- `FeedItem` gets a `guid`. The feed parser reads it from the item's `<guid>`, the index branch from the `guid` field. IDs are built only in `fetchEpisodes()`, which does not know the source.
- The feed stays the first source: it is the freshest. ADR-009 asked to revisit this once identity is stable. With stable IDs a switch of source is harmless, so there is no reason to change the order.
- This assumes the index passes the `guid` on unchanged. Task 4.4 checks that against real feeds.

### Carry-over by position, once per podcast, on the episode-fetch path
- A new migration step runs inside `fetchEpisodes(podcast)` after parsing and before returning. This is the single path used by home and the episode list.
- For each parsed episode, the parser also returns its original item index (`legacyIndex`, the same `i` the old code used). For a podcast that has not been migrated yet, one `readwrite` transaction over `progress`, `completed`, `downloads` and the new `migrations` store does the following:
  - re-keys each `progress` and `completed` record `${podcastId}-${legacyIndex}` to the episode's new ID
  - deletes the podcast's remaining old-format `progress` and `completed` records, which are unreachable
  - re-keys each `downloads` record with this `podcastId` and an old-format ID: by matching `audioUrl` to a parsed episode, otherwise to `${podcastId}|u:<audioUrl>`
  - writes `{ podcastId, migratedAt }` to `migrations`
- `legacyIndex` is the position in the source that answered, because that is how the old code numbered episodes. For a feed the browser can never read, that is the index before and after the upgrade, so positions match.
- *Alternative*: carry over only when the feed itself answered. Rejected, because blocked feeds would never be carried over.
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
- The migration step returns two old-to-new ID maps: one for positions and completion marks (matched by position), one for downloads (matched by audio URL). They can disagree about the same old ID, because a download may have been stored when another episode held that position.
- `LibraryService` renames matching entries in `completedEpisodes`, and `DownloadService` renames matching entries in `downloadedEpisodes`.
- `PlayerService` renames the current episode. A download can be playing under its old ID while a feed loads, for example when the phone comes back online.
- All three expose a small `applyIdMap(map)` method, so the migration step needs no knowledge of their internals.
- Startup reconciliation of downloads judges the list as it is when the worker answers, not the list read at startup, so it cannot bring old IDs back.

### An empty answer does not count as the first load
- A load without any playable episode carries nothing over and sets no marker. It would drop every stored position for good because of one broken answer.

### Home shows progress from a live copy
- `LibraryService` holds all saved positions in a signal, and the carry-over renames them there like the completion marks. Home and the episode list read from it, so progress is right as soon as the carry-over is done.
- This replaces the first plan, a second `getAllProgress()` read after the feed load. The live copy was needed anyway for the play queue (see `minimal-phone-player`), and it also keeps the lists right after an episode is played or marked by hand.

## Risks / Trade-offs

- [A publisher changes GUIDs, for example after a hosting move] → those episodes lose their state. Accepted: this is rare, compared with the current defect, which fires on every publication.
- [A podcast published between its last pre-upgrade view and its first post-upgrade load] → its carried-over state lands on the positions shown now, which is the same mis-attribution the old app would show. Accepted, and stated in the listening-progress spec.
- [The one load that carries state over comes from a different source than the old state was numbered by: a readable feed fails just then, or the state of a blocked feed dates from the public proxies used before 2026-12-16] → positions usually still match, since most feeds are newest first. If the index lags, or the feed is ordered differently, state can land on the wrong episode, once. Accepted: old records do not say which source they came from. Downloads are matched by audio URL and are not affected.
- [The index gives a different audio URL than the feed for an item without a `guid`] → that episode gets a second identity when the source switches, so its state seems missing until the source switches back. Accepted: it needs a missing `guid` and a changed URL together, and state never lands on the wrong episode.
- [A podcast ID ends up containing `-<digits>` and prefixes another podcast's ID] → detection matches exactly `${podcastId}-\d+` per podcast, and iTunes IDs are digits only. A collision would need `feed-<hash>` IDs that differ only in a numeric suffix, which the fixed-length hash rules out. A unit test covers this.
- [The migration fails part-way] → the single transaction aborts as a whole, no marker is written, and it retries on the next load.
- [Home briefly shows no progress for a not-yet-migrated podcast during a refresh] → the live copy corrects it as soon as the carry-over is done.

## Migration Plan

- Ship as a normal release. The version 3 upgrade runs when the new app first opens the database, and the per-podcast carry-over runs lazily as feeds load.
- **No rollback across the schema:** an older build opening version 3 fails with `VersionError`, and the persistence layer would stop working. If a rollback is needed, ship a forward fix that keeps version 3, not the old build. The service worker's update prompt makes an accidental downgrade unlikely, because old builds are not served once the new one is active.
- Leftover old-format records for podcasts that never load again are left in place. A later cleanup could delete them; it is not needed for correctness.
