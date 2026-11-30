# subscriptions Specification

## Purpose

Keeps the user's set of followed podcasts on the device, free of duplicates, and shows it as the library.

## Requirements

### Requirement: Subscribe to a podcast
The system SHALL add a podcast to the user's subscriptions and store it on the device so it survives reloads.

#### Scenario: Subscribe
- **WHEN** the user subscribes to a podcast
- **THEN** it appears in the library and is still there after the app is reloaded

### Requirement: Duplicate subscriptions are prevented
The system SHALL ignore a subscribe request for a podcast whose identity is already subscribed, or whose feed URL matches a subscribed podcast's feed URL. Feed URLs SHALL be compared ignoring case, surrounding whitespace, a leading `http://`/`https://` scheme and any number of trailing slashes; `www.`, ports and query strings are significant.

#### Scenario: Same podcast twice
- **WHEN** the user subscribes to a podcast that is already subscribed
- **THEN** the library still contains it once

#### Scenario: Same feed from another source
- **GIVEN** a subscribed podcast with feed `https://example.com/feed/`
- **WHEN** a podcast with a different identity but feed `http://EXAMPLE.com/feed` is subscribed
- **THEN** it is not added

### Requirement: Unsubscribe
The system SHALL remove a podcast from the subscriptions and from device storage. Its listening progress, completion marks and downloads SHALL be kept. Unsubscribing from the library SHALL ask for confirmation first; the toggles in search results and on the episode list SHALL unsubscribe without confirmation.

#### Scenario: Unsubscribe from library
- **WHEN** the user chooses unsubscribe on a library entry and confirms
- **THEN** the podcast disappears from the library

#### Scenario: Unsubscribe cancelled
- **WHEN** the user chooses unsubscribe on a library entry and cancels the confirmation
- **THEN** the podcast stays subscribed

### Requirement: Library view
The library SHALL list all subscribed podcasts with artwork, title, author and episode count, and SHALL show an empty-state message with a hint when there are none. Selecting a podcast SHALL open its episode list.

#### Scenario: Empty library
- **WHEN** the user has no subscriptions and opens the library
- **THEN** an empty-state message and hint are shown

### Requirement: Durable storage requested on first subscription
On a subscription, the system SHALL ask the browser to keep the app's storage durable (exempt from automatic eviction). The request SHALL be made at most once per app session, shared with downloads and the protect button in Settings, and SHALL NOT be made when storage is already durable.

#### Scenario: First subscription
- **WHEN** the user subscribes to their first podcast in a session and nothing has asked for durable storage yet
- **THEN** the system requests durable storage from the browser

#### Scenario: Already requested this session
- **GIVEN** a download earlier in the session already asked for durable storage
- **WHEN** the user subscribes to a podcast
- **THEN** the browser is not asked again
