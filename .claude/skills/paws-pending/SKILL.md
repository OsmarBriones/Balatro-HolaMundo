---
name: paws-pending
description: >-
  Manages PENDING.md, the only place for things to do or consider later: add, list, resolve, promote into a phase, drop, and raise or
  remove blocks. The only skill that writes PENDING.md and BLOCKS.md. Use for "anótalo en pendientes", "déjalo para después", "qué pendientes hay", "ya hice lo de la cuenta",
  "add to pending", "list pending", "resolve P-003". Not for planning work to do now (paws-plan).
---

# paws-pending

Format: `.paws/core/FORMATS.md` section 4. Items are never deleted; they change `Status`. Fields go directly under the title, before any free text.

- **Add:** next free `P-<nnn>`; required fields `Type` (`human`, `blocked`, `idea`, `debt`), `Status: open`, `Origin`, `Priority` (`now`, `soon`, `later`), `Added`.
  `human` items also need `Unblock`, `Verify` and, below the fields, numbered steps someone who is not technical can follow (`FORMATS.md` section 4); `blocked` items need `Tried`; an `idea` that arrives after the first delivery gets `Analysis: required`; an `idea` for a module of the product form that is outside the MVP has `Origin:` the module id and `Analysis: skipped`.
- **Raise a block:** after reviewing every other phase that is not `done`, add to `BLOCKS.md` (`FORMATS.md` section 19) the ones that need the missing work (an expert review never lists an `active` release phase): `Pending`, `Blocks`, `Since`. One entry per item; add phases to the existing one (`RULES.md`, Blocks and unfinished work).
- **Resolve a `human` item:** run its `Verify` if it is a command in backticks; otherwise ask the user to confirm. With no work left, set `Status: dropped` with `Reason: resolved ...`.
- **Retry a `blocked` item:** when a technical person, a new way to solve it or the user asks for it. The new work takes up the saved commit named in `Tried` (`RULES.md`, Resolving); items made before 0.16.0 name a stash instead: apply it.
- **Remove a block** once the obstacle is gone: with work left, first promote the item into a new phase that the blocked phases get in their `After`; with none, set `Status: dropped` with `Reason: resolved ...`. Then delete its entry from `BLOCKS.md`.
- **A phase closes:** remove it from every entry; delete an entry left without phases (its item stays open).
- **Analysis:** `paws-process-pending` records each verdict as it is taken: `promoted` into the batch phase, `dropped` with `Reason`, or left open with `Reviewed: <date>` (and a lower `Priority` if the person agrees). For ideas: a decision record means `Analysis: done` and `Decision: docs/decisions/NNN-title.md` (the file must exist); otherwise `Analysis: skipped` with the reason in its notes.
- **Promote:** ask `paws-plan` to create the task, then `node .paws/bin/paws.mjs pending promote --id <P-n> --task <task id>` (it also removes the item's block, so raise the `After` of the blocked phases first). From the base branch use `--here` when the task exists only on a phase branch, and commit it with that work.
- **Defer:** `node .paws/bin/paws.mjs pending defer --id <P-n>` writes `Reviewed: <today>`; the item stays open.
- **Drop:** `pending drop --id <P-n> --reason "..."`.
- **List:** with a remote or records branches, also read `PENDING.md` of the base and records branches (`git fetch`, `git show <ref>:PENDING.md`); group by priority; show `human` items first and flag open items that have not moved for three closed phases.

**Writing and committing** (`RULES.md`, Git, records):
- **Add, resolve or drop from outside a running phase:** `node .paws/bin/paws.mjs pending add --title "..." --type idea --priority later --origin none --note "..."` (a long or multi-line note: `--note-file`; also `--analysis`, `--unblock`, `--verify`, `--tried`, `--domain`), or `pending resolve|drop --id P-003 --reason "..."`. It checks, commits and pushes (without the authorization line of `RULES.md`, Who decides, ask first); do not edit the file by hand. Resolving or dropping an item also removes its block; a block whose work is still missing is planned first (below).
- **Inside the running phase:** the same command with `--here`, then commit it with the phase.
- **Any other change** (promote, blocks, analysis): edit and run `node .paws/bin/paws.mjs check`; in a phase it goes with the phase's commits, otherwise as `RULES.md` says for records.

Other skills never edit `PENDING.md` or `BLOCKS.md`; they call this one.
