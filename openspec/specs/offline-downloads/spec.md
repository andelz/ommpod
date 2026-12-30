# offline-downloads Specification

## Purpose

Lets users store episodes on the device to listen without a network connection, and keeps the list of downloads consistent with the audio actually stored.

## Requirements

### Requirement: Download an episode
Downloading an episode SHALL store its audio on the device while showing download progress from 0 to 100%. On success the episode SHALL be added to the downloads, also when another download has the same identity, and the progress indicator SHALL disappear about 2 seconds later. On failure (the audio server cannot be reached or answers with a readable error, or the audio cannot be stored, for example when storage is full) the progress indicator SHALL disappear and the episode SHALL NOT be added, and an error message with a retry action SHALL be shown. Downloading SHALL NOT open or play the episode.

#### Scenario: Successful download
- **WHEN** the user presses download on an episode
- **THEN** a progress indicator rises to 100%, the episode is marked downloaded and appears under Downloads

#### Scenario: Progress cannot be measured
- **WHEN** the audio server does not allow the app to read the response or does not report its size
- **THEN** a moving indicator without a percentage is shown until the download is done

#### Scenario: Download fails
- **WHEN** the audio server cannot be reached
- **THEN** the progress indicator disappears and the episode is not marked downloaded

### Requirement: Unreadable error responses are stored as downloads
Where the offline worker is running and the audio server does not allow the app to read its response, the system SHALL store the response whatever its status. This is current behavior and a known limitation: an error answered that way is listed as downloaded but does not play.

#### Scenario: Readable error
- **WHEN** the audio URL returns a readable error status such as 404
- **THEN** the download fails and the episode is not marked downloaded

### Requirement: Download without offline worker
Where the offline worker is not running (such as on a first visit before it is ready), the app SHALL download and store the audio itself with the same progress display, and SHALL play the stored copy. An episode whose server does not allow the app to read the audio SHALL fail to download in that case.

#### Scenario: Worker unavailable
- **WHEN** the user downloads an episode while the offline worker is not running
- **THEN** the progress rises to 100%, the audio is stored on the device and the episode appears under Downloads

### Requirement: Offline playback of stored audio
Playing an episode whose audio is stored SHALL use the stored copy; other episodes SHALL stream from the network. Where the offline worker is running, any image from another site (including podcast and episode artwork) SHALL be kept on the device once loaded and served from there afterwards. Readable error responses SHALL NOT be kept. A kept image whose status the app cannot read SHALL be refreshed in the background each time it is shown, so that a stored error does not stay.

#### Scenario: Offline listening
- **GIVEN** a downloaded episode
- **WHEN** the device is offline and the user plays it
- **THEN** it plays from the stored copy

### Requirement: Downloaded indicator reflects stored audio
Episode rows SHALL mark an episode as downloaded when its audio URL is among the stored audio at the time the view was opened, updated immediately for downloads and removals made from that view.

#### Scenario: Indicator after download
- **WHEN** the user downloads an episode from the episode list
- **THEN** its row shows the downloaded state without reopening the list

### Requirement: Downloads view
The Downloads screen SHALL list downloaded episodes with title, podcast, duration and a play/pause marker on the episode currently loaded in the player, show the number of downloads, and show an empty-state message with a hint when there are none. Selecting an entry SHALL open the episode's details and leave the player unchanged.

#### Scenario: No downloads
- **WHEN** the user opens Downloads with nothing downloaded
- **THEN** an empty-state message and hint are shown

### Requirement: Remove a download
Removing a download SHALL delete the stored audio and remove the episode from the downloads. From the Downloads screen removal SHALL ask for confirmation first; from episode rows it SHALL happen without confirmation.

#### Scenario: Remove with confirmation
- **WHEN** the user removes an episode on the Downloads screen and confirms
- **THEN** its audio is deleted and it disappears from the list

#### Scenario: Removal cancelled
- **WHEN** the user cancels the confirmation
- **THEN** the download is kept

### Requirement: Downloads list is reconciled at startup
At startup, once the offline worker is ready (waiting up to 45 seconds for it), if the worker reports the stored audio within 5 seconds, the system SHALL remove from the downloads every episode whose audio is no longer stored (for example after the browser evicted it). If the worker is unavailable or does not answer in time, or there are no downloads, the list SHALL be left unchanged.

#### Scenario: Browser evicted audio
- **GIVEN** two downloads, one of whose audio the browser has evicted
- **WHEN** the app starts with the offline worker running
- **THEN** only the episode whose audio is still stored remains under Downloads

#### Scenario: Worker not available
- **WHEN** the app starts without the offline worker
- **THEN** the downloads list is not changed

### Requirement: Durable storage requested on download
Starting a download SHALL ask the browser to keep the app's storage durable. The request SHALL be made at most once per app session, shared with subscriptions and the protect button in Settings, and SHALL NOT be made when storage is already durable.

#### Scenario: First download
- **WHEN** the user starts their first download in a session and nothing has asked for durable storage yet
- **THEN** the system requests durable storage from the browser
