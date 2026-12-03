# ADR 0008 — Push notifications, without real time

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0052](0052-unified-messaging.md) (no real time confirmed for V2: unified inbox, 15-second refresh in an open conversation).

## Context

The V1 scope keeps a simple message thread per walk, with no real time and no photos. Registered participants must be notified of a registration, an approval, a change, a new message and the approach of the walk.

## Decision

The application does not open a permanent connection with the API. The thread loads when opened and refreshes on demand; new items arrive by push notification.

Notifications go through the Expo notification service, which relays them to Apple and Google.

## Consequences

- No real-time infrastructure to host or monitor.
- A message appears for the others after a notification or a refresh, not instantly.
- The API stores one token per device and deletes it when it is no longer valid.
- Reminders before a walk need a scheduled task on the server side.
- Sending depends on a third-party service; replacing it later only touches the sending.

## Rejected alternatives

- **Real-time messaging.** Nicer, but outside the scope and makes hosting heavier.
- **Link to an external group.** Nothing to build, but the conversations leave the application.
- **Direct sending to Apple and Google.** Removes the intermediary, at the cost of two integrations to maintain.
