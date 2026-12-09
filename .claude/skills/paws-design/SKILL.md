---
name: paws-design
description: >-
  Runs the technical design phase: chooses the tools and technologies from the product definition, records each significant choice as a decision
  record, writes architecture, coding standards and testing standards, declares the environments and creates the pending items for accounts and tokens.
  Use when the definition is approved or the user says "diseña la arquitectura", "elige las herramientas", "qué tecnologías usamos",
  "design the architecture", "choose the stack", "technical design". Not for defining the product (paws-define) and not for planning phases (paws-roadmap).
---

# paws-design

Spec: `.paws/core/DEFINITION.md` section 5. Phase: the one with `Kind: design`. Input: `docs/product/product.md` (all `confirmed` or `deferred`).

1. **Read** the product form, `docs/research/`, the profile (`.paws/profiles/<name>.json`) and its seeds (`.paws/seeds/`).
2. **Practices:** run `node .paws/bin/paws.mjs practices` and read the active ones (`RULES.md`, Practices). Choices and standards must satisfy them; cite ids in the decision records and standards, and propose each departure to the user, saying what it puts at risk. With nobody technical present, never add a departure from a `MUST` security requirement (`RULES.md`, Practices).
3. `[technical]` **Choose** language, framework, database, authentication, payments, hosting and CI (`RULES.md`, Who decides). For each significant choice write a decision record
   `docs/decisions/NNN-title.md` from `.paws/core/templates/decision.md` (context, options, decision, consequences, `Decided-by`).
   What changes the product, its cost or who is involved and the definition does not settle (for example which payment providers to work with) is asked to the person, technical or not, with a recommendation.
4. **Write the project documents** `docs/architecture.md`, `docs/coding-standards.md`, `docs/testing-standards.md` and any other the project needs.
   Start from the seeds and adapt them to the stack and the product. Do not remove: the `quick` and `full` test levels with their commands,
   the tests-with-every-change rule, the health endpoint that reports the version.
   If `security.md` is active, create `docs/security/requirements.md` from `.paws/core/templates/security-requirements.md`: one row per requirement of `.paws/practices/security.md` and of every security practice of the project (`docs/practices/*.md` marked `Area: security`) (`FORMATS.md` section 16), `not-applicable` with a reason or `planned` with a pending item.
   If `security.md` is active, adapt `.paws/seeds/ci/security.yml.tpl` (dependency audit and secret scan) to the chosen stack and CI, and add it to the foundations tasks.
5. **Declare** the environments in `.paws/environments.json` (hosting, deploy, verify and rollback per environment), put the real commands in
   `AGENTS.md`, and set `variant` and `languages.userFacing` in `.paws/setup.json`. If the repository is public, ask for the license.
6. **Pending items:** create through `paws-pending` a `human` item (with `Unblock` and `Verify`) for every account, token, domain or payment account only the user can
   obtain (see `humanPending` in the profile), and block through `paws-pending` the phases that depend on them (`RULES.md`, Blocks and unfinished work).
7. **UI design**, only if the product has a user interface (section 10 of the product form): use the design tool of the agent in use (Claude Design; see `RULES.md`, UI design), never hand-code the design.
   Create `docs/design/ux-standards.md` from `.paws/seeds/docs/ux-standards.md.tpl` (only the project-specific rules; the core ones are the `UX-nn` practices). Design the flows and navigation from the product's own users and tasks (not from a competitor's menus), then a design system and the key screens. Write the outcome under `docs/design/`
   and get the user's approval. If there is no design tool, say so and ask the user.
8. **Adapt** the generic tasks of the foundations and environments phases to the chosen stack through `paws-plan`, saying what each task needs (`paws-plan`, Writing rules).
9. Run `node .paws/bin/paws.mjs check`, run `paws-review-docs` and, when the user settings do not have `technical: true`, also `paws-review-design` as a read-only subagent (nobody technical reads the design). Fix every BLOCKER (at most `limits.reviewRounds` rounds); if one remains, do not ask for the approval: record a `blocked` item through `paws-pending`, tell the person in plain words what it affects and stay in this phase. Then present the design: to everyone the screens, scope, costs and risks in plain language; to a technical person also the decision records and standards.

**Gate.** Ask the user explicitly to approve the design as presented in step 9, never while a BLOCKER of `paws-review-design` remains; on approval close the phase and hand off to `paws-roadmap`.
