---
name: paws-rollback
description: >-
  Restores the previous version of an environment after a bad release, verifies it, records it and opens the fix. Use when the user says
  "revierte", "haz rollback", "vuelve a la versión anterior", "roll back", "revert production". Production needs the user's explicit
  confirmation showing the version it returns to.
---

# paws-rollback

1. **Choose the target:** the previous successful version recorded in `.paws/deployments.json` for that environment. Show it to the user.
2. **Confirm:** staging: the user asking is enough. Production: ask for an explicit yes showing the version it returns to.
3. **Restore** with the environment's `rollback.method`: `redeploy-previous` (redeploy the recorded version without rewriting git history),
   `revert-commit` (a patch release that restores the previous code, through `paws-publish`), or the declared `command`.
   Database migrations are not rolled back; if the change is not backward compatible, stop and ask for a human decision, saying what data is at risk.
4. **Verify** with the environment's `verify`.
5. **Record:** append a record to `deployments.json` with `version` = the restored version, `rollbackOf` = the id of the record undone and
   `result: rolled-back`. The undone version is **bad forever**: never promote it again; the fix goes forward.
6. **Open the fix:** create a task through `paws-plan` in an active phase, or a new phase if none is active, and suggest `paws-retrospective`.

Never rewrite git history or revert the base branch automatically.
