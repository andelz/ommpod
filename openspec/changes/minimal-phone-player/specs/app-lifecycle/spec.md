# Spec Delta

## MODIFIED Requirements

### Requirement: New version prompt
When a new app version has been downloaded and is ready, the system SHALL show a banner offering to reload into it. The banner SHALL be held back while an episode is playing, including the change from one queued episode to the next, and SHALL appear once playback has paused or stopped for any reason. Reloading SHALL activate the new version.

#### Scenario: Update while idle
- **WHEN** a new version becomes ready and nothing is playing
- **THEN** an update banner with a reload button is shown

#### Scenario: Update while listening
- **WHEN** a new version becomes ready during playback
- **THEN** no banner is shown until playback pauses

#### Scenario: Queue moves on
- **GIVEN** a new version is ready and a queued episode is playing
- **WHEN** it ends and the next one starts
- **THEN** no banner is shown

### Requirement: Update checks
The system SHALL check for a new version whenever the app becomes visible again, ignoring failures silently. Settings SHALL offer a manual check that ends in an up-to-date message, or in a failure message when the device is offline or the worker cannot be asked. Settings SHALL show a checking state during manual and automatic checks, and the up-to-date message before any check has run. When an update is ready, Settings SHALL offer the reload regardless of playback.

#### Scenario: Manual check offline
- **WHEN** the user checks for updates in Settings while the device is offline
- **THEN** a failure message is shown, not the up-to-date message

#### Scenario: Without the offline worker
- **WHEN** the user checks for updates while the offline worker is not running and the device is online
- **THEN** the up-to-date message is shown

#### Scenario: Update ready in Settings during playback
- **WHEN** an update is ready and an episode is playing
- **THEN** Settings still shows the reload button

## ADDED Requirements

### Requirement: Supported platforms
Every requirement SHALL hold for the app installed from current Chrome on an Android phone. On iPhone and in desktop browsers the app SHALL be usable where the browser allows it, but differences caused by those browsers are accepted.

#### Scenario: Installed on Android
- **WHEN** the user installs the app from Chrome on an Android phone and opens it from the home screen
- **THEN** it runs in its own window, opens without a connection, and plays downloads while the phone is locked

## REMOVED Requirements

### Requirement: Offline update check reports up to date
**Reason**: Known defect, fixed.
**Migration**: Replaced by the modified "Update checks".
