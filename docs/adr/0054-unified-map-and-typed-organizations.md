# ADR 0054 — Unified map and typed organizations

- **Status:** Accepted
- **Date:** 01/12/2026
- **Note:** "show everything, then filter", individuals in an approximate area, professionals at an exact point, and carers on the map only after opting in (off by default) are decisions of the project owner ([V2 scope](../scope-v2.md), question 24 of the [V2 plan](../plan-v2.md)).
- **Amended:** 2026-12-02, see the last section (approximate places, filters, creation menu).
- **Refines:** [ADR 0021](0021-map-and-mobile-location.md) (the map shows more than walks, with circles for individuals), [ADR 0028](0028-walks-map-and-sliding-panel.md) (the Walks tab becomes the map of everything; both views are kept) and [ADR 0030](0030-uzu-visual-identity.md) (one color token per pin type).
- **Refined by:** [ADR 0078](0078-name-and-kind-of-an-approved-organization.md) (once approved, the name and kind change through an accepted request only).

## Context

In V1, the first tab, « Balades » (`index`), shows walks only, from `GET /walks`, in two views: Panel (map and sliding sheet, default) and List (ADR 0028). Walk pins are drawn by the app (`WalkPin`, paw), in fawn; professional walks use the `pro` token (ADR 0030). An organization has a city only, no point and no contact (V1 specification §3); it is validated by hand by an administrator (§4.6).

V2 wants a single map of everything ([V2 scope](../scope-v2.md), block E): paw = walks, house = members available to look after dogs, building = kennels and other professionals, school = clubs and educators, plus published care requests. Filter chips, « Tout » by default. A simple showcase page per type, without booking (V3).

Constraints:

- an individual is never shown at home: a circle centered on their cell (ADR 0047);
- a carer appears only if they opted in (`CarerProfile.ShowOnMap`, off by default);
- walks already have their own endpoint, filters and contract, used by both views;
- every color goes through a token whose contrast is tested, in light and dark (ADR 0030).

## Decision

1. **Typed organizations.** `Organization.Kind` (`OrganizationKind`): `Club`, `Educator`, `Kennel`, `OtherProfessional`, required at creation; existing organizations become `Club`. New fields: `Location?` (exact point, entered by the manager with `MeetingPointPicker`), `AddressLabel` (≤ 160), `Phone`, `Website` (`https` only), `PublicEmail`, all optional and format-checked. The address is public. Validation stays manual, as in V1: only an `Approved` organization is visible.
2. **Showcase page.** Up to 10 photos per organization (`POST /organizations/{id}/photos { photoId }` from a draft, `DELETE /organizations/{id}/photos/{photoId}`; 11th: 409 `organization.photo_limit`), managed by its manager only. Contact actions (call, website, e-mail, directions) shown only when the field is filled. No booking, calendar or availability.
3. **`GET /places` next to `GET /walks`.** `GET /places?lat&lng&radiusKm&kinds=Carer,Kennel,Professional,Club,CareRequest&limit` returns `[{ kind, id, title, subtitle, latitude, longitude, approximate, radiusMeters?, photoUrl?, userId?, organizationId?, careRequestId? }]` (`PlaceKind`). Walks stay on `GET /walks`, unchanged. Radius ≤ 100 km, 200 results at most, `kinds` filter.
4. **Pin rules.**
   - **Carer** (`Carer`): available carer profile, `ShowOnMap` true, area set, active account, not hidden (ADR 0048). Point = cell center, `approximate = true`, `radiusMeters` from ADR 0047.
   - **Organization**: `Approved` with a point; `Club` and `Educator` → `Club`, `Kennel` → `Kennel`, `OtherProfessional` → `Professional`. Exact point, `approximate = false`.
   - **Care request** (`CareRequest`): published, `Open`, upcoming, at the center of the creator's cell, `approximate = true`, `radiusMeters` as in ADR 0047 (ADR 0053).
   - No point of an individual is anything other than a cell center (`PlacesPrivacyTests`).
