# opml-exchange Specification

## Purpose

Lets users move their subscriptions between pod and other podcast apps using standard OPML files.

## Requirements

### Requirement: Export subscriptions as OPML
The system SHALL download a file named `podcasts.opml` in OPML 2.0 format containing one RSS outline per subscription, with the podcast title as `text` and `title` and the feed URL as `xmlUrl`. Special XML characters SHALL be escaped.

#### Scenario: Export
- **GIVEN** two subscriptions
- **WHEN** the user chooses export in settings
- **THEN** a `podcasts.opml` file with two outlines is downloaded

#### Scenario: Title with special characters
- **WHEN** a subscription's title is `Tom & Jerry's "Show"`
- **THEN** the exported file is well-formed XML and the title is preserved

### Requirement: Import subscriptions from OPML
The system SHALL let the user pick an OPML file and subscribe to every outline that has an `xmlUrl`, at any nesting depth. Outlines that repeat an identical feed URL (after trimming whitespace) within the file SHALL be read once, and feeds already subscribed (same normalized feed URL) SHALL be skipped. Outlines whose feed URLs are equal only after normalization (for example `http://` vs `https://`) SHALL each be processed and counted as added, although only one subscription results.

#### Scenario: Nested folders
- **WHEN** the file groups feeds in nested folder outlines
- **THEN** feeds from all folders are imported

#### Scenario: Already subscribed
- **WHEN** the file contains a feed the user already follows
- **THEN** that feed is counted as skipped and not added again

### Requirement: Imported podcasts match directory entries
For each imported feed, the system SHALL search the directory by the outline's title and use the result whose feed URL matches, so the podcast is identical to one subscribed through search. If none matches or the search fails, the system SHALL build the podcast from the feed itself, or from the feed's Podcast Index entry when the feed cannot be read directly, with an identity derived from the feed URL.

#### Scenario: Found in directory
- **WHEN** a directory search for the outline title returns a podcast with the same normalized feed URL
- **THEN** that podcast's identity, artwork and genre are used, with the feed URL from the file

#### Scenario: Not in directory
- **WHEN** no directory result matches
- **THEN** title, author, artwork, genre and episode count are taken from the feed, or from the Podcast Index when the feed cannot be read directly

### Requirement: Import progress and result
While importing, the system SHALL show progress as completed versus total feeds and SHALL disable export and import. When done, it SHALL report how many feeds were added and skipped and list the titles that failed. Up to 4 feeds SHALL be resolved at the same time.

#### Scenario: Partial failure
- **WHEN** one of five new feeds is not found in the directory, and its feed cannot be loaded or has no RSS channel and the Podcast Index does not know it
- **THEN** the result shows 4 added and names that outline's title

#### Scenario: Unreachable feed found in the directory
- **WHEN** a new feed matches a directory entry but the feed itself cannot be loaded
- **THEN** it is counted as added, because the feed is only fetched when no directory entry matches

### Requirement: Invalid OPML file
A file that is not well-formed XML or has no `opml` root SHALL be rejected with an error message, and no subscriptions SHALL change. The same file SHALL be selectable again afterwards.

#### Scenario: Wrong file
- **WHEN** the user picks a file that is not OPML
- **THEN** an error message is shown and the library is unchanged
