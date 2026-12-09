---
name: paws-roadmap
description: >-
  Runs the planning phase: writes the constitution from the product definition and the design, derives the roadmap of product phases from the modules,
  writes the Spec Kit specs of the MVP phases and asks the run mode. Use when the design is approved or the user says "planifica las fases",
  "arma el roadmap", "escribe la constitución", "plan the roadmap", "write the constitution", "plan the phases". Not for the product definition
  (paws-define) and not for single new requests (paws-plan).
---

# paws-roadmap

Spec: `.paws/core/DEFINITION.md` section 6. Phase: the one with `Kind: planning`.

1. **Constitution.** Run `speckit-constitution` seeded with the product form (sections 7, 9, 11, 12 mainly) and the design (decision records, standards): principles that follow
   from regulations, monetization, languages and quality rules. The constitution is project content; never edit Spec Kit's own files.
2. **Roadmap.** From the `mvp` modules in section 5 of `docs/product/product.md`, create the product phases with `paws-plan`: one phase per module or per group of tightly coupled modules,
   ordered by dependency, each declaring `After` (`none` only for a phase that clearly needs no other). Modules that are not `mvp` are not phases: check each has its pending item (`Origin:` the module id) and create the missing ones with `paws-pending`. Review the open `human` and `blocked` items and block the new phases that need them. Each has an `Exit` criterion, and every task says what it needs (`paws-plan`, Writing rules), and tasks of one verifiable change; link modules with `[module: M-001]`.
   Record the resulting `Spec` for each module in the product form.
3. **MVP specs.** Add the light STRIDE section of `.paws/core/templates/threat-model.md` to each spec and a `Risks:` line to each phase, citing `SEC-nn` ids. Each spec follows the active practices (`node .paws/bin/paws.mjs practices`) and cites the ids it relies on; a departure is proposed to the user and recorded (`RULES.md`, Practices).
   Questions of the Spec Kit steps about the product go to the person; `[technical]` ones follow `RULES.md`, Who decides. For the phases that hold `mvp` modules run the Spec Kit pipeline up front: `speckit-specify` (from the module's definition), `speckit-clarify`,
   `speckit-checklist`, `speckit-plan`, `speckit-tasks`, `speckit-analyze`, until each spec is consistent. Specs of later phases are written when each phase starts.
   **Expert review.** Claims that depend on legal, medical, tax, safety or regulatory knowledge are tagged `[hypothesis: <domain>, confidence: low|medium|high, source: <where>]` in the specs. Create through `paws-pending` one `human` item per domain ("Have an expert review <domain>", with `Domain:`, `Unblock` and `Verify`) and block with it (through `paws-pending`) only the phase marked `Release: production`, never a building phase. With `legal.md` active, the legal texts are drafts and tagged `legal`.
4. **Run mode.** Ask: `step` (stop after each phase and ask how to continue) or `continuous` (advance through the phases, closing each one). Store it in `.paws/setup.json`
   as `mode`; the user can change it at any time.
5. Run `node .paws/bin/paws.mjs check` and `paws-review-docs`; show the roadmap (phases, order, what is in the MVP), for each phase which tasks can go at the same time (`node .paws/bin/paws.mjs waves --phase <F>`), and the constitution in plain language.

**Gate.** Ask the user explicitly to approve starting the implementation; on approval close the phase and hand off to `paws-next`.
