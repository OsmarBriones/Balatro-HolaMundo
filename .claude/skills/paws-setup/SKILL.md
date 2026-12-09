---
name: paws-setup
description: >-
  Creates a new PAWS project from an idea with a minimal setup: asks only the few things it cannot infer, shows a summary for approval, creates the project and the
  local git repository, the remote one after explicit confirmation, and starts the Definition phase. Use when the user wants to start a new project or says
  "nuevo proyecto", "crear proyecto", "empecemos un proyecto", "new project", "start a project". Not for existing projects (use paws-adopt) and not for changing an
  answer later (use `paws setup --change`).
---

# paws-setup

Flow: PAWS `docs/DEFINITION.md` sections 2 and 3. Setup is minimal on purpose: hosting, tools, standards and the constitution are decided after the product is defined.
`<PAWS>` is the folder where PAWS is installed (it contains `bin/paws.mjs` and `core/`); `node <PAWS>/bin/paws.mjs where` prints it, and the starting skill that launched this one names it. No variable and no path from the person: if PAWS is not installed, run `paws-prepare`, which runs `paws install`. Creating a project uses the latest released version: run `node <PAWS>/bin/paws.mjs install` first (it refreshes the copy; offline it keeps the one that is there).

1. **Detect.** If what the person says shows a case where PAWS is not viable (`<PAWS>/docs/DESIGN.md`, Purpose), say it does not fit and why, and create nothing.
   A new project needs a folder without `.paws/lock.json` or `PLAN.md`. If the folder has `.paws/lock.json` and no `adopt/paws` branch is pending, run `paws-update`; if it already holds a project, run `paws-adopt` (the person only said they want PAWS in it; also with a `PLAN.md` of its own or a pending `adopt/paws` branch); a lone `PLAN.md` is not a PAWS file: explain it and write nothing. If Node 20 or newer or git is missing, run `paws-prepare` (when only this skill is installed, follow `<PAWS>/core/skills/paws-prepare/SKILL.md`) and come back.
2. **Understand.** From the user's words infer the name and slug and the profile (`web-app` or `desktop-app`; `game` and `mod` are not built yet).
3. **Ask** only what you cannot infer, in one batch with a recommended option each: the repository visibility (always ask; recommend private) and, if the profile is ambiguous, whether people use the product in the browser or install it on a computer (a product question, asked to everyone).
   First read the user settings with `node <PAWS>/bin/paws.mjs user show`; if the file does not exist, run `paws-user` (when only this skill is installed, follow `<PAWS>/core/skills/paws-user/SKILL.md`).
   If no profile fits, say so, offer to create a new one in the PAWS repository (a task of PAWS itself) and record the friction (`paws friction add`) and, when it is about the method, a proposal (`paws proposal add`).
   The language of files is English by default. Do not ask about hosting, technologies, UI language or license: later phases settle them.
4. **Approve.** Show the summary (each value marked inferred, default or answered), say that PAWS is the highest authority on how the project is managed, and say that the agent will commit, push and integrate on its own as the rules define. Create nothing before the user approves it.
   If they approve the project but not that, after creating it run `paws setup --change integration --value ask` and remove the authorization line from `AGENTS.md`: you then ask before each commit, push and integration.
5. **Create.** Write the answers as JSON (`project.name`, `project.description` if the user gave one, `profile`, `repo.visibility`, `repo.owner`) and run
   `node <PAWS>/bin/paws.mjs init --dir <folder> --answers <file> --with-speckit`. It creates the plan with the phases F1 to F5, the repository and the first commit.
6. **Remote.** Show repository name and visibility and ask for an explicit yes. Only then create it with `gh repo create`, set `origin`, push, save its address (`paws setup --change remote --value <address of origin>`, committed) and resolve `P-001`
   through `paws-pending`. If `gh` is missing or the user declines, leave `P-001` open.
7. **Hand off.** Run `paws-overview` so the user sees how the project will be built, tell them what was created and ask for the first text: the most descriptive explanation of the app, even messy. Continue with `paws-define`.

Never print or store secret values. Never create the remote without the explicit yes.
