# Design system

Seed of the `desktop-app` profile: the design phase adapts it once and the project owns it afterwards (practices `UX-09` to `UX-13`).

## Motion tokens

| Token | Default | Use |
|---|---|---|
| `--motion-duration-fast` | 100ms | Hover, pressed |
| `--motion-duration-base` | 160ms | Focus ring, color and opacity changes |
| `--motion-duration-slow` | 200ms | Panels and dialogs; never longer |
| `--motion-easing` | `ease-out` | All transitions |
| `--motion-pressed-scale` | 0.98 | Pressed state of buttons and cards |

Animate only `transform` and `opacity`. With `prefers-reduced-motion: reduce` set every duration to `0ms` and drop the scale; keep the color change.

## Control states

| Control | Hover | Pressed | Focus | Disabled | Loading |
|---|---|---|---|---|---|
| Button | color shift | scale token | ring, never removed | muted, no pointer | label says it is working, blocks repeats |
| Link | underline or color | color shift | ring | n/a | n/a |
| Input | border color | n/a | ring | muted | n/a |
| Card (if clickable) | lift or color | scale token | ring | muted | n/a |

Hover never carries information that touch cannot reach. Touch targets are at least 44 px.
