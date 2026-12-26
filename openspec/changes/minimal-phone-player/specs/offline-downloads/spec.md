# Spec Delta

## MODIFIED Requirements

### Requirement: Download an episode
Downloading SHALL start only when the user asks for it. It SHALL store the episode's audio on the device while showing download progress from 0 to 100%. On success the episode SHALL be added at the top of the downloads and the progress indicator SHALL disappear about 2 seconds later. An episode SHALL be added only when its stored audio can be played.

#### Scenario: Successful download
- **WHEN** the user presses download on an episode
- **THEN** a progress indicator rises to 100%, the episode is marked downloaded and appears at the top of Downloads

#### Scenario: Progress cannot be measured
- **WHEN** the audio server does not allow the app to read the response or does not report its size
- **THEN** the progress indicator jumps from 0 straight to 100% once the audio is stored and found playable

#### Scenario: Download fails
- **WHEN** the audio server cannot be reached
- **THEN** the progress indicator disappears, an error message is shown and the episode is not marked downloaded

### Requirement: Downloads view
The Downloads screen SHALL list downloaded episodes in queue order with title, podcast, duration and a play/pause marker on the episode currently loaded in the player, show the number of downloads, and show an empty-state message with a hint when there are none. Selecting an entry SHALL play it; selecting the entry already loaded SHALL toggle play/pause.

#### Scenario: No downloads
- **WHEN** the user opens Downloads with nothing downloaded
- **THEN** an empty-state message and hint are shown

#### Scenario: Play from the middle
- **WHEN** the user selects the third entry
- **THEN** it plays, and the order of the list does not change

## ADDED Requirements

### Requirement: Downloads are the play queue
The order of the downloads SHALL be the order in which they play, from top to bottom (see playback, Playback continues through the queue). A new download SHALL go to the top. The user SHALL be able to move any entry to another place, by touch and by keyboard, without scrolling the list by accident. The order SHALL be kept on the device. Downloads stored before this requirement SHALL keep the order they were listed in.

#### Scenario: New download
- **GIVEN** the downloads "A" and "B", in that order
- **WHEN** the user downloads "C"
- **THEN** the order is "C", "A", "B"

#### Scenario: Rearrange
- **GIVEN** the downloads "C", "A" and "B", in that order
- **WHEN** the user moves "C" to the end and reloads the app
- **THEN** the order is "A", "B", "C"

#### Scenario: Rearrange during playback
- **GIVEN** "A" is playing with "B" below it
- **WHEN** the user moves "C" to the place directly below "A" and "A" ends
- **THEN** "C" plays next

### Requirement: Finished downloads are removed
When a downloaded episode plays to its end, the system SHALL delete its audio and remove it from the downloads, without asking. Marking a downloaded episode as played by hand SHALL do the same after the user confirms.

#### Scenario: Episode ends
- **WHEN** a downloaded episode plays to its end
- **THEN** it disappears from Downloads, its audio is deleted, and it shows as completed in its podcast's episode list

#### Scenario: Stopped before the end
- **WHEN** the user pauses a downloaded episode before its end and plays another one
- **THEN** the first one stays in Downloads

### Requirement: Failed downloads are reported
When a download fails, the system SHALL show an error message, remove the progress indicator, keep no partial audio and leave the downloads unchanged. The message SHALL name the reason where it is known: no connection, storage full, or the audio not being available. The system SHALL NOT retry by itself; the user can press download again. Where the offline worker is not running, downloading SHALL fail with a message that downloads are not available.

#### Scenario: Server answers with an error
- **WHEN** the audio URL returns an error status such as 404
- **THEN** an error message is shown and the episode is not added to Downloads

#### Scenario: Unreadable response is not audio
- **GIVEN** an audio server whose responses the app may not read
- **WHEN** it answers with an error page instead of audio
- **THEN** the stored response is deleted, an error message is shown and the episode is not added to Downloads

#### Scenario: Storage full
- **WHEN** the device has no room for the audio
- **THEN** an error message says that storage is full

#### Scenario: Offline worker not running
- **WHEN** the user presses download while the offline worker is not running
- **THEN** a message says that downloads are not available, and no browser download or new tab opens

## REMOVED Requirements

### Requirement: Error responses are stored as downloads
**Reason**: Known defect, fixed.
**Migration**: Replaced by "Failed downloads are reported". Broken downloads stored earlier stay listed until the user removes them.

### Requirement: Download fallback without offline worker
**Reason**: Known defect, fixed. The fallback listed episodes that could not be played offline.
**Migration**: Replaced by "Failed downloads are reported".
