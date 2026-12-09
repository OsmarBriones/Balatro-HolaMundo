# Security
Prefix: SEC

Requirements based on the OWASP Application Security Verification Standard, ASVS (chapter names of ASVS 5.0; confirm the exact requirement numbers against the current version when a project fills its table). The aim is level 1 of the ASVS for every application and everything cheap from levels 2 and 3.

- `Effort: always` — level 1 and anything the standard marks basic; every project has a row for it.
- `Effort: cheap` — configuration only, about half a day of work, or an existing library setting; applies unless the project records a reason.
- `Effort: case` — applies only when the product has the feature the `Applies:` line names.

A project can override the marking with a reason in its own table (`docs/security/requirements.md`). Authentication details live in `ACC-*` (accounts practices); the rows here point to them.

### SEC-01 — All input is validated on the server for type, length, range and format, and rejected when invalid
Level: MUST
Effort: always
ASVS: V2 Validation and Business Logic
Why: Client-side checks are advice; the server is the only boundary an attacker cannot skip.
Verify: Tests send invalid, oversized and unexpected input to every endpoint and expect a clean refusal.

### SEC-02 — Output is encoded for its context (HTML, attribute, URL, SQL, shell) and queries are parameterized
Level: MUST
Effort: always
ASVS: V1 Encoding and Sanitization
Why: Injection and cross-site scripting come from mixing data with code.
Verify: A search finds no string-built queries; tests inject markup and quotes and see them inert.

### SEC-03 — Access control is enforced on the server for every request, denying by default
Level: MUST
Effort: always
ASVS: V8 Authorization
Why: Hiding a button is not access control.
Verify: Tests call each protected endpoint without a session and with another user's identifiers.

### SEC-04 — Authentication and sessions follow the accounts practices
Level: MUST
Effort: always
ASVS: V6 Authentication, V7 Session Management
Why: Accounts are the usual way in; the details are in ACC-02, ACC-09, ACC-10 and ACC-11.
Verify: The rows of ACC-* in the table are met.
Applies: Products with user accounts.

### SEC-05 — Session tokens are random, stored in cookies marked Secure, HttpOnly and SameSite, and expire
Level: MUST
Effort: always
ASVS: V7 Session Management
Why: A stolen or guessable token is a stolen account.
Verify: A test inspects the cookie attributes and the expiry.
Applies: Products with sessions.

### SEC-06 — All traffic uses TLS and the server sends HSTS
Level: MUST
Effort: always
ASVS: V12 Secure Communication
Why: Plain HTTP exposes credentials and sessions to anyone on the path.
Verify: A test requests the site over HTTP and checks the redirect and the header.

### SEC-07 — Secrets are never in the repository, logs or client code; they come from the environment or a secret store
Level: MUST
Effort: always
ASVS: V13 Configuration
Why: Anything committed is public to everyone who ever clones.
Verify: A secret scanner runs in CI and finds nothing; the code review checks logs.

### SEC-08 — Dependencies are audited and updated; known high-severity issues block the release
Level: MUST
Effort: always
ASVS: V15 Secure Coding and Architecture
Why: Most code in an application is somebody else's.
Verify: A dependency audit runs in CI and fails on high severity.

### SEC-09 — Security headers are set: Content-Security-Policy, X-Content-Type-Options, frame protection and a strict referrer policy
Level: SHOULD
Effort: cheap
ASVS: V3 Web Frontend Security
Why: A few response headers close whole classes of browser attacks.
Verify: A test reads the headers of the main page.

### SEC-10 — Errors shown to people reveal nothing about the system; details go to the logs
Level: MUST
Effort: always
ASVS: V16 Security Logging and Error Handling
Why: Stack traces and messages help attackers map the system.
Verify: Tests trigger errors and check the response body is generic.

### SEC-11 — Security events are logged (sign-in, failures, access denied, changes to accounts) without passwords, tokens or personal data beyond need
Level: SHOULD
Effort: cheap
ASVS: V16 Security Logging and Error Handling
Why: Without a trail an attack cannot be noticed or investigated.
Verify: A test performs each event and finds its log line free of secrets.

### SEC-12 — Cross-site request forgery is prevented for state-changing requests that use cookies
Level: MUST
Effort: always
ASVS: V3 Web Frontend Security
Why: A browser sends cookies to the site from any page.
Verify: A test sends a state-changing request without the token or from another origin and expects refusal.
Applies: Products with cookie sessions.

### SEC-13 — Cryptography uses current vetted libraries and algorithms; passwords are hashed with a slow, salted algorithm
Level: MUST
Effort: always
ASVS: V11 Cryptography
Why: Home-made cryptography fails in ways nobody sees until it is too late.
Verify: The code review finds no custom primitives; the password hash is Argon2id, scrypt or bcrypt with a modern cost.

### SEC-14 — Uploaded files are limited in size and type, stored outside the web root and never executed
Level: MUST
Effort: case
ASVS: V5 File Handling
Why: An upload is untrusted input that lands on disk.
Verify: Tests upload oversized, wrongly typed and script files.
Applies: Products that accept uploads.

### SEC-15 — Every call from the server to a user-supplied URL is restricted to allowed hosts
Level: MUST
Effort: case
ASVS: V1 Encoding and Sanitization, V15 Secure Coding and Architecture
Why: Server-side request forgery turns the server into the attacker's proxy to internal systems.
Verify: Tests point the feature at localhost and internal addresses and expect refusal.
Applies: Products that fetch user-supplied URLs.

### SEC-16 — Public endpoints that cost money or send messages have rate limits and abuse controls
Level: SHOULD
Effort: cheap
ASVS: V2 Validation and Business Logic
Why: Anything free and open is abused first.
Verify: A test repeats a request beyond the limit and sees the refusal.

### SEC-17 — Personal and sensitive data is minimized, encrypted in transit and protected at rest by the platform
Level: SHOULD
Effort: cheap
ASVS: V14 Data Protection
Why: Data not collected cannot leak.
Verify: The data inventory (see LEG-*) lists each field and its reason.
Applies: Products that store personal data.

### SEC-18 — Tokens (JWT and similar) are validated for signature, issuer, audience and expiry, and the algorithm is fixed by the server
Level: MUST
Effort: case
ASVS: V9 Self-contained Tokens
Why: Accepting whatever the token claims defeats the signature.
Verify: Tests send tampered, expired and algorithm-switched tokens.
Applies: Products that use self-contained tokens.

### SEC-19 — Cross-origin access (CORS) allows only named origins and never combines wildcards with credentials
Level: MUST
Effort: cheap
ASVS: V3 Web Frontend Security, V4 API and Web Service
Why: A permissive policy lets any site read the user's data.
Verify: A test sends a request from another origin and checks the headers.
Applies: Products with an API called from browsers.

### SEC-20 — Production configuration disables debug modes, default accounts and directory listings
Level: MUST
Effort: always
ASVS: V13 Configuration
Why: Defaults are known to attackers.
Verify: A post-deploy check requests the debug and default paths and expects refusal.
