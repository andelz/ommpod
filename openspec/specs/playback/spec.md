# playback Specification

## Purpose

Plays podcast episodes and gives the user control over playback from a mini player, a full player and the system's media controls.

## Requirements

### Requirement: Play an episode
Starting an episode SHALL make it the current episode, resume from its saved position if one exists, and begin playback. Starting the episode that is already current SHALL toggle play/pause instead of restarting it.

#### Scenario: Start a new episode
- **WHEN** the user presses play on an episode that is not current
- **THEN** it becomes the current episode and plays from its saved position, or from the start if none is saved

#### Scenario: Play the current episode again
- **WHEN** the user presses play on the episode that is already playing
- **THEN** playback pauses

### Requirement: Load without playing
Selecting an episode (rather than pressing its play button) SHALL make it the current episode at its saved position without starting playback. Selecting the episode that is already current SHALL leave its playback state unchanged.

#### Scenario: Select an episode
- **WHEN** the user selects an episode from a list while nothing is playing
- **THEN** the full player shows it paused at its saved position

### Requirement: Stale playing state
When audio stops without going through the app's play/pause, stop or the system media controls, the controls SHALL keep showing the playing state until play/pause is pressed, and that first press SHALL change only the shown state. This happens when another episode is selected while one plays, and on pauses from outside the app. This is current behavior and a known defect.

#### Scenario: Select an episode while another plays
- **WHEN** the user selects a different episode while one is playing
- **THEN** the previous episode stops and the new one is loaded paused, but the full player shows a pause control; the first press of it starts nothing and the second starts playback

### Requirement: Transport controls
The system SHALL offer play/pause, seeking by clicking a progress track (position proportional to the click), and relative skips. Seeking SHALL be clamped to the episode's bounds. The mini player SHALL offer -15/+30 second skips; the full player SHALL offer -30, -15, +30 and +60 second skips. This is current behavior and a known defect: the full player offers different skip intervals than the mini player and the system media controls (both -15/+30).

#### Scenario: Click the progress track
- **WHEN** the user clicks at 25% of the progress track of a 40-minute episode
- **THEN** playback jumps to 10:00

#### Scenario: Skip past the end
- **WHEN** the user skips +60 seconds with 20 seconds remaining
- **THEN** the position moves to the end of the episode

### Requirement: Playback speed
The system SHALL offer speeds 1x, 1.25x, 1.5x, 1.75x and 2x. The mini player SHALL step to the next speed on each press, wrapping from 2x to 1x; the full player SHALL show all speeds for direct selection. The chosen speed SHALL stay selected for later episodes within the same session and SHALL NOT be kept across reloads.

#### Scenario: Cycle speed
- **WHEN** the speed is 2x and the user presses the mini player's speed button
- **THEN** the speed becomes 1x

### Requirement: Speed resets on a new episode
A newly started or loaded episode SHALL play at 1x while the speed controls keep showing the chosen speed, until a speed is chosen again. This is current behavior and a known defect.

#### Scenario: Next episode after changing speed
- **WHEN** the user sets 1.5x and then starts another episode
- **THEN** the speed control still shows 1.5x but the new episode plays at 1x

### Requirement: Mini player
While an episode is current, a mini player SHALL be shown on every screen except the full player, with progress track, title, podcast, buffering indicator, elapsed/total time, skip, speed and stop controls. Stop SHALL end playback and clear the current episode, hiding the mini player. Selecting the title SHALL open the full player.

#### Scenario: Stop
- **WHEN** the user presses stop in the mini player
- **THEN** playback ends and the mini player disappears

### Requirement: Full player
The full player SHALL show artwork, podcast and episode titles, publication date, progress track with elapsed and total time, buffering indicator, transport and speed controls, and the episode description. It SHALL hide the app's header, navigation and mini player, and offer a back control.

#### Scenario: Open and close
- **WHEN** the user opens the full player and then presses back
- **THEN** the previous screen is shown again with navigation and mini player

### Requirement: System media controls
Where the platform supports it, the system SHALL publish the current episode's title and podcast title (no artwork) to the operating system's media controls and SHALL respond to their play, pause, skip back (15 seconds) and skip forward (30 seconds) actions. Play and pause both toggle the app's playing state, so they act inverted while that state is stale (see Stale playing state).

#### Scenario: Lock-screen pause
- **WHEN** the user presses pause on the lock-screen media controls
- **THEN** playback pauses

### Requirement: Playback state is not restored after reload
The current episode and player state SHALL NOT be kept across an app reload.

#### Scenario: Reload during playback
- **WHEN** the app is reloaded while an episode is playing
- **THEN** no episode is current and the mini player is hidden
