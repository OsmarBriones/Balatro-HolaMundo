---
name: paws-change-type
description: >-
  Changes the product type of a project (for example from a web app to a desktop app): cheaply while the technical design has not started, and as a migration planned
  as a phase afterwards, with the impact shown and an explicit acceptance. Use when the user says "cambiar el tipo de producto", "mejor que sea una app de escritorio",
  "ya no es web", "que también sea otra cosa", "change the product type", "make it a desktop app instead", "it is not a web app anymore". Not for adding a second type at the same time.
---

# paws-change-type

Talk in terms of the product, with cost and risk, in plain words. Never rewrite the program at once: history, decisions and releases are kept and the current version keeps working until the new type is released.

1. **Impact.** Run `node .paws/bin/paws.mjs profile impact --to <profile>` (changes nothing; `<profile>` is `web-app` or `desktop-app`) and tell the person what stays, what changes (practices, environments, foundations, commands) and what would be rebuilt. It says whether the change is cheap (the technical design has not started) or a migration.
2. **Cheap change.** With the person's yes run `node .paws/bin/paws.mjs profile change --to <profile>`: it replaces the profile files and the tasks the old type put in the plan, drops the old ones with a reason and adds the new ones. Run `paws check`, show the diff and commit it on the phase branch (or a maintenance phase through `paws-plan`).
3. **Migration.** After the design started: state the cost and the risk, and ask for an explicit acceptance. Only then run `node .paws/bin/paws.mjs profile migrate --to <profile> --accept`. It plans a phase (`paws-plan` to review it); its first task runs `paws profile switch --to <profile>`; the rest is built and reviewed like any phase. The old type stays releasable until the first release of the new one.
4. **Confirm.** When the definition closes, `paws-define` asks the person to confirm the type (`paws profile confirm`); after a change, confirm again once they agree.

A project with two types at the same time is not supported yet: say so and record it as a pending item (`paws-pending`).
