# Proposal

## Why

pod has no specs. Every future change has nothing to be measured against, and behavior that matters (feed deduplication, offline reconciliation, update timing) lives only in code comments. This change records the app's current behavior as-is, so later changes can be expressed as deltas against a known baseline.

## What Changes

- No runtime behavior changes. Only spec files are added.
- Each capability describes what the app does today, including known defects (listed below), written faithfully rather than corrected.
- Known issues recorded as current behavior, each to be fixed by its own follow-up change:
  - **Position-based episode identity**: an episode's identity is derived from its position in the feed, so a newly published episode shifts the identity of all older ones, and stored progress, completion and download state attach to the wrong episode.
  - **Download fallback without a service worker**: the browser's native file download is triggered and the episode is listed as downloaded, although it cannot be played offline in the app.
  - **Error responses stored as downloads**: when the audio server answers with an error status, the worker stores that response and reports the download as successful, so the episode is listed as downloaded but does not play.
  - **Inconsistent skip intervals**: system media controls skip -15/+30 seconds, while in-app controls offer different intervals depending on the view.
  - **Speed resets on a new episode**: a newly started or loaded episode plays at 1x while the speed control still shows the previously chosen speed.
  - **Stale playing state**: when audio stops without going through the app's controls (selecting another episode while one plays, or a pause from outside the app), the controls keep showing "playing" and the first play/pause press does nothing audible. The update banner also stays hidden, and the system media controls act inverted.
  - **Offline update check reports up to date**: a manual update check that cannot reach the server shows the up-to-date message instead of a failure.

## Capabilities

### New Capabilities
- `podcast-discovery`: searching the podcast directory and loading a podcast's episodes from its RSS feed.
- `subscriptions`: subscribing to and unsubscribing from podcasts, including duplicate detection across sources.
- `opml-exchange`: exporting subscriptions as OPML and importing subscriptions from an OPML file.
- `home-feed`: the home screen's list of recent episodes across all subscriptions, with caching and background refresh.
- `playback`: playing, pausing, seeking and changing the speed of an episode, including mini player, full player and system media controls.
- `listening-progress`: remembering where the user stopped in each episode and which episodes are finished.
- `offline-downloads`: downloading episodes for offline listening, listing and removing them, and keeping the list consistent with stored audio.
- `app-lifecycle`: installing the app and being offered new app versions.
- `preferences`: language, theme and storage settings.

### Modified Capabilities
- None.

## Impact

- Adds `openspec/specs/<capability>/spec.md` for each capability above on archive.
- No code, API, dependency or data changes.
