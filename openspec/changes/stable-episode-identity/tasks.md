# Tasks

## 1. Stable identity

- [x] 1.1 Add `guid` to `FeedItem` and `IndexedEpisode`, and fill it from the feed's `<guid>` and from the `guid` of `/api/episodes`. Derive episode IDs as `<podcastId>|g:<guid>`, falling back to `<podcastId>|u:<audioUrl>` for a missing or empty GUID and for every item whose GUID is repeated within the load. Keep only the first of items that still share an ID. Return each episode's original item index (`legacyIndex`) alongside it, without exposing it on the stored `Episode`. Verify by extending `podcast-search.service.spec.ts` to cover: GUID, missing GUID, empty GUID, repeated GUID (same IDs in either order), the same item twice, the same GUID in two podcasts, the same episodes from the feed and from the index in a different order getting the same IDs, and a new item at the top leaving older IDs unchanged.

## 2. Storage and migration

- [ ] 2.1 Bump `pod-db` to version 3. The upgrade creates the `migrations` store (key `podcastId`) and clears `feed-cache` when upgrading from version 2. Verify with a persistence spec that opens a version 2 database seeded with a feed-cache record, then checks the new store exists and the cache is empty.
- [ ] 2.2 Implement the per-podcast carry-over described in design.md (Carry-over by position):
  - one transaction over `progress`, `completed`, `downloads` and `migrations`
  - exact old-format matching
  - re-key by `legacyIndex`, and delete the podcast's unmatched old `progress` and `completed` records
  - re-key download records by `audioUrl`, otherwise to `|u:`
  - write the marker
  - return an old-to-new ID map; concurrent calls for the same podcast share one in-flight run

  Verify with specs for each case:
  - progress and completion re-keyed
  - unmatched records dropped
  - another podcast's records untouched, including the prefix case `12-3` vs `123-…`
  - downloads matched by URL and by fallback
  - episodes from the Podcast Index re-keyed by their position in its answer
  - a second run does nothing
  - concurrent calls run once
  - a failed transaction leaves no marker
- [ ] 2.3 Run the carry-over inside `fetchEpisodes()` before it returns, and apply the returned map through new `applyIdMap()` methods on `LibraryService` (`completedEpisodes`) and `DownloadService` (`downloadedEpisodes`). Verify with service specs that a completed or downloaded entry under an old ID is renamed in memory after a fetch, and that `isCompleted` gives the right answer for the new ID.

## 3. Home

- [ ] 3.1 Have `HomeComponent.loadData()` read `getAllProgress()` again after `feed.loadFeed()` resolves, keeping the immediate read. Verify with a component spec that progress written during the feed load shows on the tiles once the load finishes.

## 4. Integration

- [ ] 4.1 Run `ng test` and `ng build`, and verify both succeed with no new warnings.
- [ ] 4.2 Upgrade check against a production build served locally:
  - with the current `master` build, subscribe to a podcast, save progress on its third episode, complete its second, and download its first
  - switch to this change's build and reload
  - verify the episode list shows the same progress, completion and download as before; home loads fresh once and its tiles show the same state; Downloads still plays the episode offline and resumes at the saved position
- [ ] 4.3 Simulate a new publication. Serve a copy of a feed with one extra item added at the top, through a local feed URL subscribed via OPML. Verify that progress, the completed mark and the downloaded state stay on the same episodes in the episode list and on home (listening-progress, "Completed mark shifts" and "Home after a new episode").
- [ ] 4.4 Under `netlify dev`, load at least three real podcasts from both the feed and `/api/episodes`, and verify that shared episodes get the same IDs. If the index changes GUIDs, stop and revise design.md (Both sources go through the same derivation).
- [ ] 4.5 Run `openspec validate stable-episode-identity --strict` and verify it passes.

## Workflow follow-up

- Archive the change after review, so the main specs replace "Episode identity by feed position" with "Stable episode identity".
- At the next `/wrap-up`, record the identity format and the version 3 no-downgrade constraint in `.brain/decisions.md`.
