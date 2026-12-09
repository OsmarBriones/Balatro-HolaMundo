# {{name}} — Coding standards

Default coding standards for a PAWS `desktop-app` project. Edit this file freely; the code reviewer checks the diff against it.

- Strict typing; no `any` (use `unknown` and narrow it).
- Names: files `kebab-case` or the framework's convention, one convention per kind of file, applied everywhere.
- Functions are small and do one thing; domain functions are deterministic.
- No dead code, no commented-out blocks, no stray debug output, no `TODO` without an owner.
- User-visible text goes through the translation layer when the project has one; no hardcoded UI strings.
- Interactive elements are keyboard operable and have accessible names.
- Input and files read from disk are validated; secrets and personal data are never logged.
- Every call to the operating system handles failure explicitly and leaves the app in a known state.
- Code, comments and commit messages are in English.
