---
name: paws-review-ux
description: >-
  Read-only reviewer: checks that the changed screens follow the UX practices, the design and the project's UX standards. Runs as a subagent
  and returns PASS or FAIL with findings. Use when asked to review the interface, or through paws-review-all for projects with a user interface:
  "revisa la interfaz", "review the UX". Never edits files.
---

# paws-review-ux

Run as a read-only subagent with its own context. Scope: the screens and interface texts changed by the diff of the branch against the base branch
(or, on the base branch, since the last release tag). Projects without a user interface skip this reviewer.

Sources: `node .paws/bin/paws.mjs practices` (`UX-nn`), `docs/design/` (boards and design system), `docs/design/ux-standards.md` (project-specific rules)
and the project's own `docs/review/ux.md` when present.

Check, quoting the practice id and `file:line` for each finding:

1. The changed screens match their boards in `docs/design/`; a `[screen]` task without a board is a finding only as `FORMATS.md` section 3 says (a done screen task without a board tag is a WARNING).
2. Practices `UX-01` to `UX-06`: option order, stable control size across tabs and modes, keyboard operation with a visible focus, contrast, touch targets, language.
3. Microcopy (`UX-07`, `UX-08`): every new note, hint or helper text has its stated reason; flag decorative, motivational or "tip" text (a WARNING).
4. Control states (`UX-09` to `UX-13`): hover, pressed, focus, disabled and loading states exist, transitions use the design system tokens and respect reduced motion, and nothing depends on hover alone.
5. Accessibility basics: labels on every field, alt text, headings in order, error messages tied to their fields.
6. Responsive behavior at phone, tablet and desktop widths. When a dev server runs (`AGENTS.md`, `run`), open the changed screens with the browser tools and take screenshots at about 375, 768 and 1280 px,
   including hover, pressed and focus where it matters. If no server or browser tool is available, list exactly what could not be checked; never claim PASS for it.

Return `PASS` or `FAIL`; a finding is a **BLOCKER** (violates a MUST practice or the approved design, or the screen is unusable at a width) or a **WARNING** (a SHOULD, wording, small polish).
If the review cannot run, return `FAIL` with a BLOCKER explaining why. Never edit files.
