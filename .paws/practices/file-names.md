# File names
Prefix: NAME

Applies to the files and folders a project creates. `Applies:` says when a requirement can be skipped.

### NAME-01 — A file or folder is named for what it holds, without acronyms or abbreviations
Level: SHOULD
Why: Somebody who did not write it, or an agent reading it for the first time, understands the name without a glossary.
Verify: The list of files created in the change has no name that needs explaining, apart from the exceptions below.
Applies: Files and folders the project creates.

### NAME-02 — Only names a tool imposes, or that everybody knows, may be short (for example `src`, `docs`, `lib`, `bin`, `README.md`)
Level: SHOULD
Why: Fighting a tool's conventions costs more than the short name saves.
Verify: Each short name in the change is one the tool requires or one a person would recognize without being told.
Applies: Files and folders the project creates.

### NAME-03 — Existing files are never renamed only to follow this practice without the person's approval
Level: MUST
Why: Renaming breaks links, scripts and the history somebody was reading.
Verify: A rename in the diff has a reason that is not this practice, or the person approved it.
Applies: Projects that already have files.
