# Accounts and sign-in
Prefix: ACC

Applies to products with user accounts. `Applies:` says when a requirement can be skipped. Guidance used: NIST SP 800-63B, OWASP ASVS and the OWASP Authentication Cheat Sheet; refresh the text when they change.

### ACC-01 — Sign-up asks for the email and the password twice, or offers a show-password control instead of the second field
Level: MUST
Why: A typo in either field locks the person out.
Verify: The sign-up form has a confirmation field or a working show-password toggle; the project records which one it chose.

### ACC-02 — Passwords have a minimum length of at least 12, no maximum below 64, no forced composition rules and paste allowed
Level: MUST
Why: Length protects more than symbol rules, and blocking paste blocks password managers.
Verify: Tests with a 12-character and a 64-character password, and with a pasted value.

### ACC-03 — New passwords are checked against known breached passwords
Level: SHOULD
Why: Reused and leaked passwords are the most common way in.
Verify: A test with a known breached password is rejected with a clear message.

### ACC-04 — A live checklist shows each password rule with a check or a cross while the person types
Level: SHOULD
Why: People fix a rule faster when they see which one fails.
Verify: A component test checks the checklist reacts to each rule.

### ACC-05 — Every sign-in, sign-up, reset and second-factor field has the right type, name, id and autocomplete value, in a real form with a submit button
Level: MUST
Why: Password managers (Bitwarden and others) fill only what they recognise: username or email, current-password, new-password, one-time-code.
Verify: An automated test of the attributes, and a manual check with a password manager.

### ACC-06 — The email and password fields share one form step so password managers fill them together
Level: MUST
Why: Splitting them across steps breaks autofill.
Verify: One screen has both fields in the same form.

### ACC-07 — Passkeys are offered, and a passkey can replace the password and counts as the strong factor
Level: SHOULD
Why: Passkeys resist phishing and remove the password to remember.
Verify: The sign-in and account settings screens offer passkey creation and use.
Applies: Products where the platform supports passkeys.

### ACC-08 — Email is confirmed before the first sign-in, or the session has no critical functions until it is confirmed
Level: MUST
Why: Unconfirmed addresses allow impersonation and unwanted mail.
Verify: A test signs up and checks critical actions are refused until the link is used.

### ACC-09 — Sign-in, sign-up and reset answer the same way whether or not an email has an account
Level: MUST
Why: Different answers let anyone list the registered emails.
Verify: A test compares status and message for a known and an unknown email.

### ACC-10 — Sign-in, sign-up, reset and second factor have rate limits and lockout
Level: MUST
Why: Without limits passwords can be guessed and the service abused.
Verify: A test sends repeated attempts and checks the limit and its recovery.

### ACC-11 — Password reset uses a single-use, time-limited link and ends other sessions
Level: MUST
Why: A reusable reset link is a standing back door.
Verify: A test uses a link twice and after expiry.

### ACC-12 — Sessions can be listed and ended, with sign-out everywhere
Level: SHOULD
Why: People need a way to cut access from a lost device.
Verify: The account screen lists sessions; ending one makes its token fail.

### ACC-13 — A second factor is available (TOTP or passkeys), with a trusted device for a limited time and a fresh check before sensitive actions
Level: SHOULD
Why: A second factor stops most account takeovers without making every sign-in slow.
Verify: Tests for enrolling, the trusted-device expiry and the fresh check before a sensitive action.
Applies: Products whose accounts hold anything sensitive or paid.
