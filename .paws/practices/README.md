# Default practices

What to build when the project says nothing: short, checkable requirements, one file per topic.
The format, the ids and the rule of application are in `.paws/core/FORMATS.md` section 15 and `.paws/core/RULES.md` (Practices).

The profile lists the files that apply (`practices` in `.paws/profiles/<name>.json`); `node .paws/bin/paws.mjs practices` prints them.
A project adds its own under `docs/practices/` in the same format; one that carries `Area: security` after its `Prefix:` line is a security requirement of the project and has a row in `docs/security/requirements.md` like the ones here. Managed files here are not edited by the project.
