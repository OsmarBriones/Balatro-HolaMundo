---
name: paws-retrospective
description: >-
  After a bug, a regression or a rollback, finds the systemic root cause and recommends prevention that is automatic rather than
  relying on memory. Use when the user says "por qué pasó esto", "cómo evitamos que se repita", "retrospectiva", "post-mortem",
  "why did this happen", or after a rollback or a bug found in a done phase.
---

# paws-retrospective

1. **Facts:** symptom (what was observed), fix applied, root cause (the structural reason it was possible).
2. **Classify the failure:** allowlist or schema drift; a concept declared in several places (split source of truth); a silent fallback;
   a loose boundary (`any`, untyped records); an unverified assumption about an external system; a gap in the tests.
3. **Evaluate preventions with the anti-bureaucracy filter.** Keep what makes the wrong thing impossible or loud: a compiler error, a contract test
   that scans every case, a sensible default. Discard what relies on someone remembering, adds steps to daily work, or is a checklist.
4. `[technical]` **Recommend** one concrete engineering change with its estimated effort versus return (`RULES.md`, Who decides).
5. **Record** it: a prevention that is work to do now becomes a task through `paws-plan`; one to consider later becomes a `debt` or `idea`
   pending item through `paws-pending`. If it generalizes beyond this project, suggest `paws-promote`.
