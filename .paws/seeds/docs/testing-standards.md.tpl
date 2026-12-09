# {{name}} — Testing standards

Default testing standards for a PAWS `desktop-app` project. Edit this file freely; the tests reviewer checks against it.

## Levels

| Level | Command | When | Budget |
|---|---|---|---|
| `quick` | `{{quickTest}}` | Before each commit | A few seconds; essentials only |
| `full` | `{{fullTest}}` | Before closing a phase and before publishing | Unit, integration with fakes and end-to-end through the UI |
| `manual` (optional) | project-defined | On the real machine | Checks that need a person; each becomes a `human` pending item with a `Verify` description |

## Rules

- Every behavior change comes with a test written in the same task; a bug fix comes with a test that fails without the fix.
- Tests are deterministic: a fake clock and scheduler, a fake operating system adapter. A test never shuts the machine down, locks the screen or touches the real autostart settings.
- A test never depends on another test's state or order.
- A task that adds no tests records `[tests: n/a — reason]`; the reviewer may object to the reason.
- Never weaken, skip or delete a test to make a suite pass.
- Behavior that only the real operating system can show (a real shutdown, a full-screen takeover on several monitors) is verified by a `manual` check on the real machine.