5. **Display.** Walks: paw pin (existing). Carer: house glyph and a circle (`ApproxZone`, `Circle` from `react-native-maps`), never an address pin. Kennel and other professional: building. Club and educator: school. Care request: an approximate zone, a circle (`ApproxZone`) drawn with the request glyph, never a pin at an address (ADR 0047, point 5), with its « Demandes » chip, included in « Tout » (question 10 of the plan). New icons in `src/components/Icon.tsx`.
6. **Filter chips.** « Tout » by default, then one chip per pin family (`MapFilterChips`): walks, carers, kennels and other professionals (one chip covering the `Kennel` and `Professional` kinds), clubs and educators, care requests. The app combines `GET /walks` and `GET /places` (`kinds`) according to the active chips.
7. **Color tokens.** One token per pin type in `mobile/src/theme/tokens.ts`, in light and dark, with its pair for the glyph drawn on it. The `pro` token keeps marking professional walks. Final token names are chosen by task 60. The color is never the only cue: each type has its own glyph. Contrasts are checked by `src/theme/__tests__/theme.test.ts` (3:1 for meaningful icons, 4.5:1 for text).
8. **Views kept.** Panel (default) and List stay (ADR 0028). The List shows all filtered types, sorted by distance. The tab is renamed « Carte » (`tabs.discover`); its file stays `index` (ADR 0055).

## Consequences

- **Migration.** `AddOrganizationShowcase` (kind, point, address, contact, `photos.organization_id`); existing rows become `Club`.
- **Authorization.** Only the manager edits the page and its photos; `GET /places` is open to any signed-in member.
- **Account deletion.** The carer profile and the area go with the account, the pin with them. Organizations follow the V1 rule (closed when the only manager leaves); their photos stay with `UploaderId` null (ADR 0046).
- **Suspension.** Pins of a suspended carer and their care requests disappear (requests are cancelled, ADR 0053).
- **Blocking.** No pin of a hidden person; walks keep the V1 rule (ADR 0048).
- **Reports.** An organization photo is reportable as `Photo` (ADR 0049).
- **Notifications.** None.
- **Cost.** Two requests per map move instead of one, each capped; acceptable at pilot scale.
- **Mobile.** `WalksMap`, `PanelLayout`, `ListLayout` and `shared.tsx` take the new types; `jest.setup.ts` simulates `Circle`. Android rendering is checked in the emulator only.
- **Refined ADRs.** ADR 0021: circles for individuals, places endpoint. ADR 0028: the tab shows everything, both views kept. ADR 0030: tokens per pin type.

## Open questions

- **Lot 6 shipped last.** If time runs short, the unified map can come last without breaking the rest; only the demo data depends on it (task 62).

## Rejected alternatives

- **A single endpoint for walks and places.** Would rewrite the walk contract and its filters, used by both views, for no gain; walks are not a "place".
- **A separate entity for kennels and professionals.** Duplicates validation, membership and pages; a typed organization reuses the V1 rules (question 17 of the plan).
- **Exact point for carers who agree.** Contrary to the "never at home" principle; the circle is enough to find someone nearby.
- **Carers visible by default.** Rejected by the owner (question 24).
- **One tab per content type.** A menu slot per type, against "show everything, then filter".
- **Native pins colored by type.** Native pins accept no glyph (ADR 0030); the color would be the only cue.

## Amendment, 2026-12-02: approximate places, filters, creation menu and search

The decisions above stand; the app changed in four ways. The server is unchanged except for the `size` parameter of `GET /places`, which already existed.

- **Approximate places.** Individuals (carers, care requests) are no longer drawn as circles for other members. The server still returns the center of a 2 km cell with `approximate` and `radiusMeters`; the app draws one marker at a deterministic pseudo-random point inside the zone (offset derived from the place id only: distance = 0.75 x `radiusMeters` x sqrt(u1), bearing = 2 x pi x u2), with a thin dashed ring to tell it from an exact pin. The circle remains only on the member's own « Ma zone » screen. Organizations keep their exact point. Details and reasons: [ADR 0047](0047-approximate-area-for-individuals.md), amendment of the same date.
- **Filters.** The two walk filter pills (period, size) are replaced by one « Filtres » pill that opens a sheet with a general section « Mon chien » (the dog's size, which applies to walks and, through the `size` parameter of `GET /places`, to carers) and a section « Balades » (period). The kind chips are unchanged.
- **Creation.** Creating a walk, a care request or a souvenir moved to a « Créer » menu; the tab bar side of this change is described in [ADR 0058](0058-tab-bar-with-central-create-button.md).
- **Search and a lighter top.** The map is full-bleed and nothing but the small round buttons (Agenda, « Ma position ») sits at its top. The kind chips and the « Filtres » pill moved into the bottom panel, under a new **search field** (« Rechercher sur Uzu »): at the top of the panel in the panel view, at the top of the list's header in the list view (and at the bottom of the list's full-screen map). The panel's low position shows exactly the search field and the chips row, above the tab bar and clear of the raised « + » of ADR 0058; the middle position shows the list. Nothing appears or disappears depending on the lit chip. The search field is a button that opens a **full-screen search screen** (superseded by the amendment below: the search now happens in place; `GET /search`, spec V2 §4.17): category shortcuts when empty, then professionals, people and localities. A member is never shown with a distance or a place (the API gives none, by design). Localities come from the phone's own geocoder (no third-party service, like ADR 0047): nothing is sent to a server for them, and the screen never asks for the location permission. Choosing a category lights its chip; choosing a locality moves the map there. The filters now also reach the carers: the dog size (`size`) and a new « Gardes » section, the kind of care (`careKinds`), go to `GET /places`, and the server does the filtering.

