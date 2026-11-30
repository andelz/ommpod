# Spec Delta

## ADDED Requirements

### Requirement: Stable episode identity
An episode's identity SHALL be derived from its podcast's identity and the feed item's own identifier (its `guid`, trimmed), or its audio URL when the item has no non-empty identifier. Identity SHALL NOT depend on the item's position in the feed. When two items of one feed would get the same identity, the later one SHALL use its audio URL instead.

#### Scenario: New episode published
- **GIVEN** episode "Ep 41" is the first feed item and has saved progress
- **WHEN** "Ep 42" is published at the top of the feed and the feed is reloaded
- **THEN** "Ep 41" keeps its identity and its saved progress, and "Ep 42" has none

#### Scenario: Item without identifier
- **WHEN** a feed item has no `guid` or an empty one
- **THEN** its identity is derived from its audio URL

#### Scenario: Repeated identifier
- **WHEN** two items in one feed carry the same `guid` but different audio URLs
- **THEN** they get different identities

#### Scenario: Same identifier in two podcasts
- **WHEN** two subscribed podcasts each have an item with `guid` "1"
- **THEN** the two episodes have different identities

## REMOVED Requirements

### Requirement: Episode identity by feed position
**Reason**: Position-based identity shifts every older episode when a podcast publishes, so stored state attaches to the wrong episode (known defect recorded in the baseline).
**Migration**: Replaced by "Stable episode identity". State stored under position-based identities is carried over once per podcast (see listening-progress and offline-downloads).
