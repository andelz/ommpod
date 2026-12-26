# Spec Delta

## MODIFIED Requirements

### Requirement: State is keyed by episode identity
Saved positions and completion marks SHALL be stored per episode identity (see podcast-discovery, Stable episode identity). Publishing a new episode SHALL NOT move this state to a different episode, in episode lists or on home.

#### Scenario: Completed mark shifts
- **GIVEN** the newest episode of a podcast is marked completed and its episode list is opened
- **WHEN** the podcast publishes a new episode
- **THEN** the mark does not shift: the previously completed episode still shows as completed and the new episode does not

#### Scenario: Home after a new episode
- **GIVEN** home shows a stored list containing a completed episode
- **WHEN** its podcast publishes a new episode and home refreshes
- **THEN** only the previously completed episode shows as completed

## ADDED Requirements

### Requirement: Stored state carries over on upgrade
Positions and completion marks stored under position-based identities SHALL be carried over once per podcast, the first time its feed loads after the upgrade: each goes to the episode at that position in the loaded episodes, whether they came from the feed or from the Podcast Index. Entries with no episode at their position SHALL be dropped. After carry-over, position-based entries for that podcast SHALL NOT be read again.

#### Scenario: Progress kept across the upgrade
- **GIVEN** before the upgrade, the third episode of a podcast showed 25% progress
- **WHEN** the user opens that podcast's episode list for the first time after the upgrade
- **THEN** the third episode shows 25% progress

#### Scenario: Carry-over happens once
- **GIVEN** a podcast's stored state has been carried over
- **WHEN** the podcast publishes a new episode and its feed is reloaded
- **THEN** no stored state moves between episodes

#### Scenario: Podcast not yet opened
- **GIVEN** a subscribed podcast whose feed has not loaded since the upgrade
- **WHEN** its feed loads for the first time, from home or its episode list
- **THEN** its stored state is carried over at that point
