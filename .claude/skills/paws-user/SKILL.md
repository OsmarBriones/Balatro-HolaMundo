---
name: paws-user
description: >-
  Creates, shows and changes the settings of the person using PAWS on this computer (`~/.paws/user.json`), which never goes into a repository.
  Use when the file or one of its settings is missing, or when the user says "mi configuración", "quiero cambiar mi configuración", "soy técnico", "decide tú lo técnico",
  "activa el modo desarrollador", "my settings", "change my settings", "I am technical", "turn developer mode on". Not for the settings of a project (`paws setup --change`).
---

# paws-user

Format: `.paws/core/FORMATS.md` section 18. The settings describe the person running the flow, never the project: do not write them into a project file.
Inside a project run the script as `node .paws/bin/paws.mjs`. Before a project exists use `<PAWS>/bin/paws.mjs` instead, and read the format in `<PAWS>/docs/FORMATS.md`.

1. **Read** with `node .paws/bin/paws.mjs user show`. It lists every setting and marks the ones not set. If the file does not exist, create it with `node .paws/bin/paws.mjs user init`.
   If it reports a file it cannot read, explain in plain words what is wrong. The script never overwrites it: the person fixes it, or says yes to deleting it so it can be created again.
2. **Ask what is missing**, in one batch, in the person's language and without jargon, each with a recommended answer:
   - `technical`: "Do you want to decide the technical matters yourself (technologies, hosting, architecture), or should I decide them?" Recommend that you decide, unless the person has shown technical knowledge.
   - `developer`: "Do you also change PAWS itself? If so, I can offer to send what this project learns about PAWS to its repository after every phase, only when you agree." Recommend no.
   A setting added by a later version is asked the same way.
3. **Write** each answer with `node .paws/bin/paws.mjs user set --key <key> --value <value>`. It keeps the settings it does not know.
   Without an answer write nothing: the default applies and the setting is asked again the first time a flow needs it.
4. **Change on request:** show the current values in plain words, set what the person asks for and confirm the new value. Never change a setting the person did not ask to change.
5. **Hand back** to what the person was doing.
