# Balatro-HolaMundo — Plan

Format: see `.paws/core/FORMATS.md` section 3. Stages: see `.paws/core/DEFINITION.md`.

## F1 — Definition `planned`
Kind: definition
Goal: The product is defined well enough to design and plan it.
Exit: Every section of docs/product/product.md is confirmed or deferred, every mvp module is detailed, and the user approved leaving the definition.
After: none

- [ ] F1.1 Round 1: collect the first description, organize it into docs/product/product.md and ask the questions
- [ ] F1.2 The user approves leaving the definition

## F2 — Technical design `planned`
Kind: design
Goal: The tools, architecture and standards are chosen and written down.
Exit: Decision records, architecture, coding standards and testing standards exist, environments are declared, and the user approved the design.
After: F1

- [ ] F2.1 Decision records for the technology choices (docs/decisions)
- [ ] F2.2 Architecture, coding standards and testing standards adapted from the profile seeds
- [ ] F2.3 Environments, commands in AGENTS.md and the human pending items for accounts and tokens
- [ ] F2.4 Adapt the tasks of F4 and F5 to the chosen stack
- [ ] F2.5 UI and UX design with the design tool (docs/design), approved by the user
- [ ] F2.6 The user approves the design

## F3 — Planning `planned`
Kind: planning
Goal: The constitution, the roadmap and the MVP specs exist and the run mode is chosen.
Exit: The constitution is written, the product phases are in PLAN.md, the specs of the mvp phases are consistent, setup.json has a mode, and the user approved starting the implementation.
After: F2

- [ ] F3.1 Constitution seeded from the product definition and the design
- [ ] F3.2 Roadmap: product phases appended to PLAN.md
- [ ] F3.3 Specs for the mvp phases (Spec Kit pipeline)
- [ ] F3.4 Run mode: step or continuous
- [ ] F3.5 The user approves starting the implementation

## F4 — Foundations `planned`
Kind: foundations
Goal: A working project skeleton that can be tested and run locally.
Exit: Tests run green locally and in CI, and the local environment starts.
After: F3

- [ ] F4.1 Repository settings and branch protection [after: none]
- [ ] F4.2 Test harness with a first passing test at the `quick` and `full` levels [after: none]
- [ ] F4.3 CI pipeline running the `full` level [after: F4.2]
- [ ] F4.4 Smoke command that starts the app headless or hidden and reports its version [after: F4.2]
- [ ] F4.5 Start script for the local environment [after: F4.2]
- [ ] F4.6 Build script that produces the installer or portable package [after: F4.2]
- [ ] F4.7 The commands recorded for the project (test, build, run) work from a new shell, and are fixed where they do not [after: F4.1, F4.2, F4.3, F4.4, F4.5, F4.6]

## F5 — Environments `planned`
Kind: foundations
Goal: Staging and production exist and staging is verified.
Exit: A version can be published to staging and verified; production is configured.
After: F4

- [ ] F5.1 Staging environment deployed and verified
- [ ] F5.2 Production environment configured (not yet released)
