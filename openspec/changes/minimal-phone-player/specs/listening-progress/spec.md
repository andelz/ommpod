# Spec Delta

## MODIFIED Requirements

### Requirement: Position is saved during playback
The system SHALL save the current episode's position on the device at least every 5 seconds during playback, and also when playback pauses for any reason, after every seek in either direction, when another episode is loaded, and when the app goes to the background.

#### Scenario: Listen and reload
- **WHEN** the app is reloaded, or ended by the phone, while an episode plays at 12:34
- **THEN** the episode resumes at most about 5 seconds before 12:34

#### Scenario: Pause
- **WHEN** the user pauses at 12:34 and closes the app
- **THEN** the episode resumes at 12:34

#### Scenario: Seek backwards
- **GIVEN** the last saved position is 20:00
- **WHEN** the user seeks back to 05:00 and pauses after 1 minute
- **THEN** the saved position is 06:00

### Requirement: Finished episodes
When an episode plays to its end, the system SHALL mark it as completed on the device and SHALL delete its saved position. Episodes can also be marked by hand (see Mark as played or unplayed).

#### Scenario: Episode ends
- **WHEN** an episode plays to the end
- **THEN** it is marked completed, and starting it again plays from the beginning

## ADDED Requirements

### Requirement: Mark as played or unplayed
Each row in a podcast's episode list SHALL offer a toggle to mark the episode as played or unplayed. Marking as played SHALL have the same effect as playing to the end, except that no other episode starts; if the episode is current, it SHALL stop and no episode SHALL be current. Marking as unplayed SHALL remove the completed mark; it SHALL NOT bring back a position or a download.

#### Scenario: Mark as played
- **GIVEN** a downloaded episode that was stopped during its outro
- **WHEN** the user marks it as played and confirms that the download is removed
- **THEN** it shows as completed, its saved position is deleted and it is removed from Downloads

#### Scenario: Confirmation cancelled
- **WHEN** the user marks a downloaded episode as played and cancels the confirmation
- **THEN** nothing changes

#### Scenario: Mark the playing episode as played
- **WHEN** the user marks the episode that is playing as played
- **THEN** playback stops, the mini player disappears and no other episode starts

#### Scenario: Mark as unplayed
- **WHEN** the user marks a completed episode as unplayed
- **THEN** the completed mark disappears and the episode plays from the beginning
