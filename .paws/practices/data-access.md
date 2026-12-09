# Reading and saving data
Prefix: DATA

Applies to products that read records from a database or from an external service. `Applies:` says when a requirement can be skipped.

### DATA-01 — Related records are loaded together: the number of queries or calls does not grow with the number of rows
Level: MUST
Why: One call per row is fast with three rows and breaks the limits of the service, or the page, with three thousand.
Verify: A test with several rows counts the queries or calls and expects the same number for two rows and for twenty.
Applies: Products that read records from a database or an external service.

### DATA-02 — The per-request limits of the service in use are recorded with a link to its documentation
Level: MUST
Why: A limit remembered from another project is often wrong, and a reviewer cannot check it.
Verify: `docs/architecture.md` lists each limit (calls, rows, size, time) with the link to the page that states it.
Applies: Products that read records from an external service.

### DATA-03 — A late or repeated response never overwrites what the person typed or newer data
Level: MUST
Why: Two requests that finish out of order, or a refresh that arrives while someone types, silently undo their work.
Verify: A test finishes an older response after a newer one and after a keystroke, and the screen keeps the newer data and the typed text.
Applies: Screens that load data.

### DATA-04 — A test that saves a form checks the saved values, not only the success message
Level: MUST
Why: A confirmation can appear while a field was dropped, renamed or saved in the wrong place.
Verify: The test reads the record back and compares every field it sent.
Applies: Screens that save data.
