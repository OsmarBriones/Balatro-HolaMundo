---
name: paws-run
description: >-
  Starts the local environment as declared in .paws/environments.json, verifies it and reports how to reach it. Use when the user says
  "levanta el proyecto", "córrelo", "quiero probarlo", "run it", "start the app", "let me try it".
---

# paws-run

1. Read `environments.local.run` in `.paws/environments.json`: a command, or a list of `{ name, command, port, lan }` processes.
2. For each port, check whether something is already listening. A process that started before the last change to dependency manifests or
   workspace layout may be stale: restart it and clear caches the framework keeps. Reuse a fresh one.
3. Start everything in the background (never block the conversation) with `node .paws/bin/paws.mjs play`, which starts every process, waits
   for each port and prints the addresses. Without the `play` command, start each process yourself.
4. Verify with `environments.local.verify`; report the URL and, for a web project, the address other devices on the same network can open
   (the line `(other devices on the same network: ...)`), with a reminder that the firewall may need to allow private networks. Add the
   quick command to stop (Ctrl+C in the terminal that runs `paws play`, or stopping the processes on those ports).

The standard for every web project: `local.run` starts the whole project with one command, the web entry has `"lan": true`, the servers
listen on all interfaces and accept the network address (`{lan}` in the command). Say so when a project does not follow it and propose a
task through `paws-plan`.

Do not change project files. If `run` is missing, say so and propose a task through `paws-plan`.
