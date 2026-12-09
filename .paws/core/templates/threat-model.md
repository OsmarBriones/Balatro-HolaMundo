## Threat model (light STRIDE)

Add this section to every spec that adds an entry point, handles data or changes access. Keep it to a few lines; write "none: <reason>" where nothing applies.

- **Assets:** what is worth protecting here (accounts, personal data, payments, availability).
- **Entry points:** where untrusted input arrives (forms, endpoints, uploads, webhooks, URLs).
- **Threats:** one line each for Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege that apply.
- **Mitigations:** for each threat, the requirement id from `.paws/practices/security.md` that covers it (`SEC-03`) and the task or test that implements it.
