# Spec Delta

## ADDED Requirements

### Requirement: Data stays on the device
Subscriptions, positions, completed marks, downloads and settings SHALL be stored only on the device. The app SHALL NOT require an account and SHALL NOT sync between devices. Exporting subscriptions as OPML is the only backup (see opml-exchange).

#### Scenario: Second device
- **WHEN** the user opens the app on another device
- **THEN** it starts empty, and subscriptions can be brought over with an OPML file
