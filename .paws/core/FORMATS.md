# PAWS — File formats (draft, F2)

Status: specified in F2, to be stress-tested in F3. Every file below is meant to be read by people and parsed by
scripts (`next`, `status`, `publish`) with simple line rules, no Markdown library needed.

## 1. Conventions

- **Human-facing files** (`PLAN.md`, `PENDING.md`, `DEVIATIONS.md`) are plain Markdown with strict line patterns.
  No front matter. A person can edit them by hand; scripts only rely on the patterns below.
- **Machine state** (`.paws/*.json`) is JSON with a top-level `"schema": 1`. Scripts write it; people rarely edit it.
- **Stable IDs**, never reused and never renumbered, even when an item is dropped:
  `F<n>` phase, `F<n>.<m>` task, `P-<nnn>` pending item, `D-<nnn>` deviation, `R-<nnnn>` release record.
  The one exception is `B-<nnn>` (section 19): it only labels a current block, so refer to a block by its pending item.
- **Order** of phases and tasks is file order, not ID order (a phase inserted later gets the next free number).
- Dates are `YYYY-MM-DD`; timestamps in JSON are ISO 8601 UTC.
- Unknown lines are ignored by scripts, so notes can be added freely under any item. `BLOCKS.md` is stricter (section 19).

## 2. Project layout

```
<project>/
  AGENTS.md            project-owned; points at .paws/core/RULES.md
  CLAUDE.md            imports AGENTS.md
  GEMINI.md            imports AGENTS.md
  PLAN.md              phases and tasks
  PENDING.md           pending items
  BLOCKS.md            the current blocks (section 19)
  DEVIATIONS.md        conscious departures from the core
  .paws/
    core/              managed by PAWS (RULES.md, FORMATS.md)
    practices/         default practices, managed by PAWS (section 15)
    bin/ lib/ package.json   the `paws` script, vendored so the project is self-contained
    lock.json
    environments.json
    deployments.json
    setup.json
  (the integration lock lives in the git common directory, not in the working tree; see section 9)
  docs/practices/      project-owned practices in the same format (section 15)
  .agents/skills/      canonical skills (core copies + project-owned)
  .claude/skills/      generated copy for Claude Code
```

## 3. `PLAN.md`

### Phase header

```
## F3 — Title of the phase `active`
```

Pattern: `^## (F\d+) — (.+) `(planned|active|done)`$`

### Phase metadata

`Key: value` lines between the header and the first task (blank lines are ignored). All keys are optional except `Exit` and, on a phase that is not `done`, `After`.

| Key | Meaning |
|---|---|
| `Kind` | `definition`, `design`, `planning`, `foundations`, `build` (default) or `analysis`; tells `next` and `check` what the phase must produce (docs/DEFINITION.md) |
| `Goal` | One sentence: what the phase delivers |
| `Exit` | The criterion that makes the phase complete |
| `Release` | Optional: `production` marks the phase that releases to production; it is the only phase an expert-review item (`Domain:`) may block |
| `Risks` | Optional: the main risks of the phase and their mitigations, in one line (security risks cite `SEC-nn`) |
| `After` | The phases this one depends on: comma-separated phase IDs that must be `done` first, or `none`. Required on every phase that is not `done`; when in doubt, it depends on the earlier one |
| `Branch` | Branch or worktree of an `active` phase |
| `Owner` | Agent or person working the phase |
| `Closed` | `YYYY-MM-DD @ <commit>` where the commit is the **verified commit** (the one the gate ran on, not the commit that records the closing); written when the phase becomes `done`. `historical` is allowed for phases imported when adopting an existing project |
| `Gate` | Result at close, for example `tests pass, review pass` |

### Tasks

```
- [ ] F3.1 Text of the task
- [~] F3.2 Task in progress
- [x] F3.3 Task done
- [-] F3.4 Task dropped from scope. Reason: why
```

