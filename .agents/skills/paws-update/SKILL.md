---
name: paws-update
description: >-
  Downloads the latest released PAWS when asked, updates the PAWS core in this project, shows the drift and handles local edits to managed files (discard
  or promote). Use when the user says "actualiza PAWS", "hay mejoras de la metodología", "estado de PAWS",
  "update PAWS", "sync the core", "paws status".
---

# paws-update

`<PAWS>` is the folder where PAWS is installed (`paws where`). The person never types it.

0. **Latest version.** Run `node <PAWS>/bin/paws.mjs install` (refreshes the copy to the latest released version; offline it says so and keeps the one that is there). If the project's `lock.json` records a repository address (not a local path) different from the installed one, show both and go on only after a yes: `install --address <address> --accept-address`.
   Explain in plain words what changed between the project's version and the new one (the changelog, without jargon), and ask before applying. If a phase is active, recommend finishing it first: an update in the middle changes the rules it is following. Then follow the instructions of the new version's `paws-update`, which is the file now in `<PAWS>`.

1. **Status:** `node .paws/bin/paws.mjs status --source <PAWS>`: locally edited or missing managed files, version distance, deviations.
   Drift is reported, never blocking.
2. **Plan:** `node .paws/bin/paws.mjs sync --source <PAWS>` shows what would change and the changelog between the project's version and the source's.
3. `[technical]` **A locally edited file is an accident** (`RULES.md`, Projects never edit PAWS; `paws check` fails on it): if the edit holds an improvement, turn it into a method proposal with `paws-promote` first, then discard it (`--discard <file>`). A core file cannot be pinned.
   Discarding needs the person's yes. With nobody technical present, do not ask: leave the file untouched, record a `debt` pending item through `paws-pending` and say so in plain words. That item goes with the update (`--here`, once the update that brings the command is applied).
   **Old departures** (`check` warns about `pinned-file`, `rejected-skill` and `rule-skipped` rows): propose how to remove each one and do it only with the person's yes, deleting its row. Pinned file: promote the change if the core needs it, set the entry of `lock.json` to `managed` without `deviation`, then discard (when `sync` says the file left the core but was edited, delete the file and its entry in `lock.json`).
   Rejected skill: set it to `adopted` in `lock.json` and let `sync` restore it (with `--discard` when a local copy is in the way). Refused authorization: `paws setup --change integration --value ask`. A departure that cannot be removed stays and is reported.
4. **Apply:** `node .paws/bin/paws.mjs sync --source <PAWS> --apply [decisions]`. Files with an undecided local edit are left untouched.
5. **Check:** `node .paws/bin/paws.mjs check`; report what changed, what was left untouched and the departures that remain.
   Claims are gone (decision 025): if `<git common directory>/paws/claims.json` exists (`git rev-parse --git-common-dir`), delete it, and mention in the commit that `paws claim`, `release-claim` and `claims` no longer exist; a claim file of the project (`.agents/CLAIMS.md`) is the project's own, so ask before touching it.
   When it says a key of `.paws/setup.json` is no longer used, remove that key and its entry in `answers`, without asking, show the diff and include it in the commit of step 6.
   When it says `docs/security/asvs.md` was renamed `docs/security/requirements.md`, move it with `git mv`, without asking, and include it in the commit of step 6; its content stays as it is.
   When it says a phase that is not `done` uses `Needs` or lacks `After`, convert the plan in this update, without asking: for each open item in `Needs` add the phase to its block through `paws-pending` (an item that is neither `human` nor `blocked` becomes one of them);
   a resolved item needs no block; remove those `Needs` lines and give every such phase `After` (the earlier phase when in doubt; an `active` phase depends only on `done` phases, or `none`). Run `check` again and show the diff.
6. **Commit** the update on the active phase branch. With none, create a maintenance phase through `paws-plan`, commit on its branch and finish it with `paws-close-phase`. Never commit on the base branch. The plan change of that maintenance phase is made on its branch too.

Never overwrite or delete without showing the diff first.
