# Spec Delta

## MODIFIED Requirements

### Requirement: Cached list with background refresh
The system SHALL store only the most recent list on the device, together with the set of subscriptions it was built from. When home opens and the stored list was built from the current subscriptions, it SHALL show that list immediately with a refreshing indicator, then add episodes published after the list was stored, removing duplicates by audio URL. Without a stored list it SHALL show a loading state. A list stored before the stable-identity upgrade SHALL be discarded once.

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

#### Scenario: First visit after the upgrade
- **GIVEN** a list stored before the stable-identity upgrade
- **WHEN** the user opens home for the first time after the upgrade
- **THEN** the stored list is not shown, the list is loaded fresh with a loading state, and later visits use the newly stored list

## ADDED Requirements

### Requirement: Progress on home reflects carried-over state
Home tiles SHALL show progress and completion from state as it is after the shown podcasts' stored state has been carried over to stable identities, including on the first visit after the upgrade.

#### Scenario: Progress on the first visit after the upgrade
- **GIVEN** an episode with 25% saved progress before the upgrade
- **WHEN** the user opens home for the first time after the upgrade and the episode is among the tiles
- **THEN** its tile shows 25% progress