Pattern: `^- \[( |~|x|-)\] (F\d+\.\d+) (.+)$`. Optional tags at the end of the text:
`[spec: 028-name]` links a task to a Spec Kit spec; `[after: F3.1]` orders tasks inside the phase (`[after: none]` says the task needs no other task: only then can it run in the same wave as others; a task with no `[after: ...]` follows the task written before it; `paws waves --phase F3` shows the waves, decision 033; `paws check` warns about a `planned` phase of `Kind: build` (the default) with more than three open tasks and no declared dependency);
`[analysis]` marks a task whose output is a decision record, not code; `[module: M-001]` links a task to a module of the product form;
`[tests: n/a — reason]` records that the agent judged new automated tests do not apply (pure refactor with the
existing tests passing, documentation or configuration only, assets validated by a pipeline check). `review-tests`
may object to the reason.
`[screen]` marks a task that builds or changes a user-visible screen; `[board: <name>]` links its board (the name must appear in `docs/design/README.md`);
`[board: none -> P-nnn]` records that a pending item holds the missing board. `paws check` warns on a done `[screen]` task without a board tag and errors on a
board that is not listed or a pending item that does not exist.
A dropped task stays in the file with its reason; tasks are never deleted. A task that could not be finished says where it went: `Reason: moved to P-040`.

`paws plan activate|close|add-task|task` writes these changes (decision 021): the same lines in the same order, every required field or a refusal, and the file left as it was when the change would add errors to `paws check`. Goals, exit criteria and notes stay as the agent writes them.

### Rules scripts enforce

- At most one header per phase ID; task IDs belong to the phase they sit under.
- A phase is `done` only if it has no `[ ]` or `[~]` tasks and has `Closed` and `Gate`.
- Every phase that is not `done` has `After`, written once and exactly as `After: <phases>`, and the dependencies form no cycle.
- An `active` phase has every `After` phase `done` and is not blocked, directly or through them (section 19).
- `Needs` (before 0.16.0) is refused on a phase that is not `done`; blocks replace it. On a `done` phase it is history.
- An `active` phase has `Branch` and `Owner`.
- **Cross references in free text.** `paws check` reads `PLAN.md`, `PENDING.md`, `DEVIATIONS.md`, `specs/` and `docs/` (not `docs/research/`, not `.paws/`, not fenced code blocks, not a line with
  `<!-- paws:ignore-refs -->`) and errors on a cited `P-NNN`, `F<n>.<m>`, `D-NNN` or `docs/decisions/NNN-name.md` that does not exist. It warns when a dropped pending item,
  or one whose task is done, is cited on a line that describes it as open, and when a pending `Origin` names a phase or task that does not exist. `P-256`, `P-384` and `P-521` are never read as pending ids.

### Example

```
## F3 — Lobby and rooms `active`
Goal: players can create and join a room.
Exit: two browsers can join the same room and see each other; tests and reviews pass.
After: F2
Branch: phase/f3-lobby
Owner: claude

- [x] F3.1 Room model and in-memory store
- [~] F3.2 Join flow [spec: 004-room-join]
- [ ] F3.3 Reconnection after a dropped socket [after: F3.2]
```

## 4. `PENDING.md`

```
### P-014 — Create the Cloudflare account
Type: human
Status: open
Origin: F3.2
Priority: soon
Added: 2026-10-27
Unblock: Account exists and an API token is stored in the CI secrets.
Verify: `wrangler whoami` returns the account.
```

Header pattern: `^### (P-\d+) — (.+)$`. Fields are `Key: value` lines directly below it. Text after the fields is free notes.
In a `human` item the notes are numbered steps that someone who is not technical can follow: where to go, what to do and what to report back, never a secret value.

| Field | Values and meaning |
|---|---|
| `Type` | `human`, `blocked`, `idea`, `debt` |
| `Status` | `open`, `promoted`, `dropped` |
| `Origin` | Phase or task that created it (`F3.2`), the module of the product form it comes from (`M-006`), or `none` |
| `Priority` | `now`, `soon`, `later` |
| `Added` | Date |
| `Unblock` | `human`/`blocked`: condition that resolves it |
| `Verify` | `human`: how the agent checks it is done. A command in backticks is run by the agent; any other text is a statement the agent asks the user to confirm |
| `Tried` | `blocked`: what was attempted and the last error |
| `Promoted-to` | When `Status: promoted`: the task ID that now holds the work |
| `Reason` | When `Status: dropped`: why |
| `Analysis` | `idea` items: `required` (default for ideas that arrive after delivery), `done` (a decision record exists) or `skipped` (no record was needed: no real alternatives, ordered directly, or a module outside the MVP) |
| `Reviewed` | Date on which the person deferred the item in the pending loop; the loop skips it until asked |
| `Decision` | When `Analysis: done`: path of the decision record (`docs/decisions/NNN-title.md`), which must exist |

