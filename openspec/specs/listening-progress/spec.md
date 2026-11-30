# listening-progress Specification

## Purpose

Remembers how far the user has listened into each episode and which episodes they finished, so listening can resume and lists can show status.

## Requirements

### Requirement: Position is saved during playback
The system SHALL save the current episode's position on the device each time the position advances at least 5 seconds past the last position saved since the episode was started or selected. Playback or a forward seek counts as an advance, also while paused. Pausing or stopping SHALL NOT save the position separately.

#### Scenario: Listen and reload
- **WHEN** the user listens to 12:34 of an episode and then reloads the app
- **THEN** starting that episode resumes up to about 5 seconds before 12:34

#### Scenario: Seek backwards
- **GIVEN** the last saved position is 20:00
- **WHEN** the user seeks back to 05:00 and stops after 1 minute
- **THEN** the saved position stays at 20:00

### Requirement: Finished episodes
When an episode plays to its end, the system SHALL mark it as completed on the device and SHALL delete its saved position. There SHALL be no way to mark an episode as completed or not completed by hand.

#### Scenario: Episode ends
- **WHEN** an episode plays to the end
- **THEN** it is marked completed, and starting it again plays from the beginning

### Requirement: Progress and completion are shown in lists
Episode rows in a podcast's episode list and home tiles SHALL show a completed indicator for completed episodes, and for other episodes a listening-progress indicator equal to saved position divided by duration (capped at 100%). For the current episode the indicator SHALL follow the live playback position; for others it SHALL use the position saved when the view was opened. Episodes whose feed declares no duration SHALL show no progress. The Downloads screen SHALL show neither indicator.

#### Scenario: Partly listened episode
- **WHEN** an episode of 60 minutes has 15 minutes saved
- **THEN** its row shows 25% progress

#### Scenario: Completed episode
- **WHEN** a completed episode is shown in a list
- **THEN** it shows the completed indicator and no progress indicator

#### Scenario: Currently playing
- **WHEN** the current episode is visible in a list while it plays
- **THEN** its progress indicator advances with playback

### Requirement: State is keyed by episode identity
Saved positions and completion marks SHALL be stored per episode identity. Because episode identity currently depends on feed position (see podcast-discovery), this state moves to a different episode when a podcast publishes a new episode. On home, a stored list keeps the identities its episodes had when it was stored, so a newly fetched episode can share an identity, and its state, with a stored one.

#### Scenario: Completed mark shifts
- **GIVEN** the newest episode of a podcast is marked completed and its episode list is opened
- **WHEN** the podcast publishes a new episode
- **THEN** the new episode shows as completed and the previously completed one does not
