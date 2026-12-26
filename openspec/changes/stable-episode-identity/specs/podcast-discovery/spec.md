# Spec Delta

## ADDED Requirements

### Requirement: Stable episode identity
An episode's identity SHALL be derived from its podcast's identity and the feed item's own identifier (its `guid`, trimmed), or its audio URL when the item has no non-empty identifier. Identity SHALL NOT depend on the item's position, nor on whether the episodes were read from the feed or from the Podcast Index. Items of one podcast that share an identifier SHALL all use their audio URL instead; items that also share the audio URL SHALL be listed once.

#### Scenario: New episode published
- **GIVEN** episode "Ep 41" is the first feed item and has saved progress
- **WHEN** "Ep 42" is published at the top of the feed and the feed is reloaded
- **THEN** "Ep 41" keeps its identity and its saved progress, and "Ep 42" has none

#### Scenario: Item without identifier
- **WHEN** a feed item has no `guid` or an empty one
- **THEN** its identity is derived from its audio URL

#### Scenario: Repeated identifier
- **WHEN** two items in one feed carry the same `guid` but different audio URLs
- **THEN** they get different identities, each derived from its audio URL

#### Scenario: Same item listed twice
- **WHEN** two items in one feed carry the same `guid` and the same audio URL
- **THEN** one episode is listed

#### Scenario: Source changes
- **GIVEN** an episode with a `guid` was loaded from the feed and has saved progress
- **WHEN** the feed cannot be read and the episodes come from the Podcast Index, in a different order
- **THEN** the episode keeps its identity and its saved progress

#### Scenario: Same identifier in two podcasts
- **WHEN** two subscribed podcasts each have an item with `guid` "1"
- **THEN** the two episodes have different identities

## REMOVED Requirements

### Requirement: Episode identity by feed position
**Reason**: Position-based identity shifts every older episode when a podcast publishes, so stored state attaches to the wrong episode (known defect recorded in the baseline).
**Migration**: Replaced by "Stable episode identity". State stored under position-based identities is carried over once per podcast (see listening-progress and offline-downloads).
