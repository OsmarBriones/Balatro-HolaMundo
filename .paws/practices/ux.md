# User experience
Prefix: UX

Applies to every product with a user interface. `Applies:` says when a requirement can be skipped.

### UX-01 — When several options are shown, the most used one comes first and is the default
Level: SHOULD
Why: The common path costs the fewest steps (for example "Sign in" before "Create account").
Verify: The design board lists the options in order of expected use, with the default marked.

### UX-02 — Switching a tab or a mode never changes the size or position of the controls
Level: MUST
Why: Controls that jump make people miss the click and lose their place.
Verify: Screenshots of every tab or mode show the same control box.

### UX-03 — Every control is reachable and operable by keyboard, with a visible focus
Level: MUST
Why: Keyboard and assistive-technology users cannot use what they cannot reach.
Verify: An automated test tabs through each screen; the focus ring is visible in a screenshot.

### UX-04 — Text and essential icons meet WCAG 2.2 AA contrast
Level: MUST
Why: Low contrast makes the interface unreadable in daylight and for low vision.
Verify: An automated contrast check on the design tokens and on the rendered screens.

### UX-05 — Touch targets are at least 44 by 44 px
Level: MUST
Why: Smaller targets cause missed taps and accidental actions.
Verify: A test measures the interactive elements at phone width.
Applies: Interfaces used on touch screens.

### UX-06 — The default interface language follows the visitor's languages, with a visible way to change it
Level: SHOULD
Why: People start in their own language and can still correct a wrong guess.
Verify: A test sends different Accept-Language values and checks the language and the switcher.
Applies: Products with more than one user-facing language.

### UX-07 — A note is added to an interface only if it prevents an error, explains a consequence that is not obvious, or states a rule the person cannot guess
Level: MUST
Why: Decorative text saturates screens and hides what matters.
Verify: Each hint has its reason recorded next to its message key or in the project's UI standards; the screen reads well with all hints removed.

### UX-08 — Labels, placeholders and error messages come before any permanent hint, and there is no motivational, decorative or "tip" text
Level: MUST
Why: A permanent hint is the last resort, not the first.
Verify: A review of the interface texts finds none without a stated reason.

### UX-09 — Every interactive control has visible hover, pressed, keyboard focus and disabled states
Level: MUST
Why: Visible feedback tells the person the control noticed them.
Verify: A component test checks that every button variant defines the four states; screenshots of hover, pressed and focus in the design review.

### UX-10 — An action that takes time shows a loading state on its control, which blocks repeated clicks and says it is working
Level: MUST
Why: Without it people click twice and wonder whether anything happened.
Verify: A test triggers a slow action and checks the control is disabled and labelled as working.

### UX-11 — Transitions last about 100 to 200 ms, use ease-out and prefer transforms and opacity over layout properties
Level: SHOULD
Why: Short transitions feel responsive and stay cheap on low-end phones.
Verify: The motion tokens of the design system are the only durations used.

### UX-12 — Motion respects prefers-reduced-motion: transitions are removed or reduced to a color change
Level: MUST
Why: Motion can cause discomfort and some people ask their system to remove it.
Verify: A test or screenshot with reduced motion emulated shows no movement.

### UX-13 — Hover never carries information that touch devices cannot get, and the pressed and focus states work on touch and keyboard
Level: MUST
Why: Touch devices have no hover.
Verify: Every piece of information shown on hover is also reachable by tap or focus.
