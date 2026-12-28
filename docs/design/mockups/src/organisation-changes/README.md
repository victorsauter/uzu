# Generators of the organisation mock-ups

These scripts drew the `org-admin-*.png` and `org-owner-*.png` files of [`docs/design/mockups/`](../..), validated by the project owner on 28/12/2026 ([ADR 0080](../../../../adr/0080-organization-screens-validated-on-28-december-2026.md)). They draw mock-ups, not screenshots of the app. Each screen is described in section 12 of the [UI charter](../../../charter.md).

| File | Role |
| --- | --- |
| `kit.py` | Colours, sizes and components, copied from `mobile/src/theme/tokens.ts` and the charter |
| `screens.py` | One function per screen, and the list of the versions to draw (iOS, Android, dark) |
| `sheet.py` | Contact sheets that put the light iOS screens side by side. Working documents, not stored |

## Render

From this folder, with Google Chrome installed and the dependencies of `mobile/` installed (about 30 seconds for everything):

```sh
python3 screens.py                      # every screen
python3 screens.py org-owner-O3         # only the names that contain this text
python3 screens.py && python3 sheet.py  # the screens, then the contact sheets
```

- One HTML file and one PNG file per screen are written in this folder, which ignores them. To change a stored mock-up, render it, look at it, then copy the PNG to `docs/design/mockups/`.
- iOS screens are 390 x 844 and Android screens 412 x 915, rendered at double resolution.
- The scripts read the mascot and the title font from the `mobile` folder of this checkout. To read them from another one: `UZU_MOBILE=/path/to/another/mobile python3 screens.py`.

## What depends on the machine

- **Roboto** (Android screens): the paths `RB` and `RBOLD` at the top of `kit.py` are those of the Mac that drew the screens. Change them to your own copies of Roboto Regular, Medium and Bold. A font that is not found raises no error: the text is drawn with another one.
- **San Francisco** (iOS screens) is the system font of macOS.
- **Google Chrome**: the path `CH_` in `screens.py` is the one of macOS.

## Rejected options

The scripts still draw the options the owner did not choose, since the contact sheets compare them: `org-admin-A1-B-*`, `org-owner-O1-A-*` and `org-owner-O4-notifications-B`. Do not copy these images to `docs/design/mockups/` and do not build them.
