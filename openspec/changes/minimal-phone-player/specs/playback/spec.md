# Spec Delta

## MODIFIED Requirements

### Requirement: Transport controls
The app SHALL offer play/pause and seeking with a seek bar, in the mini player and the full player. Seeking SHALL be clamped to the episode's bounds. The app SHALL NOT show skip buttons; relative skips exist only in the system media controls.

#### Scenario: Click the progress track
- **WHEN** the user clicks or drags the seek bar to 25% of a 40-minute episode and releases it
- **THEN** playback jumps to 10:00

#### Scenario: Skip past the end
- **WHEN** the user skips +30 seconds from the system media controls with 20 seconds remaining
- **THEN** the position moves to the end of the episode

#### Scenario: No skip buttons
- **WHEN** the user looks at the mini player or the full player
- **THEN** neither shows a skip button

### Requirement: Playback speed
The full player SHALL offer the speeds 1x, 1.25x, 1.5x, 1.75x and 2x for direct selection. The chosen speed SHALL apply to every episode, including episodes the queue starts, and SHALL be kept on the device across reloads. Without a stored choice the speed SHALL be 1x. The speed shown SHALL always be the speed that is played.

#### Scenario: Cycle speed
- **WHEN** the user wants to change the speed
- **THEN** they select it directly in the full player; the mini player has no speed button to step through

#### Scenario: Next episode
- **GIVEN** the user has chosen 1.5x
- **WHEN** another episode starts, by hand or from the queue
- **THEN** it plays at 1.5x and the control shows 1.5x

#### Scenario: Reload
- **GIVEN** the user has chosen 1.5x
- **WHEN** the app is reloaded and an episode is played
- **THEN** it plays at 1.5x

### Requirement: Mini player
While an episode is current, a mini player SHALL be shown on every screen except the full player, with the episode title and podcast, a buffering indicator, play/pause and a seek bar. It SHALL NOT show skip, speed, time or stop controls. Selecting the title SHALL open the full player.

#### Scenario: Stop
- **WHEN** the user wants to stop listening
- **THEN** they pause: there is no stop control, and the mini player stays with the episode at its position

#### Scenario: Open the full player
- **WHEN** the user selects the title in the mini player
- **THEN** the full player opens

### Requirement: System media controls
Where the platform supports it, the system SHALL publish the current episode's title and podcast title to the operating system's media controls and SHALL respond to their play, pause, skip back (15 seconds) and skip forward (30 seconds) actions, also from headphone buttons and while the phone is locked. Play SHALL only ever start playback and pause SHALL only ever pause it.

#### Scenario: Lock-screen pause
- **WHEN** the user presses pause on the lock-screen media controls
- **THEN** playback pauses

#### Scenario: Lock-screen skip
- **WHEN** the user presses skip forward on the lock-screen media controls at 10:00
- **THEN** playback continues at 10:30

## ADDED Requirements

### Requirement: Playing state follows the audio
The controls SHALL always show whether audio is actually playing, whatever started or stopped it: the app, the system media controls, another app taking over the audio, a headphone disconnect, or selecting another episode.

#### Scenario: Select an episode while another plays
- **WHEN** the user selects a different episode while one is playing
- **THEN** the new episode is loaded paused, the controls show play, and the first press starts it

#### Scenario: Another app takes over the audio
- **WHEN** a phone call or another app pauses the episode
- **THEN** the controls show it as paused

### Requirement: Headphones disconnect
When playback pauses because the headphones are disconnected or put in their case, the episode SHALL stay paused at its position. The system SHALL NOT start the next episode, continue on the phone's speaker, or resume by itself when the headphones reconnect.

#### Scenario: Headphones put in their case
- **GIVEN** an episode plays through Bluetooth headphones
- **WHEN** the user puts them in their case and the phone pauses the audio
- **THEN** the episode is paused at its position, and nothing plays until the user presses play

### Requirement: Playback continues through the queue
When an episode that is in the downloads ends, the system SHALL play the episode directly below it in the downloads list, from its saved position if it has one. This SHALL also work while the phone is locked and while it is offline. Playback SHALL continue this way until the user pauses or the last episode in the list ends. When an episode that is not in the downloads ends, playback SHALL stop.

#### Scenario: Next in the queue
- **GIVEN** five downloads, with the third one playing
- **WHEN** it ends
- **THEN** the fourth one plays, and the first two are not played

#### Scenario: End of the queue
- **WHEN** the last episode in the downloads list ends
- **THEN** playback stops and the mini player disappears, even if episodes above it are unplayed

#### Scenario: Streamed episode
- **GIVEN** there are downloads
- **WHEN** an episode that is not downloaded ends
- **THEN** playback stops

#### Scenario: Locked and offline
- **GIVEN** the phone is locked and has no connection
- **WHEN** a downloaded episode with another one below it ends
- **THEN** the next one plays without the phone being unlocked

#### Scenario: Next episode cannot play
- **WHEN** the next episode in the queue fails to play
- **THEN** it stays current and paused, and an error message is shown

### Requirement: Player closes when playback runs out
When an episode ends and no other episode follows, no episode SHALL be current: the mini player SHALL be hidden and an open full player SHALL close.

#### Scenario: Full player open at the end
- **GIVEN** the full player is open
- **WHEN** the last episode in the queue ends
- **THEN** the full player closes and no mini player is shown

### Requirement: Last episode is restored
When the app starts, the system SHALL restore the episode that was current when the app was last open, paused at its last saved position. This SHALL work after a reload, an app update and after the phone ended the app in the background, and without a network connection. Playback SHALL NOT start by itself.

#### Scenario: Phone ended the app
- **GIVEN** the user paused an episode at 12:34 and the phone later ended the app
- **WHEN** the user opens the app
- **THEN** the mini player shows the episode paused at 12:34

#### Scenario: Nothing to restore
- **GIVEN** the last episode played to its end and playback stopped
- **WHEN** the user opens the app
- **THEN** no mini player is shown

## REMOVED Requirements

### Requirement: Stale playing state
**Reason**: Known defect, fixed.
**Migration**: Replaced by "Playing state follows the audio".

### Requirement: Speed resets on a new episode
**Reason**: Known defect, fixed.
**Migration**: Replaced by the modified "Playback speed".

### Requirement: Playback state is not restored after reload
**Reason**: Phones end background apps often, and losing the current episode each time is not acceptable.
**Migration**: Replaced by "Last episode is restored".
