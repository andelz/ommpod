# Spec Delta

## ADDED Requirements

### Requirement: Download records follow stable identity
Download records SHALL be stored under the episode's stable identity. Records stored before the upgrade SHALL be carried over the first time their podcast's feed loads: a record matching a loaded episode's audio URL takes that episode's identity; any other record takes an identity derived from its audio URL. A carried-over download SHALL stay listed and playable, and its stored audio SHALL be kept.

#### Scenario: Download kept across the upgrade
- **GIVEN** an episode downloaded before the upgrade
- **WHEN** its podcast's feed loads for the first time after the upgrade
- **THEN** the episode is still listed under Downloads, plays from the stored copy, and shows as downloaded in its episode list

#### Scenario: Downloaded episode no longer in the feed
- **GIVEN** an episode downloaded before the upgrade that is no longer among the feed's first 50 items
- **WHEN** its podcast's feed loads for the first time after the upgrade
- **THEN** the episode stays listed under Downloads and still plays

#### Scenario: Progress from the Downloads screen
- **GIVEN** a carried-over download whose episode had saved progress
- **WHEN** the user plays it from the Downloads screen
- **THEN** it resumes at the same position its episode list shows
