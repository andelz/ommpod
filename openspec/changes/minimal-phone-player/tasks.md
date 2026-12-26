# Tasks

Prerequisite: `stable-episode-identity` is implemented and archived.

## 1. Truthful player

- [ ] 1.1 Derive the playing state from the audio element's events and give the media session explicit play and pause actions. Verify with player specs: an external pause shows as paused, selecting another episode needs one press to start, and media-session pause while paused does nothing.
- [ ] 1.2 Build queue continuation on `ended` (design.md, "Advance on the same audio element"). **Check it on a real Android phone, locked and offline, before continuing.** Verify with specs: next below, last entry, streamed episode, next episode failing, and a pause never advancing.
- [ ] 1.3 Apply the speed to every load and store it. Verify with specs for the next episode and for a reload.
- [ ] 1.4 Save the position on pause, seek, episode change and backgrounding. Verify with a spec for each trigger.
- [ ] 1.5 Store the current episode and restore it paused at startup. Verify with specs: restored position, nothing after the queue ended, and no playback by itself.

## 2. Downloads as queue

- [ ] 2.1 Add the new `pod-db` version with the queue order and the last loaded episode. Verify with a persistence spec that an upgraded database keeps its records and their order.
- [ ] 2.2 Put new downloads on top and make entries movable by touch and keyboard. Verify with specs for the order after a download, a move and a reload.
- [ ] 2.3 Remove finished downloads after the next episode has started. Verify with a spec that the right episode is removed and the right one plays.
- [ ] 2.4 Report failed downloads and never list them, including the playability check for unreadable responses. Remove the browser-download fallback. Verify with specs for error status, unplayable response, full storage and no worker.

## 3. Screens

Read `node_modules/omm-ui/AGENTS.md` first. It was missing on 2026-12-26; if it still is, install dependencies or upgrade `omm-ui` as `CLAUDE.md` says.

- [ ] 3.1 Reduce the mini player to title, play/pause and seek bar. Remove the skip buttons from Now Playing. Verify with component specs that no skip, stop or mini-player speed control is left.
- [ ] 3.2 Add the played/unplayed toggle to the rows of a podcast's episode list. Verify with specs for both directions, for a download and for the current episode.
- [ ] 3.3 Add the new texts to `en.json` and `de.json` and remove unused ones.
- [ ] 3.4 Update the "Player bar" and "Now Playing transport" exceptions in `CLAUDE.md`.

## 4. App lifecycle

- [ ] 4.1 Hold the update banner while the queue moves on, and report a manual check while offline as failed. Verify with update service specs.

## 5. Integration

- [ ] 5.1 Run `ng test` and `ng build`, and verify both succeed with no new warnings.
- [ ] 5.2 On a real Android phone with the installed production build, verify:
  - three downloads play through while locked and in flight mode
  - Bluetooth headphones put in their case pause the episode, and reconnecting them does not resume it
  - lock-screen play, pause, -15 and +30 work
  - a phone call pauses the episode and the controls show it
  - ending the app from the app switcher brings the episode back paused at its position
- [ ] 5.3 Run `openspec validate minimal-phone-player --strict` and verify it passes.

## Workflow follow-up

- Archive the change after review, and record the queue model in `.brain/decisions.md` at the next `/wrap-up`.
