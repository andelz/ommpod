# preferences Specification

## Purpose

Lets users adjust how pod looks and speaks, and see and protect what the app stores on their device.

## Requirements

### Requirement: Interface language
The Settings screen SHALL offer English and German. Choosing a language SHALL switch the translated interface text immediately and SHALL be kept on the device for later visits. The button labels on episode rows and home tiles (play, download, remove download) and the feed error texts SHALL stay English. Without a stored choice the interface SHALL be English.

#### Scenario: Switch to German
- **WHEN** the user selects "Deutsch" in Settings
- **THEN** the interface text changes to German at once and stays German after a reload

#### Scenario: First visit
- **WHEN** the app is opened for the first time
- **THEN** the interface is in English

### Requirement: Color theme
The Settings screen SHALL offer light, dark and system themes, with labels in the current language. System SHALL follow the device's color-scheme preference, including changes while the app is open. The choice SHALL be kept on the device; without a stored choice the theme SHALL be system.

#### Scenario: Follow the device
- **GIVEN** the theme is system
- **WHEN** the device switches to dark mode
- **THEN** the app switches to dark

#### Scenario: Choice kept
- **WHEN** the user selects light and reloads
- **THEN** the app is light

### Requirement: Storage usage
The Settings screen SHALL show how much storage the app uses out of the available quota, in human-readable units, and, where the browser reports it and it is not zero, a figure labelled as downloads. That figure covers all cached data (episode audio, artwork and offline app files), not only downloads. Where the browser cannot report usage, it SHALL say so.

#### Scenario: Usage available
- **WHEN** the user opens Settings in a browser that reports storage usage
- **THEN** used and available storage are shown, for example "120 MB of 2.1 GB"

#### Scenario: Usage unavailable
- **WHEN** the browser does not report storage usage
- **THEN** a message says usage is unavailable

### Requirement: Storage protection
The Settings screen SHALL show whether the app's storage is protected from automatic eviction. When it is not, Settings SHALL offer a button that asks the browser for protection and then updates the shown status. The browser SHALL be asked at most once per app session, shared with subscriptions and downloads, so pressing the button after an earlier request in the same session changes nothing. Nothing SHALL be shown about protection until the status is known.

#### Scenario: Request protection
- **GIVEN** storage is not protected
- **WHEN** the user presses the protect button and the browser grants it
- **THEN** Settings shows the storage as protected and the button disappears

#### Scenario: Request after an earlier denial
- **GIVEN** the browser denied durable storage at the first subscription in this session
- **WHEN** the user presses the protect button
- **THEN** the browser is not asked again and the status stays unprotected

#### Scenario: Browser without protection support
- **WHEN** the browser offers no way to request or query storage protection
- **THEN** Settings shows the storage as unprotected and the protect button has no effect
