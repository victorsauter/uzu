# ADR 0019 — Notifications and scheduled tasks: in-memory queue, periodic loop, at-most-once reminders

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0036](0036-suspension-et-signalements.md) (notification of reports, suspension).

## Context

Batch 3 sends push notifications for each event of the specification (§4.4) and runs two jobs that have no request behind them: the reminder two hours before a walk and the creation of the next walk of a weekly series (§4.5). ADR 0008 chooses the Expo service for sending. We must decide where and when these sends and jobs run.

Constraints: a notification must never make the request that caused it fail or slow down; it must only leave once the event is saved; each reminder leaves only once, even after a restart or with several API instances; a series never has more than one upcoming walk. The pilot runs on a single small instance, with no infrastructure other than PostgreSQL.

## Decision

- **Notifications.** The request handler drops an event (type, subject, author of the action, recipients) into an in-memory queue (`NotificationQueue`, a bounded `Channel`) **after** the transaction is committed, then responds. A background service (`NotificationDispatcher`) reads the queue and hands each event to `NotificationService`, which removes the author and duplicates, applies the preferences, loads the devices, composes the French texts and calls `IPushSender`. Failures are logged and do not stop the loop. `IPushSender` has two implementations: `ExpoPushSender` (batches of 100, removal of devices flagged `DeviceNotRegistered`) and `LoggingPushSender`, chosen by `Notifications:Provider` (`Log` by default).
- **Scheduled tasks.** The logic is in ordinary services (`WalkReminderJob`, `WalkSeriesJob`) that receive the clock (`TimeProvider`). A hosted service (`BackgroundJobsService`) calls them at a fixed interval (`BackgroundJobs:Interval`, one minute by default) and survives their exceptions. `BackgroundJobs:Enabled` disables it; the tests turn it off and call the services with a controlled clock.
- **At-most-once reminders.** The reminder is reserved in the database before sending: a single `UPDATE walks SET reminder_sent_at = now WHERE reminder_sent_at IS NULL AND status = 'Scheduled' AND starts_at > now AND starts_at <= now + 2 h RETURNING id`. Two simultaneous runs cannot reserve the same walk; a restart does not send it again. Changing the start time resets the reservation.
- **One upcoming walk per series.** Creating the next one locks the series row (`SELECT … FOR UPDATE`) and rechecks under this lock that no walk of the series is upcoming, as ADR 0015 does for capacity.

## Consequences

- No new dependency (no scheduler, no message broker); several instances can run the tasks without interfering, the database arbitrates.
- "At most once" guarantee, not "at least once": a stop between the reservation of a reminder and its sending, or notifications still in the queue when the process stops, are lost. This is acceptable for convenience notifications; the information stays in the application.
- A notification leaves about one minute at most after a reminder falls due; a walk created less than two hours before its start gets its reminder at the next run of the task (the text gives the time, not "dans 2 heures").
- Expo delivery receipts (`getReceipts`) are not consulted: an unregistered device is removed only when the immediate ticket reports it. To be added if dead tokens pile up.
- The next walk takes the local time of the previous one; a nonexistent local time (switch to summer time, between 2:00 and 3:00) is shifted by one hour and stays so afterwards. Unlikely case for a walk.

## Rejected alternatives

- **Sending inside the request.** Simple, but ties the duration and success of the request to the Expo service.
- **Table of notifications to send (outbox) in the database.** Guarantees sending even after a stop, at the cost of a table, a sweep and a cleanup; disproportionate for a pilot.
- **Dedicated scheduler (Quartz.NET, Hangfire).** Brings persistence and a dashboard, but one more dependency and more tables for two one-minute tasks.
- **PostgreSQL advisory lock to run the tasks on one instance only.** Useless as long as each task is safe under concurrency by itself.
- **Mark the reminder after sending.** Gives "at least once" but duplicates in case of simultaneous runs or a stop during sending; the specification asks for a single send.
