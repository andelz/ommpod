# Handoff — pod

> Overwritten at session end by /wrap-up.

## Session date
2026-12-26

## What was done this session
- Implemented `stable-episode-identity` and `minimal-phone-player` on `feature/minimal-phone-player`. Local commits only: nothing pushed, merged or deployed.
- Wrote `docs/ui-improvements/README.md` and `docs/voice-control/plan.md`. Proposals only.

## Checked
- 101 unit tests, build, `openspec validate --all --strict`.
- Production build in headless Chrome, 39 checks: upgrade from the `master` build, new publication, failed downloads, reordering by touch and keyboard, queue offline, restore, update check. Test feeds and audio came from a local server.

## Decided along the way
- Fixed, not in the plan: downloads could not be seeked back (ADR-012).
- Every download is checked for playability, not only unreadable ones.
- A download without a sign of life from the worker for about 40 seconds fails with a message.
- Home and the episode list read progress from memory instead of a second database read.
- A load without any episode does not trigger the carry-over, which would drop all positions.
- A restored episode loads its audio only when played.
- "Mark as unplayed" also deletes a position from a partial replay.
- With 200% text the page no longer grows past the screen. The tab bar still does (UI suggestion 4).

## Known limits
- If the app is ended during a download, audio the worker still finishes stays in the cache without being listed.
- If an old version of the app is open in a second tab during the upgrade, the new one waits until that tab is closed.

## What to do next (needs the user)
1. Real Android phone, minimal 5.2: locked and offline queue, Bluetooth headphones, lock-screen buttons, phone call.
2. Podcast Index `guid` check, stable 4.4: needs `PODCASTINDEX_KEY` and `PODCASTINDEX_SECRET` in `.env`.
3. Then archive both changes, merge and deploy. Older builds cannot open the new database.
4. Choose from the UI suggestions, and answer the three questions in the voice plan.
