# podcast-discovery Specification

## Purpose

Lets users find podcasts in a public directory and browse a podcast's episodes, loaded from its RSS feed.

## Requirements

### Requirement: Directory search
The system SHALL search the iTunes podcast directory for a user-entered term and show at most 20 results. A search SHALL start only on an explicit action (search button or Enter) and only for a term that is not blank after trimming. Results without a feed URL SHALL be excluded.

#### Scenario: Search by term
- **WHEN** the user enters "history" and presses Enter
- **THEN** the system shows up to 20 matching podcasts, each with artwork, title, author, genre and episode count

#### Scenario: Blank term
- **WHEN** the user triggers a search with only whitespace entered
- **THEN** no search request is made

#### Scenario: Result without feed
- **WHEN** the directory returns a podcast that has no feed URL
- **THEN** that podcast is not shown

### Requirement: Search feedback
The system SHALL show a loading state while a search runs and an error notification when the search request fails. It SHALL show an empty-state message whenever the search field is not empty, no search is running and no results are listed. This includes text typed before any search has started, a whitespace-only entry, and the time after a failed search.

#### Scenario: No results
- **WHEN** a search completes with zero results
- **THEN** the system shows an empty-state message

#### Scenario: Typing before searching
- **WHEN** the user types a term but has not started the search yet
- **THEN** the empty-state message is already shown

#### Scenario: Search fails
- **WHEN** the directory request fails
- **THEN** the system shows an error notification, no results and the empty-state message

### Requirement: Subscribe from search results
Each search result SHALL offer a subscribe/unsubscribe toggle, without opening the podcast. The toggle SHALL reflect whether a podcast with the same identity is subscribed; a subscription to the same feed under a different identity (for example from an OPML import) is not reflected.

#### Scenario: Toggle from results
- **WHEN** the user activates the toggle on a result that is not subscribed
- **THEN** the podcast is subscribed and the toggle shows the unsubscribe state, and the view stays on the results

#### Scenario: Same feed subscribed under another identity
- **GIVEN** a podcast subscribed from an OPML file that was not matched in the directory
- **WHEN** the same podcast appears in search results and the user activates its toggle
- **THEN** the toggle keeps showing the subscribe state and no second subscription is added

### Requirement: Podcast episode list
Opening a podcast from search results or the library SHALL show its episodes, loaded from its RSS feed, with a subscribe/unsubscribe toggle, per-episode play, download and listening-progress indicators, a loading state, and an empty-state message when no episodes are found.

#### Scenario: Open a podcast
- **WHEN** the user selects a podcast
- **THEN** the system loads its feed and lists its episodes in feed order

#### Scenario: Open without navigation context
- **WHEN** the podcast's episode list is opened directly by URL, without having selected the podcast in the app
- **THEN** the system goes back one step in the browser history instead of showing the list, which leaves the app when the previous entry is another page; if there is no previous history entry, an unusable view remains

#### Scenario: Reload an opened list
- **WHEN** the user reloads, or goes back or forward to, an episode list that was opened from within the app
- **THEN** the list is shown again

#### Scenario: Selecting an episode
- **WHEN** the user selects an episode row (not its play button)
- **THEN** the episode's details open and nothing is loaded into the player

### Requirement: Episode details
The episode details SHALL show the artwork (the podcast's when the episode has none), podcast title and author, episode title, publication date, duration, listening progress and description, with controls to play or pause, and to download the episode or remove its download. Removing SHALL ask for confirmation first. When the podcast is known, its title SHALL link to its episode list. The app's navigation and mini player SHALL stay visible.

#### Scenario: Play from the details
- **WHEN** the user presses play in the details of an episode that is not current
- **THEN** it becomes the current episode and starts playing, and the details stay open

#### Scenario: Open without navigation context
- **WHEN** the details are opened directly by URL, without having selected the episode in the app
- **THEN** the home screen is shown instead

### Requirement: Feed retrieval with fallbacks
The system SHALL fetch a podcast feed directly first. If that fails or does not yield well-formed RSS/Atom content, the system SHALL look the feed up by its URL in the Podcast Index through the app's own server endpoint and take the episodes from there. The Podcast Index credentials SHALL stay on the server. If the index does not know the feed either, or the endpoint is unavailable, loading SHALL fail with an error.

#### Scenario: Feed without CORS headers
- **WHEN** the direct request to a feed is blocked by the browser
- **THEN** the system looks the feed up in the Podcast Index and shows the episodes it returns

#### Scenario: Feed served over plain http
- **WHEN** the feed URL is an `http` address and the app runs on `https`
- **THEN** the browser blocks the direct request and the episodes come from the Podcast Index

#### Scenario: Feed listed under the other scheme
- **WHEN** the Podcast Index does not know the feed URL as given, but knows it with `http` and `https` swapped
- **THEN** the episodes of that entry are shown

#### Scenario: All sources fail
- **WHEN** the direct request fails and the Podcast Index does not know the feed
- **THEN** the episode list shows an error state

### Requirement: Episode extraction
The system SHALL read at most the first 50 items of a feed, or the 50 newest episodes the Podcast Index returns, and SHALL keep only items whose enclosure has a URL; the enclosure's media type is not checked. When the feed is read directly, only RSS items are read, so an Atom feed loads with no episodes.

#### Scenario: Item without enclosure
- **WHEN** a feed item has no enclosure URL
- **THEN** that item does not appear as an episode

#### Scenario: Long feed
- **WHEN** a feed contains 300 items
- **THEN** only episodes from the first 50 items are shown

### Requirement: Episode fields and fallbacks
Each episode SHALL take title, description, duration (seconds, `HH:MM:SS`, or `MM:SS`), publication date and artwork from the item. It SHALL fall back to the podcast's artwork (also when the item's own artwork fails to load and the podcast is known), to "Episode N" (N = the item's 1-based position in the feed) when the item has no title element, and to the current time for a missing date. An empty title element SHALL give an empty title.

#### Scenario: Missing title
- **WHEN** the third item of a feed has no title element
- **THEN** the episode is titled "Episode 3"

#### Scenario: Duration formats
- **WHEN** an item's duration is "1:02:03"
- **THEN** the episode's duration is 3723 seconds

### Requirement: Episode identity by feed position
An episode's identity SHALL be derived from its podcast's identity and its position in the feed (0 for the first item). This is current behavior and a known defect: when a new item is published at the top of the feed, every older episode's identity changes, so state stored per episode (progress, completion, download records) attaches to a different episode.

#### Scenario: New episode published
- **GIVEN** episode "Ep 41" is the first feed item and has saved progress
- **WHEN** "Ep 42" is published at the top of the feed and the feed is reloaded
- **THEN** "Ep 42" takes the identity "Ep 41" had and shows "Ep 41"'s saved progress
