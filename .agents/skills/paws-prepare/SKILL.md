---
name: paws-prepare
description: >-
  Guides the person, step by step, to prepare their computer to use PAWS: the required tools, PAWS itself and the accounts they need.
  Use when something is missing before a project can start, or when the user says "prepara mi computadora", "instala lo necesario", "no tengo git", "cómo empiezo desde cero",
  "prepare my computer", "install what I need", "I do not have git", "how do I start from scratch". Not for creating a project (paws-setup).
---

# paws-prepare

For a person who may not be technical: plain words, one step at a time, never a list of steps at once. The person performs the steps that install or sign in; you check each result before going on.
Never download or install anything without saying what, from where and its size, and getting a yes. Never ask for, read or store a password, token or key: the person types them in the tool itself.

1. **Look.** Detect the operating system and what already works: `node --version` (20 or newer), `git --version`, `git config user.name` and `user.email`, `gh --version` (optional) and the agent tool in use. Report only what is missing, in one sentence each, saying what it is for.
2. **Install what is missing**, one tool at a time, with the official source and the command for their system (Windows `winget install`, macOS `brew install`, Linux the package manager). After each one run the check again; if it fails, read the error, explain it in plain words and try the next fix before asking for help.
3. **PAWS.** Ask for the address of the PAWS repository (whoever gave them PAWS has it) and say that it downloads the repository and how large it is. With a yes: if PAWS is already installed run `node <PAWS>/bin/paws.mjs install --address <address>`; if not, clone the repository into a temporary folder, run `node bin/paws.mjs install --address <address>` from inside it and delete the temporary folder. It keeps PAWS in a place of its own, installs the starting skills (`paws-setup`, `paws-adopt`, `paws-user`, `paws-prepare`) in the user-level folder of the tool, and needs no variable and no path from the person.
4. **Later.** `paws install` with no address refreshes that copy. A different address than the recorded one is shown to the person and used only after a yes (`--accept-address`). A PAWS folder the person works in is never modified.
5. **Private repository.** If the download is refused, the repository is private: the person needs a GitHub account that was invited to it; they sign in with `gh auth login` and you try again.
6. **Accounts.** A GitHub account is needed to keep the project online; the person creates it on the website and signs in with `gh auth login`. Hosting, domains and payment accounts are asked later, as `human` items, when the design needs them.
7. **Your settings.** Run `paws-user` if `node <PAWS>/bin/paws.mjs user show` says the file is missing. `<PAWS>` is the folder `paws where` prints.
8. **Verify.** Check that `node <PAWS>/bin/paws.mjs where` prints a folder and that the `paws-setup` file exists in the user-level folder, then ask the person to open a new session in an empty folder and say, in their own words, that they want a new project: the agent must offer `paws-setup`. Resolve a pending item about preparing the computer through `paws-pending` if the project has one, then hand off to `paws-setup`.

A step the person declines or cannot do is left for later: record it through `paws-pending` as a `human` item with numbered steps and go on with the rest.
