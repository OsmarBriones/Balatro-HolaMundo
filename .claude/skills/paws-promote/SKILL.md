---
name: paws-promote
description: >-
  Turns a local improvement of a PAWS file into a method proposal, since a project never edits PAWS files; the file goes back to its installed version. Use when the user says "esto debería estar en PAWS", "sube esta mejora a la metodología", "promote this skill",
  "propose to the core".
---

# paws-promote

A project never edits the files PAWS installed (`core/RULES.md`, Projects never edit PAWS). An improvement leaves the project as a proposal, or as a new file the project owns.

1. Identify what the user means: an edit they made to a managed file, a skill the project wrote itself, or an idea about PAWS with no file.
2. **An edit to a managed file** (`paws check` or `paws status` shows it): describe the change in words and record it with `node .paws/bin/paws.mjs proposal add --title ... --flow <skill or rule> --happened ... --evidence ... --change ...`, then return the file to the installed version with `paws sync --discard <file>` (ask first: the edit is lost). Nothing is sent from here unless the user settings have `developer: true` and the person agrees (`paws-close-phase`, step 8b).
3. **A skill the project owns** that generalizes beyond it: say why, then `node .paws/bin/paws.mjs promote --file <path> --as-new --source <PAWS> --slug <project>`. It creates the branch `promote/...` in the PAWS repository with that file and one commit; it does not push and does not touch the main branch. Tell the user the branch name; it is merged only through PAWS's own reviews.
4. **An idea or friction about PAWS with no file:** `paws friction add` while it happens and `paws proposal add` when it is clear (`paws-introspect`).
