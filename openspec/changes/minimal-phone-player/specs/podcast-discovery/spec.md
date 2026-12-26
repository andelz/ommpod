# Spec Delta

## MODIFIED Requirements

### Requirement: Episode extraction
The system SHALL read at most the first 50 items of a feed, or the 50 newest episodes the Podcast Index returns, and SHALL keep only items whose enclosure has a URL; the enclosure's media type is not checked. The limit of 50 is deliberate: pod is for listening to recent episodes, not for browsing archives. When the feed is read directly, only RSS items are read, so an Atom feed loads with no episodes.

#### Scenario: Item without enclosure
- **WHEN** a feed item has no enclosure URL
- **THEN** that item does not appear as an episode

#### Scenario: Long feed
- **WHEN** a feed contains 300 items
- **THEN** only episodes from the first 50 items are shown
