---
name: paws-plan
description: >-
  Classifies and records any new request: a task of the active phase, a new phase, or a pending item. Writes PLAN.md; never implements
  anything. Use when the user asks for something new: "agrega X", "también quiero Y", "después se podría Z", "add this", "I also want",
  "we should later". Not for executing tasks (paws-work) and not for managing pending items (paws-pending).
---

# paws-plan

Classify each new request, say how you classified it, and let the user correct it:

| Request | Destination |
|---|---|
| A bug, or a small task inside the scope of the active phase | A new task of that phase, after the analysis below |
| An **order**: the user says do it ("do it", "implement this now", or the same in the person's language) or accepts your offer to turn it into a phase | A new phase, appended, after the analysis below |
| Anything else: a wish, an idea, a "what if" | A pending `idea` with `Analysis: required` through `paws-pending`; `paws-process-pending` handles it later |

**Analysis first, for every order** (the first two rows; asking for a fix or a task is an order). Run `paws-analyze` in its order mode before writing anything: it always runs, and when nothing is unclear it asks nothing. The order stands, so do not ask whether to start. Skip the analysis for what PAWS or a skill raises by itself (a failed gate or verification, maintenance of the method, an item that `paws-process-pending` already analyzed and promoted). A request that is not worded as an order (a wish, "could we...?") is not one: ask whether they want it done now, which makes it an order, or noted for later, which makes it a pending idea. Write the phase or task already clarified: the note of `paws-analyze` goes in the `Goal` of the new phase; for a task of an active phase the task text carries what was agreed, in one line.

Before the first delivery, new requests about the product go to `paws-define` (they change the product form), not here.

**Writing rules** (formats in `.paws/core/FORMATS.md` section 3). A task of an existing phase is added with `node .paws/bin/paws.mjs plan add-task --phase <F> --text "..." [--after <ids|none>] [--analysis]`, which takes the next free id (`--after none` says the task needs nothing else of the phase and can run in a wave, `RULES.md`, parallel work; write it only when that is true); a new phase is added with `node .paws/bin/paws.mjs plan add-phase --title "..." --exit "..." [--kind] [--goal] [--after <phase>]`.

- IDs are stable and never reused: the next free `F<n>` for a phase, the next free `F<n>.<m>` for a task.
- A phase has `Exit` and `After` (both required; `After: none` only when it clearly needs no earlier phase, and when in doubt it depends on it) and optionally `Kind`, `Goal`. A task is one verifiable change; large ones point to a spec with `[spec: ...]`
  and to a module with `[module: M-001]`.
- The batch phase (`paws-process-pending`) has a `Goal` that starts with `Pending batch`: create it `planned` with the first approved item (`Kind: build`, `Exit` that every task is done or dropped and tests pass) and add each next approved item as tasks while it stays `planned`. Never add to an `active` one. Its `After` is the union of what its tasks need (`none` when nothing), and each added task is checked against the open `human` and `blocked` items like a new phase.
- Each task says what it needs (decision 033): `[after: none]` when it needs no other task of the phase, `[after: F3.1, F3.2]` when it needs only those, and nothing when it needs the task written before it. Decide it task by task when writing a phase; when in doubt, it follows the one before. Then run `node .paws/bin/paws.mjs waves --phase <F>` and, when presenting the phase, say in plain words which tasks can go at the same time.
- Order is file order. Never delete a task: drop it with `[-]` and a reason.
- A `done` phase is never reopened: a bug in it becomes a task of an active phase, or of a new phase if none is active.
- Promoting a pending item creates the task here and calls `paws-pending` to link both ways. If the item has a block, the new phase goes before the blocked phases and into their `After`.
- Check every new phase against all open `human` and `blocked` items, with or without a block: if it needs one, add it to that item's block through `paws-pending`.
- A phase that releases to production carries `Release: production` and is listed in the blocks of the open expert-review items; no other phase is (`FORMATS.md` section 3).
- A task tagged `[screen]` (it builds or changes a user-visible screen) is preceded by a design-board task in the same phase, and carries `[board: <name>]` once the board is approved (`FORMATS.md` section 3).
- Split a request with several independent concerns into several items.

After writing, run `node .paws/bin/paws.mjs check`, then commit and push as `RULES.md` says for records (Git).