`paws pending add|resolve|drop|promote|defer` writes items (resolving or dropping also removes the item's block) and `paws pending merge` solves a merge conflict item by item (decision 018).

Items are never deleted; they change `Status`. `next` lists `human` items whose `Verify` can be checked, and
items with `Status: open` whose `Added` date is more than three closed phases old.

## 5. `DEVIATIONS.md`

```
### D-001 — Passwords shown by default
Kind: practice
Target: ACC-03
Reason: The product is a kiosk used by one person.
Date: 2026-10-27
Approved-by: Osmar
```

`Kind` is `practice` (a departure from a default practice, section 15). `pinned-file`, `rejected-skill` and `rule-skipped` were recorded by versions before 0.21.0: they are still read, `paws check` warns about them, no new one is added and `paws-update` resolves them. Every `pinned` file and `rejected` skill in
`.paws/lock.json` must have a row here, and every row must point to something that exists.

## 6. `.paws/lock.json`

```json
{
  "schema": 1,
  "paws": { "version": "0.1.0", "source": "github.com/<owner>/paws", "commit": "<sha>" },
  "profile": "web-app",
  "files": {
    ".paws/core/RULES.md": { "sha256": "<hash>", "status": "managed" },
    ".agents/skills/next/SKILL.md": { "sha256": "<hash>", "status": "pinned", "deviation": "D-003" }
  },
  "skills": {
    "next": { "state": "adopted" },
    "play": { "state": "rejected", "deviation": "D-001" },
    "concept-namer": { "state": "project-owned" }
  },
  "updated": "2026-10-27"
}
```

`profile` is the single profile of the project; the profiles it extends are resolved from the PAWS version recorded
in `paws`. `files.*.status` is `managed` or `pinned` (pinned files are skipped by `sync`). `skills.*.state` is
`adopted`, `rejected` or `project-owned` (`pinned` and `rejected` only remain from versions before 0.21.0). `sync` rewrites `files` hashes after applying an update.

## 7. `.paws/environments.json`

```json
{
  "schema": 1,
  "environments": {
    "local": { "run": "npm run dev", "verify": { "type": "http", "url": "http://localhost:3000/health" } },
    "staging": {
      "url": "https://staging.example.dev",
      "deploy": { "method": "ci-tag", "tagPattern": "v*-rc.*" },
      "verify": { "type": "http", "url": "https://staging.example.dev/health", "expectVersion": true },
      "approval": "user-request",
      "rollback": { "method": "redeploy-previous" },
      "secrets": { "location": "github-actions", "names": ["CLOUDFLARE_API_TOKEN"] }
    },
    "production": {
      "url": "https://example.dev",
      "deploy": { "method": "ci-tag", "tagPattern": "v*" },
      "verify": { "type": "http", "url": "https://example.dev/health", "expectVersion": true },
      "approval": "explicit-confirmation",
      "rollback": { "method": "redeploy-previous" },
      "secrets": { "location": "github-actions", "names": ["CLOUDFLARE_API_TOKEN"] }
    }
  }
}
```

- `local.run`: a command string, or an array of `{ "name": "...", "command": "...", "port": 3000, "lan": true }` when several processes are needed. `paws play` starts them all, waits for each `port`, and prints the addresses; on the entry marked `lan: true` it also prints the address of this machine on the local network, so a phone or another computer can open it. A command may contain `{lan}`, replaced by that address (or `localhost` when there is none), for the settings a server needs to accept requests from it (public URL, allowed origins) and a dev server must listen on all interfaces (for example `--host 0.0.0.0`).
- `deploy.method`: `ci-tag` (a pushed tag triggers CI; `tagPattern` uses the GitHub Actions filter syntax: `*`, `+`, `?`, `[...]`), `command` (with `command`), or `manual` (becomes a `human` pending item).
- `verify.type`: `http` (with `url`, optional `expectVersion`) or `command`.
- `approval`: `user-request` (staging) or `explicit-confirmation` (production).
- `rollback.method`: `redeploy-previous`, `revert-commit` or `command`.
- `secrets` stores where secrets live and their names, never their values.
- Validation: all three environments exist; each non-local one has `rollback`; `production.approval` must be
  `explicit-confirmation`.

## 8. `.paws/deployments.json`

```json
{
  "schema": 1,
  "current": { "staging": "v1.4.0-rc.2", "production": "v1.3.0" },
  "history": [
    {
      "id": "R-0007",
      "env": "staging",
      "version": "v1.4.0-rc.2",
      "commit": "<sha>",
      "phases": ["F3", "F4"],
      "at": "2026-10-27T15:04:00Z",
      "by": "claude",
      "trigger": "user",
      "gates": { "tests": "pass", "review": "pass", "smoke": "pass" },
      "skipped": null,
      "result": "success",
      "rollbackOf": null
    }
  ]
}
```

- `history` is append-only and no record is ever edited. `current` is derived from it and checked against the real
  environment when `verify` allows.
- A rollback appends a new record: `version` is the version restored, `rollbackOf` is the `id` of the record being
  undone, and `result` is `rolled-back`. A version is **bad** if any record points to it through `rollbackOf`;
  `publish` refuses to promote a bad version (even with `--skip-gates`).
- `gates.*` is `pass`, `fail`, `skipped` or `unknown` (an external record); `result` is `success`, `failed` or `rolled-back`; `trigger` is `user` or `external`.
- `skipped` is `null` or `{ "reason": "...", "force": false, "pending": "P-021" }`; `force` is true for production skips.
- `phases` lists the closed phases contained in the release, so `release-status` can tell which done phases are unreleased.
- `source` is `paws` (the default when absent) or `external`: a release made outside `paws-publish`, for example a tag pushed by hand,
  recorded by `paws deploy import --env <env> --version <v> [--commit <sha>] [--at <date>]` (decision 034). An external record has
  `trigger: external`, the real commit of the tag and the gates `unknown`. The bad-version rule applies to it; importing a production
  release whose commit never went to staging only warns, and an older release (by `at`) is recorded without changing `current`.
  When the tag exists, it decides the commit; a `--commit` that differs is refused. `paws deploy unrecorded` lists the version tags
  of `ci-tag` environments that no successful record has at that commit (pre-release tags to staging, the others to production,
  each matching `tagPattern`), not below the highest version the environment recorded, or only the highest when it has none.
  Versions are compared, never dates: a tag pushed today may name an old commit. It assumes staging takes the pre-release
  tags and production the others; a project that deploys every tag to staging is not covered.

## 9. Parallel work (decision 025, tried in decision 032)

There are no claims. Agents working at once declare nothing; git shows what they did:

- Each phase works on its own branch and, when another phase is active in the folder, in its own worktree (`paws worktree needed`, `paws worktree add --branch phase/F3-name`, created next to the project folder, never inside it).
- `paws overlap [--files a,b]` lists, for every other phase branch (local or on the remote) and every other worktree on this computer, the files it changed (committed or not) that this branch also changes. It informs and never refuses. It runs before starting a task and before integrating.
- `paws waves --phase <id>` groups the open tasks of a phase into waves (decision 033); `agents.maxParallel` caps a wave and `agents.parallel: false` makes every wave one task.
- The integration lock lives outside the working tree, in the git common directory (`$(git rev-parse --git-common-dir)/paws/integration.lock`), written only by `paws integration-lock`.
- An existing `claims.json` in that folder, or a claim file of an adopted project (`.agents/CLAIMS.md`), is not read by PAWS: it is removed or kept only with the person's yes.

## 10. `AGENTS.md` template

```
# <Project> — Agent Instructions

Read `.paws/core/RULES.md` first. It holds the rules shared by every PAWS project.

## Project
<what the project is, in a few lines>

## Commands
- Test (quick): <command>
- Test (full): <command>
- Run: <command>

## Project rules
<rules specific to this project; deviations from the core are listed in DEVIATIONS.md>
```

`CLAUDE.md` and `GEMINI.md` contain only `@AGENTS.md` (plus tool-specific notes if any).

## 11. Stress cases and resolutions (F3)

| Case | Resolution |
|---|---|
| A pending item is promoted into a phase that already has tasks | A new task ID is appended to the phase; the pending item gets `Status: promoted` and `Promoted-to: F3.7`. The task text may cite the pending ID. |
| One pending item blocks two phases | Its single entry in `BLOCKS.md` lists both. It is resolved once and the entry is removed; `next` shows it a single time under "Waiting on you". |
| A bug is found in a `done` phase | It becomes a task of an active phase. If no phase is active, a new phase is created for it. The `done` phase is never reopened. |
| Two phases close at the same time | Integration lock and queue (DESIGN.md section 6). |
| Production rollback while another phase is mid-merge | Rollback is a deploy-level action and does not touch the integration queue. The rolled-back version is bad forever; the fix goes forward (DESIGN.md section 5). |
| Two agents edit the same file | Each works in its own worktree; `paws overlap` warns before starting and before integrating; a conflict that remains is solved at integration, repeating the tests. |

## 12. Product definition (`docs/product/product.md`)

Written by `paws-define` during the Definition phase (docs/DEFINITION.md). Plain Markdown with strict line patterns.

```
# <Name> — Product definition

## 1. Vision and problem
Status: confirmed
Free text.

## 5. Modules
Status: draft

### M-001 — Clients and sites
Summary: Registry of clients, their premises and contacts.
Priority: mvp
Status: confirmed
Detail: detailed
Spec: 001-clients-and-sites

## 9. Monetization, pricing and payments
Status: deferred
Deferred: Pricing depends on the first customer interviews.
Pending: P-020
```

- Section header: `^## (\d+)\. (.+)$`. The 16 sections of docs/DEFINITION.md are always present, numbered 1 to 16. Section 17 (Personal data and legal) is required once the definition is closed when the `legal.md` practices are active, and is validated like the others.
- Section `Status`: `empty`, `draft`, `confirmed`, `deferred`. `deferred` requires `Deferred:` (the reason) and `Pending:` (an existing pending item).
- Module header: `^### (M-\d+) — (.+)$`, only inside section 5. Fields: `Summary`, `Priority` (`mvp`, `next`, `later`), `Status`
  (`draft`, `confirmed`), `Detail` (`outline`, `detailed`), and `Spec` (set by planning once a spec exists).
- When the Definition phase is `done`: every section is `confirmed` or `deferred`; every `mvp` module is `detailed` and `confirmed`; no section is `empty`;
  every module that is not `mvp` is the `Origin` of at least one pending item.
- `docs/product/brief.md` keeps the user's free text, append-only: `## Round <n> — <date>` followed by the verbatim text.
- `docs/research/<topic>.md`: `Date:`, `Confidence: high|medium|low`, `Sources:` (list), and the findings. Regulatory claims are marked `To confirm: yes`.

## 13. Decision records (`docs/decisions/NNN-title.md`)

```
# 003 — Use Cloudflare D1 for persistence
Status: accepted
Date: 2026-10-27
Kind: technical
Decided-by: agent
Verdict: n/a

## Context
## Options considered
## Decision
## Consequences
```

`Status`: `proposed`, `accepted`, `superseded`. `Kind`: `technical` (from the design phase) or `analysis` (from an analysis task, with
`Verdict`: `do`, `do differently`, `defer`, `drop`). Numbers are stable and never reused.
`Decided-by` (optional in older records, checked by `paws check`): `agent` or `person`, who took the decision, so a technical person can review the ones the agent took (`RULES.md`, Who decides).

## 14. `setup.json` additions

`mode`: `step` or `continuous` (docs/DEFINITION.md section 6), asked by the Planning phase and changeable at any time.
`definition.round`: number of the last Definition round.
`developer` is no longer used here: it is a user setting (section 18). `paws check` says a leftover key can be removed (`paws-update` removes it with its `answers` entry), and it is never copied into anyone's user settings.

`integration` (optional): `{ "mode": "auto" | "ask" | "pull-request", "ciRequired": false }`. Without it the mode is `auto`. Changed with `paws setup --change integration` and `--change ciRequired`; the flow is `paws-close-phase`, Integration modes.

`extensions` (optional): what the project adds to the gate. Edited by hand by the agent, validated by `paws check` (unknown keys are errors, so a typo never drops a reviewer silently) and listed by `paws extensions [--base <ref>]`.

```json
"extensions": {
  "reviewers": [{ "name": "accessibility", "file": "docs/review/accessibility.md", "paths": ["src/ui", "**/*.css"] }],
  "checks": [{ "name": "budget", "run": "npm run budget" }]
}
```

`name`: lowercase letters, digits and hyphens, unique, not a core reviewer (`docs`, `code`, `tests`, `security`, `ux`, `design`). A reviewer has `file`, its instructions (a checklist or a skill file of the project); a check has `run`, a command that fails on a problem.
`paths` (optional): files, folders or `*`, `**`, `?` patterns relative to the root, ignoring case; a pattern with wildcards and no `/` matches the file name at any depth (a plain name matches only from the root); the entry runs when a changed file matches, and always without `paths` or when the changes cannot be known.

## 15. Practices (`core/practices/<topic>.md`, `docs/practices/<topic>.md`)

Default product practices: what to build when the project says nothing (accounts, UX, security, legal). They are not the method; the method is
`RULES.md` and the skills. Decision record: `docs/decisions/001-*.md`.

```
# Accounts
Prefix: ACC

### ACC-03 — Passwords are never shown in clear text by default
Level: MUST
Why: A shoulder-surfed or screen-shared password is a leaked password.
Verify: The password field has a toggle and starts masked.
```

- **File:** one topic per file; a `Prefix:` line (2 to 5 capital letters) before the first practice and, optionally, `Area: security` (a project's own security requirements: each gets a row in `docs/security/requirements.md`, section 16). Other text is ignored.
- **Practice:** a header `### <PREFIX>-<nn> — <requirement>` with the id, then the fields `Level` (`MUST` or `SHOULD`), `Why` (one line, required)
  and `Verify` (how to check it, when it can be checked); an optional `Applies` line says when the requirement can be skipped (for example "Products with user accounts"). The requirement says what, never how in a specific framework. Ids are stable, never reused or renumbered, and unique across all active files.
- **Where:** managed files live in `core/practices/` and travel to `.paws/practices/` (tracked in `lock.json` like the rest of the core, never edited by the project).
  The profile lists the ones that apply in `practices` (file names, e.g. `["accounts.md"]`; entries of the profiles it extends come first).
  Every file in `docs/practices/` of the project is active too and follows the same format. A practice may also carry `Effort` (`always`, `cheap` or `case`) and `ASVS` (the chapter), used by `security.md`.
- **Rule of application:** a practice applies unless the product form, the specification or a decision record says otherwise, or the user says so in chat (practices never override an explicit instruction).
  Each departure is a row in `DEVIATIONS.md` with `Kind: practice` and `Target:` the practice id.
- **Checks:** `paws check` validates the format, the unique ids, that every listed file exists, that managed copies are not edited and that a `practice` deviation points to an active id.
  `paws practices` lists the active practices.
- **Citing:** skills and reviewers cite practices by id (`SEC-12`). The changelog lists added, changed and removed ids so a project sees what a sync brings.

## 16. Security requirements table (`docs/security/requirements.md`)

Created by `paws-design` from `.paws/core/templates/security-requirements.md` when `security.md` is an active practice. One row per applicable requirement:

```
### SEC-03 — Access control on the server
Status: met
Evidence: tests/access.test.ts, middleware/auth.ts
```

`Status` is `met` (needs `Evidence`: a test, file or setting), `not-applicable` (needs `Reason`) or `planned` (needs `Planned-in`: an existing task or pending id).
`paws check` validates the rows, that each id exists in `security.md` or in a practice file of the project marked `Area: security`, and that every requirement marked `Effort: always` and every security requirement of the project has a row; the table must exist once a design phase is done.
Specs carry the light STRIDE section of `.paws/core/templates/threat-model.md`; phases may carry `Risks:`; at phase close the OWASP Top 10 is walked and the result noted in `Gate`.

## 17. Friction and method proposals (decision 030)

`docs/friction/<phase>.md`, one file per phase so parallel agents never write the same file; written by `paws friction add`:

```
# Friction of F3

### FR-F3-001 — The tests had to be run twice
Flow: paws-work
Step: 8 run the full suite
Evidence: the first run failed on a file the second run created
Recorded: 2026-12-06
```

`docs/method-proposals.md`, what the project learned about PAWS itself, written by `paws proposal add`:

```
### MP-001 — The close step does not say what to do with a failing CI run
Status: open
PAWS-version: 0.27.0
Flow: paws-close-phase
Happened: ...
Evidence: ...
Suggested-change: ...
Seen: 2
Recorded: 2026-12-06
```

- `Status`: `open`, `sent` (needs `Issue`) or `dropped`. Every field is one line and carries no code, data, paths or product details.
- `paws proposal send` works only when the user settings have `developer: true`; it shows the text, refuses a text with the project's name, slug, repository address or a path on this computer, looks for an existing issue first (`--link` adds a sighting, `--new` opens another) and needs `--yes` after the person agreed.
- `paws proposal import --repo` (in the PAWS repository) turns the open issues labelled `method-proposal` into pending items (`Origin: issue:<repo>#<n>`).
- `paws check` validates both. Older projects may still hold `docs/paws-feedback.md` (`FB-nnn` entries): it is validated as before and no longer written.

## 18. User settings (`~/.paws/user.json`)

The settings of the person running a flow, on their computer. The file is never inside a repository and is not part of any project.

```json
{ "schema": 1, "technical": false, "developer": false }
```

| Key | Values | Default | Meaning |
|---|---|---|---|
| `technical` | `true`, `false` | `false` | The person takes technical decisions when a flow asks for them |
| `developer` | `true`, `false` | `false` | The person also changes PAWS: `paws-close-phase` offers to send a method proposal to the PAWS repository (section 17) |

- The file is general-purpose: later versions may add keys. A missing key takes its default; unknown keys are preserved.
- Read it with `paws user show`. `paws user init` creates it without any answer when it is missing; `paws user set --key <key> --value <value>` changes a setting and also creates it.
- A file that is not valid JSON, has another `schema` or holds a wrong value is reported and never overwritten.
- `PAWS_USER_FILE` overrides the location (tests and sandboxes).
- `paws check` does not read this file, so its result is the same on every computer and in CI.

## 18.1 Installed PAWS (`~/.paws/`)

- `~/.paws/source` is the installed PAWS repository (a clone); `PAWS_USER_DIR` moves `~/.paws`. `paws install` creates and refreshes it; `paws where` prints it.
- A released version is a git tag `v<major>.<minor>.<patch>`; the latest is the highest. Without tags, the tip of the default branch.
- `~/.paws/state.json` keeps `announced`, the last version `paws notice` said. Never in a repository.
- The starting skills in the user-level skills folder (`PAWS_SKILLS_DIR` overrides it) carry the marker `paws-starter`; only files with it are rewritten.

## 19. `BLOCKS.md`

The current blocks: why phases cannot start. A project without the file has none. Written by `paws-pending`; the flow is `RULES.md`, Blocks and unfinished work.

```
### B-001 — Payments cannot be completed
Pending: P-040
Blocks: F3
Since: 2026-11-30
```

| Field | Meaning |
|---|---|
| `Pending` | The open `human` or `blocked` item that has to be resolved. One entry per item |
| `Blocks` | The phases that are not `done` and need the missing work themselves. Phases that depend on them through `After` inherit the block and are not listed |
| `Since` | Date the block was raised |

- An entry is removed when the block is resolved, and a phase leaves it when it closes; an entry left without phases is deleted. The history stays in `PENDING.md` and in git.
- The file is read strictly, so a block is never ignored by accident: each field is written once, on one line, directly under the header; notes follow a blank line and do not start with a field name.
  A malformed header, a field outside an entry, a repeated or wrapped field and a `Blocks` that lists no phase or ends with a comma are errors.
- `paws check` refuses an entry whose item is not open, a phase that is unknown or `done`, and an `active` phase that is blocked directly or through its dependencies.
- `paws blocks` lists the blocked phases, saying whether each is blocked directly or through another, the phases closed and waiting for integration and the phases that can start.
