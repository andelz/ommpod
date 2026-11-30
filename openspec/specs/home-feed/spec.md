# home-feed Specification

## Purpose

Gives the home screen a quick-loading view of the newest episodes across all subscribed podcasts.

## Requirements

### Requirement: Recent episodes across subscriptions
The home screen SHALL show the 12 most recently published episodes across all subscribed podcasts, newest first, as tiles with artwork, play, download and listening-progress indicators. Feeds that fail to load SHALL be left out without failing the whole list.

#### Scenario: Several subscriptions
- **GIVEN** three subscriptions with 50 episodes each
- **WHEN** the user opens home
- **THEN** the 12 newest episodes across all three are shown, newest first

#### Scenario: One feed fails
- **WHEN** one subscription's feed cannot be loaded
- **THEN** the list is built from the remaining subscriptions

### Requirement: Welcome and empty states
With no subscriptions, home SHALL show a welcome message instead of the list. With subscriptions but no episodes and no error, it SHALL show an empty-state message.

#### Scenario: New user
- **WHEN** a user with no subscriptions opens home
- **THEN** a welcome message is shown and no feed is loaded

#### Scenario: All feeds fail
- **WHEN** every subscription's feed fails to load and no cached list exists
- **THEN** the empty-state message is shown

### Requirement: Cached list with background refresh
The system SHALL store only the most recent list on the device, together with the set of subscriptions it was built from. When home opens and the stored list was built from the current subscriptions, it SHALL show that list immediately with a refreshing indicator, then add episodes published after the list was stored, removing duplicates by audio URL. Without a stored list it SHALL show a loading state.

#### Scenario: Return visit
- **GIVEN** a stored list for the current subscriptions
- **WHEN** the user opens home
- **THEN** the stored list appears immediately and a refreshing indicator is shown until the update finishes

#### Scenario: Subscriptions changed
- **WHEN** the user subscribes to another podcast and opens home
- **THEN** the stored list is not used and the list is loaded fresh

#### Scenario: Refresh keeps stored episodes
- **WHEN** the refresh runs
- **THEN** fetched episodes published after the time the stored list was saved are added to the stored episodes, duplicates by audio URL are removed, and the result is sorted newest first and cut to 12

#### Scenario: Feed missing from the first load
- **GIVEN** a subscription's feed failed to load when the stored list was built (or every feed failed and an empty list was stored)
- **WHEN** home is opened later and the feed now loads
- **THEN** only that feed's episodes published after the list was stored are added; its older episodes do not appear until the subscriptions change

### Requirement: Short-term reuse
Within 10 minutes of the last load for the same subscriptions, opening home again in the same session SHALL show the previous list without fetching feeds.

#### Scenario: Quick navigation back
- **WHEN** the user leaves home and returns 2 minutes later
- **THEN** no feeds are fetched and the same list is shown

### Requirement: Navigating from a tile
Selecting a tile SHALL load the episode into the player without starting playback and open the full player. The tile's podcast link SHALL open that podcast's episode list. Arrow keys SHALL move between tiles in grid order (left/right by one tile, up/down by one row).

#### Scenario: Open podcast from tile
- **WHEN** the user activates the podcast name on a tile
- **THEN** the episode list for that subscribed podcast opens
