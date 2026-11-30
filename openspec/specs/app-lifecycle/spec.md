# app-lifecycle Specification

## Purpose

Covers installing pod as an app and moving users onto new app versions without interrupting their listening.

## Requirements

### Requirement: New version prompt
When a new app version has been downloaded and is ready, the system SHALL show a banner offering to reload into it. The banner SHALL be held back while an episode is playing and appear once playback is paused or stopped through the app or the system media controls, or ends. A pause made any other way (see playback, Load without playing) keeps it hidden. Reloading SHALL activate the new version.

#### Scenario: Update while idle
- **WHEN** a new version becomes ready and nothing is playing
- **THEN** an update banner with a reload button is shown

#### Scenario: Update while listening
- **WHEN** a new version becomes ready during playback
- **THEN** no banner is shown until playback pauses

### Requirement: Update checks
The system SHALL check for a new version whenever the app becomes visible again, ignoring failures silently. The Settings screen SHALL offer a manual check that shows a checking state, then either an up-to-date message or a failure message when the worker cannot be asked. The checking state SHALL also show during automatic checks. The up-to-date message SHALL also be shown before any check has run. When an update is ready, Settings SHALL offer the reload regardless of playback.

#### Scenario: Without the offline worker
- **WHEN** the user checks for updates while the offline worker is not running
- **THEN** the up-to-date message is shown

#### Scenario: Update ready in Settings during playback
- **WHEN** an update is ready and an episode is playing
- **THEN** Settings still shows the reload button

### Requirement: Offline update check reports up to date
The worker SHALL treat a version lookup that fails (for example when offline) as "no update", so a manual check that cannot reach the server reports up to date instead of failing. This is current behavior and a known defect.

#### Scenario: Manual check offline
- **WHEN** the user checks for updates in Settings while offline
- **THEN** the up-to-date message is shown, not a failure message

### Requirement: Recovery from a broken offline copy
If the offline worker reports that it can no longer serve the current app version, the system SHALL reload the page immediately.

#### Scenario: Evicted app files
- **WHEN** the worker reports an unrecoverable state
- **THEN** the page reloads without asking

### Requirement: Install offer
Where the browser can install the app (Web Install API or an install prompt event), the system SHALL offer an install action in a dismissible banner and in Settings. Where the browser supports neither, or the app already runs installed, no install action SHALL be shown. The browser's own install infobar SHALL be suppressed.

#### Scenario: Install from banner
- **WHEN** the user presses install in the banner and accepts the browser dialog
- **THEN** the app is installed and the install offers disappear

#### Scenario: Unsupported browser
- **WHEN** the app runs in a browser with neither install mechanism
- **THEN** no install banner or Settings entry is shown

#### Scenario: User cancels
- **WHEN** the user dismisses the browser's install dialog
- **THEN** no error is shown; with the Web Install API the offer stays, and with the install prompt event it returns when the browser allows another prompt

### Requirement: Install banner dismissal
Dismissing the install banner SHALL hide it permanently on that device; Settings SHALL keep offering the install. The update banner SHALL take precedence over the install banner.

#### Scenario: Dismissed banner
- **WHEN** the user dismisses the install banner and reloads
- **THEN** the banner stays hidden and Settings still offers install

### Requirement: App navigation
The app SHALL provide icon navigation, each entry with a tooltip and accessible label, to Home, Library, Downloads, Search and Settings, and SHALL open Home for the root and any unknown address.

#### Scenario: Unknown address
- **WHEN** the user opens an address the app does not know
- **THEN** Home is shown
