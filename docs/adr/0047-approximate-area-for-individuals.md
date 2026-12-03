# ADR 0047 — Approximate area for individuals

- **Status:** Proposed
- **Date:** 01/12/2026
- **Note:** "an individual is never shown at home" and "appearing on the map is off by default" are decisions of the project owner ([V2 scope](../scope-v2.md), question 24 of the [V2 plan](../plan-v2.md)).
- **Amended:** 2026-12-02, see the last section (how other members see an approximate place).
- **Refines:** [ADR 0021](0021-map-and-mobile-location.md) (the phone's position was only used on the spot; a rounded area is now stored).

## Context

In V1, the API keeps no user position. The phone provides its position (`expo-location`, "while in use" permission) to center the map and search nearby walks (ADR 0021); it is never saved. Only walk meeting points are stored.

V2 needs a place per person, even when the app is closed:

- the profile shows a commune (« Seppois-le-Haut »);
- the map shows members available to look after dogs (ADR 0054);
- the feed picks nearby souvenirs and automatic cards (ADR 0051);
- a published care request has a place (ADR 0053);
- the "new dog nearby" card locates the dog through one of its humans.

The pilot area is rural. An exact address, or even a point precise to 200 m, designates a house and tells where a dog lives, sometimes a child. A position sent by the phone is often the home. It must therefore never be stored as is: not in the database, not in the logs, not in an error message.

## Decision

1. **What is stored.** `User.HomeArea` (`geography(Point, 4326)`, nullable) and `User.HomeAreaLabel` (2 to 80 characters). The point is always the **center of a cell** of a fixed grid; never the received point.
2. **Deterministic grid, server side.** Cell size `HomeArea:CellSizeKm`, 2 by default, from 1 to 10. Latitude step = size / 111.32 km. The latitude is rounded to the cell, then the longitude step is computed on that rounded latitude: every point of a cell gives exactly the same center. The center is less than half a diagonal away from the received point. Rounding happens before any write (`HomeArea.cs`).
3. **Endpoints.** `PUT /me/home-area { latitude, longitude, label }` → `HomeAreaResponse { label, latitude, longitude, radiusMeters }` (cell center); `DELETE /me/home-area` clears both columns. Latitude outside [-90, 90] or longitude outside [-180, 180]: a validation error whose message does not echo the value.
4. **Nothing raw in traces.** Request logs, validation errors and business logs never contain the received position. Only the rounded center is read back and returned.
5. **What is shown.** `MeResponse.homeArea` gives the person their center and radius. `PublicUserResponse.homeAreaLabel` gives others the label only. On a map, an individual is a **circle** centered on their cell (`radiusMeters`), never a pin. `radiusMeters` is half the cell diagonal: the circle contains the whole cell, hence the real point.
6. **Label suggested by the phone.** The app suggests a label through the system's reverse geocoding (`expo-location` `reverseGeocodeAsync`, no third-party service or key), from the position chosen on the map (`MeetingPointPicker`). The person can edit it. The server does no geocoding.
7. **Consent.** The area is optional. Without it, everything stays usable: the feed uses the phone's position or the default center. Appearing on the map as a carer is an explicit choice, off by default (`CarerProfile.ShowOnMap`, task 40); it requires an area (409 `carer.home_area_required`). The « Ma zone » screen explains what is stored and shown.
8. **Uses of the area.** Profile (label only), carer pin (ADR 0054), default reader point in the feed, area of a souvenir without a linked walk (ADR 0051), area of a published care request (ADR 0053), "new dog" card (commune only). Each use takes the already rounded center, without any new precision.
9. **Professionals apart.** An organization has an exact, public point entered by its manager (ADR 0054). This rule concerns individuals only.

## Consequences

- **Migration.** `AddHomeArea` adds `users.home_area` and `users.home_area_label`. No data to carry over.
- **Changing the cell size** only affects later writes: stored centers stay those of the old grid, still approximate. Nothing is recomputed, since the original point no longer exists.
- **Account deletion.** The `users` row goes, the area with it. Souvenirs keep their cell area until their own deletion (ADR 0051), which follows the account's.
- **Suspension.** The area stays. The carer pin disappears from the map while the suspension lasts (ADR 0054).
- **Blocking.** The label is on the profile, hidden both ways (ADR 0048); so is the pin.
- **Notifications.** None.
- **Privacy in a village.** A 2 km cell may contain a single hamlet. Safeguards are the optional area, the map off by default and the adjustable size. The risk is written in the scope and must be presented to the lawyer (legal basis, stores' "data safety" forms).
- **Acceptance.** `select st_astext(home_area) from users` must return cell centers only (task 66).
- **Reverse geocoding on Android** without key or third-party service: not verified. If it does not answer, the label field stays empty and the person types it.
- **ADR 0021 refined.** The phone's position is still requested "while in use"; a rounded area, chosen by the person, is now stored.

## Open questions

- **Cell size.** 2 km by default (question 9 of the plan); to revisit with the first pilot feedback.

## Rejected alternatives

- **Store the exact point and blur it on display.** The sensitive data exists in the database, the backups and the logs; a display bug or a leak reveals it.
- **Random offset around the real point.** Each update gives a different point: averaging several answers converges on the home. The grid always gives the same center.
- **Commune only, without a point.** It would need server-side geocoding (third-party service or a commune database) to compute distances, and a large commune would distort the feed and the map.
- **Reverse geocoding on the server.** A third-party service would receive the raw position; the phone does it without sending anything.
- **Phone position at each opening, no stored area.** The profile and the carer map could show nothing while the person is not using the app.
- **Carers visible on the map by default.** Rejected by the owner: privacy in a village (question 24 of the plan).

## Amendment, 2026-12-02: how other members see an approximate place

The decision above is unchanged; only the drawing changed in the app (`ApproxMarker`, `approximatePoint`, `HomeAreaMap`).

- **Server unchanged.** For a carer or a care request, `GET /places` still returns the center of a grid cell of about 2 km, `approximate = true` and `radiusMeters`. The raw position is never stored nor returned.
- **No circle for other members.** The circles around every carer and request made the map unreadable. The app now draws a single marker at a pseudo-random point inside the zone, not at the center.
- **Deterministic offset.** The offset is derived from the place id only: a hash of the id seeds a small generator that gives two numbers u1 and u2 in [0, 1). Distance from the center = 0.75 x `radiusMeters` x sqrt(u1) (uniform over the disc), bearing = 2 x pi x u2. It is deterministic on purpose: an offset that changed at each display could be averaged to recover the center. It is used for drawing only; lists, cards and distances keep the API's values.
- **Ring.** The marker carries a thin dashed ring, which tells it from the exact pin of a professional. The place card keeps the sentence « Zone approximative, l’adresse reste privée. ».
- **Circle kept for the owner.** The circle remains only on the member's own « Ma zone » screen, which only that member sees.
- **Organizations** (professionals, clubs) keep their exact point.
