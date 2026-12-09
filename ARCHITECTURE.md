# Hola Mundo — Architecture

Technical reference for developers and agents. Player-facing text belongs in
`README.md`. Shared conventions: `external/BalatroKit/BALATRO_MODS_METHODOLOGY.md`.

## Identity

| Item | Value |
|---|---|
| SMODS id | `hola_mundo` |
| Prefix | `hola` |
| Entry point | `main.lua` |

## Objects

No SMODS objects. The mod adds one UI element:

| Element | Where | Built by | Text |
|---|---|---|---|
| Title banner (`UIBox` with a `DynaText`) | Title screen, top centre (`align = "tm"`, attached to `G.ROOM_ATTACH`) | `src/title.lua` | `localize("hola_greeting")` (`misc.dictionary`) |

## Hooks

| Function | Why | What it adds |
|---|---|---|
| `Game:main_menu` (wrapped in `main.lua` via `title.hook`) | No SMODS object, hook or context draws on the title screen | Calls the original, then `title.show`. The banner belongs to the main menu stage, so starting a run removes it with the stage; `title.show` also removes a previous banner so they never stack |

## Pure logic (`src/logic.lua`)

| Item | Rule |
|---|---|
| `BANNER` | Scale 1.6, 0.3 units from the top, padding 0.25 |
| `banner_text(localized)` | The localized text, or `FALLBACK_TEXT` when it is missing, empty or `"ERROR"` |

## Lovely patches

None.

## Known interactions

None recorded.
