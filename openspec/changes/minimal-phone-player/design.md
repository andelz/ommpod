# Design

## Context

See proposal.md (Why). Facts in the current code that shape the approach:

- `PlayerService` owns one `Audio` element. It sets `isPlaying` in its own methods and on `playing`, but has no `pause` listener. That is the cause of the stale playing state.
- The media session's play and pause actions both call `togglePlay()`, so they act inverted while the state is stale.
- `loadSource()` sets `playbackRate` before `audio.load()`, which resets it to `defaultPlaybackRate` (1).
- Download records are whole `Episode` objects keyed by ID, without a download date or order. New downloads are put on top in memory only; after a reload the list is in ID order.
- `sw.js` retries a failed or non-OK CORS download with `no-cors`. The status of that opaque response cannot be read.

## Goals / Non-Goals

**Goals:**
- What the controls and the downloads list show is always true.
- The queue advances with the screen locked and without a network connection.

**Non-Goals:**
- Sleep timer, automatic downloads, sync, and episodes beyond a feed's first 50 items (decided 2026-12-26).
- A queue separate from the downloads, or queueing episodes that are not downloaded.

## Decisions

### Queue membership is decided when the episode ends
If the ended episode is in the downloads at that moment, playback continues with the one below it. How playback was started does not matter, so an episode that was streamed and then downloaded while playing counts as queued. The next entry is determined before the finished one is removed.
- *Alternative*: remember where playback was started. Rejected, because it adds hidden state the user cannot see.

### The audio element is the only source of the playing state
`isPlaying` follows the element's `play`, `playing`, `pause` and `ended` events. The media session's play and pause actions call explicit play and pause, not a toggle. Only `ended` advances the queue; `pause` never does.

### Advance on the same audio element, inside the `ended` handler
Mobile browsers may refuse playback that a page starts in the background. Reusing the element that was just playing, with as little asynchronous work as possible before `play()`, gives the best chance. Storage work (completion, removal) runs after `play()` has been called for the next episode. Saved positions are kept in memory, so the hand-over does not wait for storage at all.

### Speed
Set both `defaultPlaybackRate` and `playbackRate`, so a load cannot reset the speed. Store the choice on the device.

### Storage
- Download records get an explicit order value. On upgrade, existing records keep the order in which they were listed.
- The last loaded episode is stored as a whole `Episode`, so it can be restored offline and without its feed. Its audio is loaded only when the user presses play: loading it at startup would use data, and show an error when offline. Its position comes from the existing progress records.

### Downloads that cannot be read are checked by loading them
A response with a readable error status fails right away, without the `no-cors` retry. If the CORS request itself is blocked, the `no-cors` response is stored, then loaded into a separate audio element. The episode is added only once its metadata loads; otherwise the stored response is deleted and the download fails.
- *Alternative*: refuse all unreadable responses. Rejected, because many podcast hosts send no CORS headers.

All downloads are checked this way, not only unreadable ones: a login or error page can also arrive with a readable status 200.

### Seeking in downloads needs byte ranges
Found during implementation: Chrome only seeks in audio that the server offers in ranges. Readable downloads were stored without the headers that say so, so seeking back in them failed. `sw.js` now answers range requests for them itself. That also repairs downloads stored earlier.
- Unreadable (opaque) responses cannot be cut into ranges by the worker, but Chrome sees their original headers and handles them correctly, provided the server sent `Accept-Ranges: bytes`. All 19 well-known podcasts checked on 2026-12-26 do; for 10 of them the audio is unreadable to the app.

### A silent worker counts as a failed download
Browsers may stop a worker during a long download, and then no answer ever comes. The worker sends a sign of life every 5 seconds; after about 40 seconds of silence the download fails with a message.

### Offline update check
Angular's worker reports "no update" when it cannot reach the server, so the manual check looks at `navigator.onLine` first. A device that is connected but has no working internet can still get the up-to-date message.

## Risks / Trade-offs

- [Android may still block or delay the next episode while the phone is locked] → checked on a real device (task 5.2) before release. The hand-over to the next episode stays in one method, so it can be changed without touching the queue.
- [Chrome decides whether losing the headphones pauses the audio] → the app reacts correctly to the pause but cannot force it. Checked on a real device with Bluetooth headphones.
- [Automatic removal deletes audio the user may want to replay] → accepted: the episode can be streamed or downloaded again.
- [An unreadable download from a server without range support cannot be seeked, and starts from the beginning instead of its saved position] → accepted: none was found, and the app has no way to read such a file.
- [Android may show its own controls on the lock screen] → the app only controls the actions it registers.

## Migration Plan

- Ship after `stable-episode-identity`, with a higher `pod-db` version. As there, an older build cannot open the newer database, so problems are fixed forward.
