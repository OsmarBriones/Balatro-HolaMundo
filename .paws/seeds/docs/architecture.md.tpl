# {{name}} — Architecture

Default architecture rules for a PAWS `desktop-app` project. Edit this file freely; reviewers check the code against it.

## Layers

- Pure domain logic has no I/O, no UI and no operating system calls; time and randomness are injected (clock, scheduler).
- Operating system access (shutdown, windows, tray, autostart, files, notifications) sits behind an interface with an in-memory fake used by tests. A real shutdown or a real screen takeover must never run in tests.
- The UI renders state and sends commands; it holds no business rules.

## Process model

- A background process owns the state and the timers; windows are views that can be closed and reopened without losing state.
- State that must survive a restart or a crash (schedules, remaining time, counters) is persisted atomically and reloaded on start; a corrupt file falls back to safe defaults and is reported.
- The app runs a single instance; a second launch focuses the first.
- Anything that acts on the user's computer in a way that is hard to undo has a dry-run mode used by tests and by the local environment.

## Operations

- The app exposes a command (for example `--version` or `--smoke`) that starts the core without side effects and prints the version, used to verify each environment.
- Configuration lives in the user's data folder; secrets are never in the repository.
- Errors shown to the user carry a clear message and a code, never a stack trace.
- Releases are built by CI on a version tag and published as GitHub Releases (pre-release for staging).
