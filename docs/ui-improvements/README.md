# UI improvement suggestions

Written 2026-12-26, after the minimal phone player was built. Nothing here is implemented.
The suggestions come from screenshots of the production build at phone size (412 x 915), in
light, dark, German and with 200% text. The test feed has no artwork, so the grey squares are
placeholders.

They respect the product direction in `openspec/config.yaml`: no sleep timer, no skip buttons,
no automatic downloads, no episodes beyond the first 50. "Size" is the size of the change:
S is one or two files, M is several files plus tests, L needs its own OpenSpec change.

## Do first

| # | Suggestion | Why | Size |
| --- | --- | --- | --- |
| 1 | Keep messages clear of the player and the navigation | An error with "Try again" stays until dismissed and covers the play button and all tabs | S |
| 2 | Do not treat "offline" as an error on Home | Every start without a connection shows a red error, although downloads work | M |
| 3 | Repair the language picker in Settings | Its frame is broken into two pieces | S |
| 4 | Give the episode list more room | The header takes a third of the screen, and nearly all of the list with large text | M |

### 1. Keep messages clear of the player and the navigation
![An error message covers the player](screenshots/error-covers-player.png)

omm-ui offers `--omm-toaster-offset` for this. Set it to the height of the mini player plus the
tab bar, and to the normal spacing on Now Playing. Consider also closing the message when the
user moves to another screen: "Couldn't load your feed" means nothing in Settings.

### 2. Do not treat "offline" as an error on Home
Home could show a quiet line, "You're offline. Your downloads still work.", with a link to
Downloads, and load again by itself when the connection returns. Red stays for real failures.
This fits the rule that the app only shows what is true: nothing is broken.

### 3. Repair the language picker in Settings
![The language picker is broken](screenshots/settings-language.png)

`omm-select` seems to be laid out as an inline element, so its border breaks around the content.
Check whether `display: block` on the element is enough. If so, the fix belongs in omm-ui.

### 4. Give the episode list more room
![The podcast page](screenshots/podcast-page.png)
![The same page with 200% text](screenshots/large-text.png)

The header has a fixed height of `33vh`. Put artwork, title and author in one row, and let the
header scroll away with the list. "Unsubscribe" is rarely needed and could move behind a menu
button (`omm-bottom-sheet`). With 200% text the tab bar is also wider than the screen (458 of
412 pixels), so the outer tabs are cut off: let the five tabs share the width.

## Downloads as a queue

![Downloads](screenshots/downloads.png)

| # | Suggestion | Why | Size |
| --- | --- | --- | --- |
| 5 | Show what plays next | "The one below" is a rule the user has to know. A small "Next" on that row makes it visible | S |
| 6 | Show the time left in the queue | "4 episodes, 3 h 20 min left" answers "is this enough for the trip?" | S |
| 7 | Show progress on the rows | Every other list has the progress bar; here a half-heard episode looks new | S |
| 8 | Show artwork on the rows | Podcasts are recognised by their picture, not their name | S |
| 9 | Undo after an episode was removed at its end | An accidental jump to the end deletes the audio. omm-ui asks for confirmation before deleting, so this needs a decision | M |

## Lists

| # | Suggestion | Why | Size |
| --- | --- | --- | --- |
| 10 | Readable dates: "Today", "Tuesday", "18 Dec" | `2026-12-18` is a file format, and the same in both languages | S |
| 11 | Durations as "1 h 15 min", or "32 min left" once started | `1:15:00` reads like a clock position | S |
| 12 | Show "played" once per row | A played episode has a tick before its title and one in its button | S |
| 13 | Two lines for episode titles | Three buttons leave about 240 pixels, and titles often differ only at the end | S |
| 14 | Replace the bare minus in the library | It unsubscribes, but looks like "collapse" | S |

## Consistency and accessibility

| # | Suggestion | Why | Size |
| --- | --- | --- | --- |
| 15 | One heading style | Home has a large `h1`, Settings a small `h2`, Library and Downloads plain text, Search nothing. Screen readers need the headings too | S |
| 16 | Set the page language | `<html lang>` stays `en` in German, so a screen reader reads German with English pronunciation | S |
| 17 | Labels under the tab icons | Tooltips do not exist on a phone, and grid, shelf and folder are guesses | S |
| 18 | Numbers in the chosen language | German shows "2.1 MB" instead of "2,1 MB" | S |
| 19 | Messages in the interface font | They use the data font, because omm-ui sets it for every popover. Fix in omm-ui | S |
| 20 | A hint on the empty search screen | It is blank until the first search | S |

## Suggested order

1. **One small batch:** 1, 3, 10, 12, 15, 16. All small, no product decisions.
2. **Queue:** 5, 6, 7 as one OpenSpec change, since they change what Downloads promises.
3. **Podcast page and offline Home:** 4 and 2, each on its own.

## Decisions for you

- **9:** is an undo after automatic removal worth keeping the audio a little longer?
- **17:** labels make the tab bar taller. Is that fine for a minimal player?
- **3 and 19** are omm-ui fixes. Its rules say not to release omm-ui changes from this app.
