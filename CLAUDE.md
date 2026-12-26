# pod — Angular Podcast Player

## Persistent brain (session memory)

Each major module has a `.brain/` directory with four markdown files that persist knowledge across Claude Code sessions:

```
.brain/
  architecture.md      — module structure, public API, key patterns, gotchas
  decisions.md         — ADRs: why things are the way they are
  handoff.md           — last session state (overwritten each /wrap-up)
  execution-plan.md    — in-progress work and dependency graph
```

**Two slash commands manage the lifecycle:**
- `/resume` — start of session: reads the brain and gives a structured briefing
- `/wrap-up` — end of session: updates all four brain files

Default module: `pod`

**Seeded modules:** pod (root)

## UI: omm-ui design rules

Before you build or change any screen, read `node_modules/omm-ui/AGENTS.md` and follow it.
It covers layout, which omm-ui component to use, tokens, motion, copy tone and error handling.
If a rule there conflicts with what this app needs, ask the user instead of working around
the library. App-specific exceptions to its layout rules are listed below; anything not
listed here is not an exception.

App exceptions:

- **Player bar and tab nav.** A persistent mini player bar sits above a bottom tab nav on
  every screen except Now Playing. It holds the episode title, play/pause and a seek bar,
  and nothing else: no skip, speed, time or stop controls.
- **Now Playing transport.** Now Playing shows play/pause, the playback-rate control and the
  seek bar together. There are no skip buttons in the app; skipping (-15/+30) is only in the
  system media controls.
- **Seek bars.** Now Playing and the mini player bar seek with the custom `app-wake-slider`
  (a row of bars with a drag "wake", `src/app/components/wake-slider/`), not a native
  `<input type="range">`. Keep it; it handles keyboard and the slider role itself. The mini
  player bar uses shorter bars (`[restHeight]`).
- **Inline row actions.** Episode rows and tiles carry their own play and
  download/remove buttons, and the rows of a podcast's episode list also a played/unplayed
  toggle; podcast rows carry subscribe/unsubscribe.
- **Reorderable downloads.** The downloads list is the play queue. Its rows have a drag
  handle that also moves the row with the arrow keys.
- **Home tile grid.** Home shows new episodes as a grid of artwork tiles.

If `node_modules/omm-ui/AGENTS.md` is missing, the installed omm-ui is older than the first
release that ships it. Upgrade the `omm-ui` tag in `package.json`.
