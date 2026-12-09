# Legal and personal data
Prefix: LEG

Applies to products that handle personal data or are offered to the public. PAWS and its agents give no legal advice: the texts they draft are labeled drafts (`[hypothesis: legal, ...]`) until a professional reviews them, and that review blocks only the first production release (decision 007). Rules differ by country; confirm the current text with a professional.

### LEG-01 — The product form records what personal data is processed, of whom, where it is stored, and who is the controller and who the processors
Level: MUST
Why: Every other legal requirement starts from knowing what data there is.
Verify: Section 17 of `docs/product/product.md` is confirmed or deferred with a pending item.

### LEG-02 — Before the first production release the product has terms of use
Level: MUST
Why: They set the rules between the product and the people who use it.
Verify: A terms page exists, is reachable from sign-up and the footer, and has been reviewed by a professional.
Applies: Products offered to the public.

### LEG-03 — Before the first production release the product has a privacy notice that names the data, the purposes, the recipients, the retention and how to exercise rights
Level: MUST
Why: People have a right to know what happens to their data, and the law in most countries requires a notice.
Verify: A privacy page exists, matches the data inventory of LEG-01 and has been reviewed by a professional.
Applies: Products that process personal data.

### LEG-04 — A storage notice (cookies and similar) is shown, or the product states that only strictly necessary storage is used
Level: MUST
Why: Non-essential storage on a device usually needs prior consent.
Verify: A test lists the cookies and local storage keys set before consent and each is strictly necessary, or a consent control exists.
Applies: Products that store anything on the visitor's device.

### LEG-05 — The list of subprocessors (hosting, email, payments, analytics) is kept and published or available on request
Level: SHOULD
Why: The privacy notice must be true about who else receives the data.
Verify: The list matches the integrations of section 8 of the product form.
Applies: Products that use outside services for personal data.

### LEG-06 — Retention rules say how long each kind of data is kept and the product deletes it when the time ends
Level: MUST
Why: Keeping data forever is a risk and often a breach of the notice.
Verify: A test or scheduled job deletes data past its retention; the rules appear in the privacy notice.
Applies: Products that store personal data.

### LEG-07 — A person can request deletion and export of their data and the product answers within a stated time
Level: MUST
Why: Most data-protection laws give these rights.
Verify: A flow or documented process exists and a test deletes an account and its data.
Applies: Products that store personal data of people with accounts.

### LEG-08 — Acceptance of the terms and the privacy notice is recorded with the version and date of the text shown, and a new version asks again
Level: MUST
Why: Proof of what was accepted, and when, protects both sides.
Verify: A test signs up and finds the acceptance record with version and date; publishing a new version triggers a new acceptance.
Applies: Products with terms or a privacy notice that require acceptance.

### LEG-09 — Consent for optional processing is separate from the terms, off by default, as easy to withdraw as to give, and recorded
Level: MUST
Why: Consent bundled with other things is not freely given.
Verify: Optional processing has its own unchecked control and a withdraw path, and a record.
Applies: Products with optional processing such as marketing email or analytics.

### LEG-10 — Legal texts drafted by an agent are labeled as drafts and tagged as hypotheses, and a review item blocks only the first production release
Level: MUST
Why: The agent cannot be responsible for legal text; a wrong text is worse than a flagged draft.
Verify: `paws check` finds the `[hypothesis: legal, ...]` tag, the pending item with `Domain: legal` and its block on the production release phase.
