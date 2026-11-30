# Design

## Context

No specs exist yet (see proposal.md - Why). The behavior described comes from reading the current services, components and the shipped service worker (`public/sw.js`) on `master` at commit `6ab322e`. No code changes in this change.

## Goals / Non-Goals

**Goals:**
- Each spec can be checked against the running app, scenario by scenario.
- Capability boundaries that later changes can modify without touching unrelated specs.

**Non-Goals:**
- Fixing any behavior, including the known issues listed in the proposal.
- Describing visual design, layout, design tokens or the omm-ui component library.
- Describing test coverage or internal structure (services, signals, storage schema).

## Decisions

### Specs describe current behavior, defects included
Each spec records what the app does today. Known defects are written as normal requirements and flagged in their text as a known defect.
- *Alternative*: describe intended behavior. Rejected because the baseline would be wrong on day one, and a fix would no longer show up as a reviewable delta.
- Consequence: each fix is its own change that MODIFIES the flagged requirement.

### Capabilities follow user-facing behavior, not code modules
Boundaries follow what users can do (discover, subscribe, play, download...), not the service layout. For example, the progress indicators in lists belong to `listening-progress` even though list components render them, and the install offer and update prompt share `app-lifecycle`.
- *Alternative*: one spec per service. Rejected because services split and merge for technical reasons, and that would force spec changes where behavior has not changed.

### Cross-capability defects are stated once and referenced
Position-based episode identity is defined in `podcast-discovery`. `listening-progress` refers to it rather than restating it, so the fix touches one main requirement plus the referencing scenario.

### Platform-dependent behavior is spelled out
Where behavior depends on the browser (offline worker present, Web Install API, storage estimate, media session), each spec states both branches, because these differ between browsers and between dev and production builds (the worker is off in dev).

### Specs avoid implementation names
Specs name observable behavior and external services (iTunes directory, CORS proxies as a category), not classes, signals, storage keys or database stores. Concrete values users can notice (limits, intervals, speeds, file name) are included because changing them changes behavior.

## Risks / Trade-offs

- [Specs were derived from code reading, not observed behavior] → tasks verify each capability in the running app before archive.
- [Recording defects as requirements may read as endorsing them] → each defect requirement says it is a known defect, and the proposal lists them for follow-up changes.
- [Volatile values (limits, timeouts) make specs churn when tuned] → accepted; tuning a user-visible value is a behavior change and should appear as a delta.
- [Timing details (5s save interval, 10-minute reuse, 2s indicator) are hard to verify by hand] → verify them by reading the code where manual checks are impractical, and note this in the task.

## Known Issue Dispositions

**Status: approved 2026-11-29.**

Each known issue in proposal.md either gets a follow-up change or is deferred. A deferral is not acceptance: the requirement stays flagged as a known defect, and the fix comes later as a MODIFIED delta.

| Issue | Spec requirement | Disposition | Reason / revisit trigger |
|---|---|---|---|
| Position-based episode identity | podcast-discovery: Episode identity by feed position; listening-progress: State is keyed by episode identity | **Follow-up change** (stable episode identity, with migration of stored progress, completion and download records) | It corrupts saved user state each time a subscribed podcast publishes, which is most weeks. It also causes the duplicate identities on Home. Highest priority. |
| Speed resets on a new episode | playback: Speed resets on a new episode | **Deferred** | Cheap to work around (set the speed again) and the shown speed tells the user what they chose. Revisit with the next playback change, or sooner if a small fix is ready (reapply the rate after loading). |
| Stale playing state | playback: Stale playing state | **Deferred** | Costs one extra tap, and is mostly hit when switching episodes. It also keeps the update banner hidden and inverts the system media controls. Revisit together with the deferred media-controls check; fix by following the audio element's own play/pause events. |
| Inconsistent skip intervals | playback: Transport controls | **Deferred** | Cosmetic: every interval works as labelled. Revisit when the player controls are redesigned. |
| Error responses stored as downloads | offline-downloads: Error responses are stored as downloads | **Deferred** | Rare with healthy podcast hosts, and removing the download recovers. The status of the retried response cannot be read, so the fix needs a design decision (for example a size or type check). Revisit if broken downloads are reported, or with the next offline-downloads change. |
| Download fallback without offline worker | offline-downloads: Download fallback without offline worker | **Deferred** | Only happens in development builds or browsers without service-worker support. Production users on supported browsers always have the worker. Revisit if a supported browser is found where the worker does not run. |
| Offline update check reports up to date | app-lifecycle: Offline update check reports up to date | **Deferred** | Misleading but harmless: no update is missed, it is found on the next successful check, and the background checks already run silently. Revisit with the next app-lifecycle change (for example by checking `navigator.onLine` before the manual check). |