## Amendment, 2026-12-02: search in place in the panel

The decisions above and the first amendment stand, except that the search no longer has a screen of its own. The server and the specification (V2 §4.17) are unchanged.

- **Why.** The product owner found that the separate screen, opened with a fade, took him out of the map. The model is Apple Maps: the search happens where the field is, with the map still there.
- **Panel view.** The search field is a real text input at the top of the bottom panel. One tap focuses it, raises the same panel to its high position (the position it had is remembered), and brings up the keyboard. The chips row and the count caption give way, so the top of the panel keeps the grabber and the field with « Annuler ». The panel's list is replaced by the search content: the category shortcuts when the text is empty, then « Catégories », « Professionnels », « Personnes » and « Lieux ». « Annuler » clears the text, lowers the keyboard, puts the panel back where it was and gives the list back. Dragging the panel down or scrolling the results lowers the keyboard but keeps the search and its text; at the low position only the field shows, and focusing it raises the panel again. A category lights its chip and a locality centres the map; both close the search, with the panel at its middle position. A professional or a person pushes their page, and the search is still there, text included, on the way back. Tapping a marker closes the search and shows its card. The map stays mounted, visible and alive: its searches and the silent 60 s refresh of ADR 0060 keep running.
- **List view.** Focusing the field opens a `SearchSurface` over the list: its own field is pinned at the top and the list stays mounted under it, so its scroll offset survives. Choices behave as in the panel (a category lights its chip, a locality opens the full-screen map on it).
- **List's full-screen map.** The same surface slides up from the bottom, over the map, which stays mounted. Nothing moves with « Réduire les animations »: the surface then simply appears. A category lights its chip and a locality moves that map, both closing the search and leaving the map shown.
- **Removed.** The route `src/app/(app)/search.tsx` and its `Stack.Screen`, the `mapIntent` store that carried a choice back to the tab (`src/lib/mapIntent.ts`), the `SearchField` button component, `openSearch` and the `centerRequest` plumbing. The logic lives in `useMapSearch` and the pieces in `MapSearch.tsx` (`src/discover/`), shared by the three places that search.
- **Keyboard decisions.**
  - The map tab opts out of the screen's keyboard avoidance (`avoidKeyboard={false}` on `Screen`): with it on, the whole tab shrank when the keyboard came up, the map moved under the panel and the panel's list was cut short, the screen, the bottom sheet and the list's own inset each making room for the keyboard. With it off, the map does not move.
  - The bottom sheet uses `keyboardBehavior="extend"`, `keyboardBlurBehavior="none"` and `enableBlurKeyboardOnGesture`: the keyboard comes with the high position, the panel is not lifted by the keyboard's height (the list pads its end instead), the panel does not move when the keyboard goes, and dragging the panel lowers the keyboard.
  - The low and middle heights keep the at-rest measure of the pinned top while searching, so the positions do not jump when the chips and the caption give way.
  - Over the full-screen map, `autoFocus` alone left the focus on the field under the surface on iOS (the text typed went nowhere), so the surface gives the focus to its own input again once the slide is over. With reduced motion nothing slides and `autoFocus` is enough.
- **Unchanged.** `GET /search` (spec V2 §4.17), the 2-character minimum and the debounce before a request, the rule that a member is never shown with a distance or a place, the localities from the phone's own geocoder with silent failure, and no location permission asked by the search.
- **Not done.** Recent searches, as Apple Maps shows them, are not in the specification and are not built.
- **Checked.** On the iOS simulator only, in the light theme at the normal text size. Not on Android, not on a real device, not in the dark theme, not with large text, not with VoiceOver.
