# Uzu — Plan: Walks tab, Panel and List views

**Version:** 0.2 · 18/11/2026 · **Status:** first lot delivered on iPhone (pull requests #15 and #16); Android, screen reader and trials remain to be done

**Written before V2.** The Walks tab is now « Carte » ([ADR 0055](adr/0055-five-tab-navigation.md)) and shows every kind of place, with both views kept ([ADR 0054](adr/0054-unified-map-and-typed-organizations.md)). The map now refreshes by itself, without the refresh button of this plan ([ADR 0060](adr/0060-map-refreshes-by-itself.md)), and its look follows the [UI charter](design/charter.md). What is still open is in [open questions](open-questions.md), section 5.

The Walks tab offers two views to choose from: the full-screen map with a sliding panel, by default, and a full-screen list ([ADR 0028](adr/0028-walks-map-and-sliding-panel.md)). The choice of a single view waits for trials with users. This document lists what had to be done to go from the prototype to the app, and where each task stands.

## Where we start from

A prototype existed on the local branch `proto/balades-dispositions`. Its code is now in `main`.

- **Content:** the Panel and List views and the "Affichage des balades" (walks display) setting in the profile. The code is in `mobile/src/discover/`.
- **Verified:** tried on the iOS simulator in light and dark mode; tried on a real iPhone.
- **Never verified:** Android, a screen reader, a small screen with enlarged text, people outside the project.

## What is already decided

| Topic | Choice |
| --- | --- |
| Technology | Expo, a single codebase for iPhone and Android |
| Views | Panel by default, List as an option; the current layout is removed |
| Choice of view | In the profile settings, "Affichage des balades", remembered on the device |
| Panel positions | Low, middle, high; opens at the middle |
| Without gestures | The panel header is a button that changes its height |
| Pin tapped | The panel rises, the walk moves to the top, highlighted |
| Search | Panel: the visible area of the map. List: around the user, within a radius of 5, 10 or 25 km |

## Work

| No. | Task | Difficulty | Status |
| --- | --- | --- | --- |
| 1 | Take over the Panel and List views from the prototype; remove the current layout and the temporary selector | Medium | Done |
| 1 bis | "Affichage des balades" setting in the profile: two illustrated choices, Panel by default, immediate effect | Low | Done |
| 2 | Panel view: refresh without pulling, on returning to the tab and by an explicit means | Low | Done |
| 3 | Compact filters, shared by both views: a single row, the rest behind a "Filtres" (Filters) button | Medium | Done differently: a row of menu chips (ADR 0029), without a "Filtres" button |
| 4 | "Ma position" (My location) button to recentre the map | Low | Done |
| 5 | Panel view: say that the list depends on the map, "N balades dans cette zone" (N walks in this area), and an empty state that invites moving the map | Low | Done; the 100-result cap is now flagged |
| 6 | Small screens and enlarged text: fallback rules when the middle position leaves too little map | Medium | Partial: never verified on a small screen with enlarged text; acceptance testing found truncated texts at a very large font size |
| 7 | Android: emulator and real device, panel gestures, back button from map to list, Google map | High | Not done: Android has never been validated |
| 8 | Screen reader: panel header, cards, reading order between map and list | Medium | Partial: labels set, never listened to with a screen reader |
| 9 | Trial of both views with people not comfortable with a phone, without help, then final rule | Outside code | Not done |
| 10 | Cleanup: tests, mobile README, deletion of the prototype branch; removal of the view not kept if only one is kept | Low | Not done |

Tasks 1 to 5 made up the first lot, delivered on iPhone with both views. Tasks 6 to 8 need devices or settings we do not have yet. Task 9 can be done right now.

### Trial details (task 9)

Three instructions, given without explanation:

1. Find the walk closest to your home.
2. Show me all the walks of the week.
3. Open a walk and tell me how many dogs are registered.

Each person tries one view, then the other, in an order that alternates from one person to the next. We note where they hesitate, whether they drag the panel or use the button, whether they understand that moving the map changes the list, and which one they prefer.

## Done when

- In Panel view, on opening, on a recent iPhone, the map and at least two cards are visible.
- The setting changes the view immediately, and the choice is kept after a restart.
- Every action can be done without dragging.
- Search by area, filters, walk creation and the empty, error and loading states work as they do today.
- Both views have run on an iPhone, a simulator and an Android device.
- The people in the trial succeed at the three instructions without help, or the blockages observed are fixed.
- The final rule is written in a new ADR: a single view, or both with their default view.

## Risks

- **Panel library.** The documentation of `@gorhom/bottom-sheet` 5 covers only Reanimated 3 and Gesture Handler 2. The prototype runs with versions 4 and 3 shipped by Expo SDK 58, but this must be re-checked at each version upgrade.
- **Android.** Nothing has been observed there, and the gestures are less proven.
- **Small screens.** On an iPhone SE with enlarged text, the filters take about 300 points and the middle position leaves only about 80 points of map.
- **Comprehension.** In Panel view, the map drives the list without saying so. This is the purpose of task 5 and of the trial.
- **Two views to maintain.** The code specific to each is small, but every change to the tab is verified twice. This cost ends if the trial leads to keeping only one.

## Open questions

| Question | Lead |
| --- | --- |
| Panel position on opening when no walk is nearby | Low, to show the map and invite moving it |
| Means of refreshing | Automatic on returning to the tab, plus a discreet button in the panel header |
| Choosing the view from the Walks tab itself | Later, if the profile setting is too hidden: a discreet icon in the header |
| Default view depending on the device | To be decided after the trial, not before |
