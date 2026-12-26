# Proposal

## Why

pod should be a rock solid, minimalistic podcast player, used mainly as an installed PWA on a phone. Today playback stops after every episode, the player is empty after the phone kills the app, and several known defects make the controls or the downloads list show something that is not true. The player also carries more controls than a phone screen needs.

## What Changes

- The downloads list becomes the play queue: newest download on top, reorderable by hand. When a downloaded episode ends, the one below it plays. A streamed episode stops at its end.
- Finished episodes are removed from the downloads automatically.
- The last episode comes back paused, at its position, after a reload or after the phone killed the app.
- Pauses from outside the app, such as putting the headphones in their case, are shown correctly, do not start the next episode, and do not resume by themselves.
- **BREAKING** (controls): no skip buttons in the app. The mini player is reduced to title, play/pause and seek bar; stop is gone. The lock screen and headphones keep -15/+30.
- One playback speed for all episodes, kept across episodes and reloads.
- An episode can be marked as played or unplayed by hand in its podcast's episode list.
- A failed download shows an error and is never listed as downloaded.
- A manual update check while offline reports a failure.
- Stated as deliberate limits: the first 50 items per feed, data only on the device, Android first.

Six of the seven known defects from the archived `baseline-specs` are resolved here. The seventh, position-based episode identity, is resolved by `stable-episode-identity`, **which must land first**: this change deletes audio and advances the queue by episode identity, so a shifted identity would remove or play the wrong episode.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `playback`: queue continuation, restore after reload, truthful playing state, kept speed, reduced controls.
- `offline-downloads`: queue order, automatic removal, honest failures.
- `listening-progress`: positions also saved on pause, seek and backgrounding; manual played toggle.
- `app-lifecycle`: Android-first support, update banner between episodes, offline update check.
- `podcast-discovery`: the 50-item cap is stated as deliberate.
- `preferences`: data staying on the device is stated.

## Impact

- Code: `player.service.ts`, `download.service.ts`, `library.service.ts`, `persistence.service.ts`, `update.service.ts`, `public/sw.js`, the player bar, Now Playing, Downloads and episode row components, and both i18n files.
- Data: `pod-db` gets a new version after the one in `stable-episode-identity`, for the queue order and the last loaded episode.
- Docs: the "Player bar" and "Now Playing transport" exceptions in `CLAUDE.md` describe skip, rate and stop controls that this change removes or moves.
- No new dependencies: `@angular/cdk` is already installed and covers reordering.
