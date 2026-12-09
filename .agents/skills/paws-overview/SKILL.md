---
name: paws-overview
description: >-
  Explains in plain language how this project will be built and where it stands: the stages, what the user decides at each gate, how work is verified and where things are recorded.
  Read-only. Run it at the end of setup and whenever the user asks how the process works. Use when the user says "cómo era el proceso", "explícame cómo vamos a construir esto",
  "resumen del proceso", "qué sigue en general", "how does this process work", "give me an overview", "how will we build this", "remind me how this works".
  Not for deciding the next task (paws-next).
---

# paws-overview

Read: `PLAN.md`, `.paws/setup.json` (`mode`, `profile`), the user settings (`node .paws/bin/paws.mjs user show`), `.paws/environments.json`, `.paws/core/DEFINITION.md` sections 2 and 7. Write: nothing, ever.

Answer in the user's language, in at most 20 lines, with these parts and no jargon beyond the names of the phases:

1. **The path.** One line per stage of this project with its state taken from `PLAN.md`, marking where the project is now: Definition (`F1`), Technical design (`F2`), Planning (`F3`), Foundations (`F4`), Environments (`F5`), then the product phases
   (not planned yet while Planning is open; otherwise list them).
2. **Your decisions.** The gates where the user must say yes: leaving the definition, approving the design, approving the start of implementation, every publication (only the user starts one, staging too) and the confirmation of every production release. Nothing advances past a gate without an explicit answer. Technical decisions are asked only to a technical person (`technical` in the user settings); routine work is never asked.
3. **How work is checked.** Every change comes with tests; before a phase closes the full tests and the reviewers run; versions go to staging before production (use the project's real environments).
4. **Where things live.** `docs/product/` (what we are building), `docs/decisions/` (why), `PLAN.md` (the phases), `PENDING.md` (what waits for later or for the user), `BLOCKS.md` (what stops phases right now), `DEVIATIONS.md` (conscious departures).
5. **Run mode.** `step` (stop after each phase) or `continuous`; if not chosen yet, say it is asked in Planning. Say whether tasks of a phase run at the same time (`agents.parallel`, up to `agents.maxParallel`) and, for the active phase, which tasks are ready together (`node .paws/bin/paws.mjs waves --phase <id>`).
6. **Learning.** After each phase `paws-introspect` looks at what went wrong: what is about the project becomes pending items; what is about PAWS stays as a proposal, sent only when the user settings have `developer: true` and the person agrees.
7. **How to ask.** Three sentences the user can say at any time, given in their own language ("what is next", "explain the process", "note it in pending").

End by naming the stage the project is in and its next step. If something in `PLAN.md` contradicts this summary, say so instead of smoothing it over.
